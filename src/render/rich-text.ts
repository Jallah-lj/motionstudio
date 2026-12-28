import type Konva from 'konva'
import type { TextLayer } from '../engine/types'
import { readableOn, withOpacity } from '../utils/color'
import { layOutText, poseOf, RESTING } from './text-layout'
import type { Measure, Piece, Pose, TextLayout, TextLine } from './text-layout'

/** Draws formatted text for the canvas, the export and shared videos alike. */

let measuring: CanvasRenderingContext2D | null | undefined

const measure: Measure = (text, font) => {
  measuring ??= document.createElement('canvas').getContext('2d')
  const size = Number(/([\d.]+)px/.exec(font)?.[1] ?? 16)
  // Without a canvas (in unit tests) a fair guess has to do.
  if (!measuring) return { width: text.length * size * 0.5, ascent: size * 0.9, descent: size * 0.25 }
  if (measuring.font !== font) measuring.font = font
  const metrics = measuring.measureText(text)
  return { width: metrics.width, ascent: metrics.fontBoundingBoxAscent, descent: metrics.fontBoundingBoxDescent }
}

/** The same text is asked for on every frame; laying it out again each time would be wasteful. */
const kept = new Map<string, TextLayout>()
const KEPT = 80

export function layoutOf(layer: TextLayer): TextLayout {
  const { text, width, fontSize, fontFamily, fontStyle, align, letterSpacing, lineHeight, textCase, bend, spans } = layer
  const key = JSON.stringify([text, width, fontSize, fontFamily, fontStyle, align, letterSpacing, lineHeight, textCase, bend, spans])
  const layout = kept.get(key) ?? layOutText(layer, measure)
  kept.delete(key)
  kept.set(key, layout)
  if (kept.size > KEPT) kept.delete(kept.keys().next().value!)
  return layout
}

type Context = CanvasRenderingContext2D
/** From a letter's own space to the layer's: turned, scaled, then moved. */
interface Placing {
  x: number
  y: number
  turn: number
  scale: number
}

function place(piece: Piece, pose: Pose, center: { x: number; y: number }): Placing {
  const [sin, cos] = [Math.sin(pose.turn), Math.cos(pose.turn)]
  const [x, y] = [piece.x - center.x, piece.y - center.y]
  return { x: center.x + pose.dx + pose.scale * (x * cos - y * sin), y: center.y + pose.dy + pose.scale * (x * sin + y * cos), turn: pose.turn + piece.turn, scale: pose.scale }
}

function enter(context: Context, { x, y, turn, scale }: Placing): void {
  context.translate(x, y)
  if (turn !== 0) context.rotate(turn)
  if (scale !== 1) context.scale(scale, scale)
}

/** The gradient runs across the whole text, so for a moved letter it is moved back. */
function gradientFill(context: Context, layer: TextLayer, height: number, { x, y, turn, scale }: Placing): CanvasGradient | string {
  const { gradient, width } = layer
  if (!gradient) return layer.fill
  const [sin, cos] = [Math.sin(-turn), Math.cos(-turn)]
  const back = (px: number, py: number): [number, number] => [((px - x) * cos - (py - y) * sin) / scale, ((px - x) * sin + (py - y) * cos) / scale]
  const [cx, cy] = [width / 2, height / 2]
  let fill: CanvasGradient
  if (gradient.type === 'radial') fill = context.createRadialGradient(...back(cx, cy), 0, ...back(cx, cy), Math.max(width, height) / 2 / scale)
  else {
    const angle = (gradient.angle * Math.PI) / 180
    const reach = (Math.abs(Math.cos(angle)) * width + Math.abs(Math.sin(angle)) * height) / 2
    const [dx, dy] = [Math.cos(angle) * reach, Math.sin(angle) * reach]
    fill = context.createLinearGradient(...back(cx - dx, cy - dy), ...back(cx + dx, cy + dy))
  }
  fill.addColorStop(0, withOpacity(layer.fill, gradient.startOpacity))
  fill.addColorStop(1, withOpacity(gradient.color, gradient.endOpacity))
  return fill
}

/** A panel behind one line, or a band along its arc. */
function paintPanel(context: Context, line: TextLine, circle: TextLayout['circle'], pad: number, radius: number): void {
  const height = line.height + pad
  const round = Math.min(1, radius / 100)
  if (circle && line.arc) {
    const { radius: arc, from, to } = line.arc
    const reach = pad / Math.max(1, arc)
    context.beginPath()
    // Angles are measured from the top of the circle, or from its bottom for hanging text.
    const turn = (angle: number) => (circle.outside ? angle - Math.PI / 2 : Math.PI / 2 - angle)
    context.arc(circle.x, circle.y, arc, turn(from - reach), turn(to + reach), !circle.outside)
    context.lineWidth = height
    context.lineCap = round > 0.5 ? 'round' : 'butt'
    context.stroke()
    return
  }
  context.beginPath()
  context.roundRect(line.x - pad, line.top - pad / 2, line.width + pad * 2, height, (round * height) / 2)
  context.fill()
}

function paintBox(context: Context, layer: TextLayer, layout: TextLayout, alphaOf: (line: number) => number): void {
  const { box } = layer
  const lines = layout.lines.filter(({ width }) => width > 0)
  if (!box || lines.length === 0) return
  const pad = (box.padding / 100) * layer.fontSize
  context.save()
  const alpha = context.globalAlpha
  context.fillStyle = box.color
  context.strokeStyle = box.color
  if (box.fit === 'lines' || layout.circle) {
    layout.lines.forEach((line, index) => {
      if (line.width === 0) return
      context.globalAlpha = alpha * box.opacity * alphaOf(index)
      paintPanel(context, line, layout.circle, pad, box.radius)
    })
  } else {
    context.globalAlpha = alpha * box.opacity * alphaOf(0)
    const left = Math.min(...lines.map(({ x }) => x))
    const right = Math.max(...lines.map(({ x, width }) => x + width))
    const [first, last] = [lines[0], lines[lines.length - 1]]
    const height = last.top + last.height - first.top + pad
    context.beginPath()
    // As round as one line can be, so several lines don't turn into an egg.
    context.roundRect(left - pad, first.top - pad / 2, right - left + pad * 2, height, (box.radius / 100) * Math.min(height, first.height + pad) * 0.5)
    context.fill()
  }
  context.restore()
}

export function richTextScene(layer: TextLayer): Konva.ShapeConfig['sceneFunc'] {
  return (konvaContext) => {
    const context = konvaContext._context as Context
    const layout = layoutOf(layer)
    const { motion, played } = layer
    const count = motion ? layout.centers[motion.by].length : 0
    const poses = motion && played ? Array.from({ length: count }, (_, index) => poseOf(motion, index, count, played, layer.fontSize)) : null
    const poseFor = (piece: Piece) => (motion && poses ? poses[piece[motion.by]] : RESTING)
    const centerFor = (piece: Piece) => (motion ? layout.centers[motion.by][piece[motion.by]] : { x: 0, y: 0 })
    const total = layer.reveal < 1 ? (layout.pieces[layout.pieces.length - 1]?.order ?? -1) + 1 : 0
    const typed = layer.reveal < 1 ? Math.floor(total * layer.reveal + 1e-6) : Infinity
    const shown = layout.pieces.filter((piece) => piece.order < typed && poseFor(piece).alpha > 0)
    const alpha = context.globalAlpha

    context.textAlign = 'center'
    context.textBaseline = 'alphabetic'
    context.lineJoin = 'round'
    // The panel comes with the first of its letters.
    paintBox(context, layer, layout, (line) => {
      if (typed === 0) return 0
      const first = layout.pieces.find((piece) => piece.line === line)
      return first && poses ? poseFor(first).alpha : 1
    })

    const paintBehind = (piece: Piece, color: string, share: number) => {
      const neighbour = shown.find((other) => other.letter === piece.letter + 1 && other.line === piece.line && other.word === piece.word)
      // A stroke along a whole line goes on through the space after a word.
      const next = !neighbour && motion?.kind === 'marker' && motion.by === 'line' ? shown.find((other) => other.line === piece.line && other.word === piece.word + 1) : undefined
      const gap = next ? Math.max(0, next.x - next.width / 2 - (piece.x + piece.width / 2)) : 0
      const pad = piece.size * 0.08
      context.save()
      enter(context, place(piece, poseFor(piece), centerFor(piece)))
      context.globalAlpha = alpha * poseFor(piece).alpha
      context.fillStyle = color
      // Reaches a little into the next letter, so that no hairline shows between them.
      context.fillRect(-piece.width / 2 - pad, -piece.size * 0.82, (piece.width + pad * 2 + (neighbour ? 0.5 : 0) + gap) * share, piece.size * 1.06)
      context.restore()
    }
    if (motion?.kind === 'marker' && poses) {
      // One stroke per word or line, drawn from its beginning.
      poses.forEach(({ swept }, unit) => {
        const pieces = shown.filter((piece) => piece[motion.by] === unit)
        const width = pieces.reduce((sum, piece) => sum + piece.width, 0)
        let done = 0
        for (const piece of pieces) {
          const share = Math.min(1, Math.max(0, (swept * width - done) / piece.width))
          if (share > 0) paintBehind(piece, motion.color, share)
          done += piece.width
        }
      })
    }
    for (const piece of shown) if (piece.look?.mark) paintBehind(piece, piece.look.mark, 1)

    const paint = (draw: (piece: Piece, at: Placing) => void) => {
      for (const piece of shown) {
        const at = place(piece, poseFor(piece), centerFor(piece))
        context.save()
        enter(context, at)
        context.globalAlpha = alpha * poseFor(piece).alpha
        if (context.font !== piece.font) context.font = piece.font
        draw(piece, at)
        context.restore()
      }
    }
    // All outlines first, or one letter's would cover its neighbour.
    if (layer.strokeWidth > 0) {
      paint((piece) => {
        context.strokeStyle = layer.strokeColor
        context.lineWidth = layer.strokeWidth * 2
        context.strokeText(piece.text, 0, 0)
      })
    }
    paint((piece, at) => {
      const { color, mark } = piece.look ?? {}
      context.fillStyle = color ?? (mark ? readableOn(mark) : gradientFill(context, layer, layout.height, at))
      context.fillText(piece.text, 0, 0)
    })
  }
}
