import { createId } from '../utils/id'
import { animate, inFrames, plate, scatter } from './edit-parts'
import type { Canvas, Ease, Key, Shot } from './edit-parts'
import type { EditStyle } from './edit-styles'
import { createEffect } from './effects'
import { createShapeLayer } from './project-factory'
import { build } from './template-parts'
import type { Layer, ShapeId } from './types'

/** Small moving things over the pictures of an automatic edit: graphics, light and floating pieces. */

const GLIDE: Ease = [0.16, 1, 0.3, 1]
const SPRING: Ease = [0.34, 1.56, 0.64, 1]
const CLEAR = '#ffffff00'

interface OverlayContext {
  shots: readonly Shot[]
  style: EditStyle
  canvas: Canvas
  /** Something to repeat in large letters; may be empty. */
  words: string
}

type Overlay = (context: OverlayContext) => Layer[]

const endOf = (shots: readonly Shot[]) => shots[shots.length - 1].end
const together = (layers: Layer[]): Layer[] => {
  const groupId = createId()
  return layers.map((layer) => ({ ...layer, groupId }))
}

/** Squares, crosses and bars that spring up on each cut, each time somewhere else. */
const shapes: Overlay = ({ shots, style, canvas: { width, height } }) => {
  const short = Math.min(width, height)
  const count = shots.length > 24 ? 3 : 5
  return shots.flatMap(({ start, end }, index) =>
    together(
      Array.from({ length: count }, (_, piece) => {
        const salt = index * 11 + piece
        const kind = (piece + index) % 5
        // Along the edges, where they do not cover a face.
        const left = scatter(salt, 41) < 0
        const x = width * (left ? 0.04 + Math.abs(scatter(salt, 42)) * 0.16 : 0.8 + Math.abs(scatter(salt, 42)) * 0.15)
        const y = height * (0.09 + Math.abs(scatter(salt, 43)) * 0.8)
        const fill = piece % 2 === 0 ? style.accent : '#ffffff'
        const size = short * (0.04 + Math.abs(scatter(salt, 44)) * 0.045)
        const box = kind === 1 ? { width: size * 3.4, height: size * 0.42 } : { width: size, height: size }
        const from = Math.min(end - 1, start + piece * 2)
        const drift = (left ? 1 : -1) * short * 0.05
        const spec = { name: 'Graphic', x, y, ...box, fill }
        const layer = kind === 0 || kind === 1 ? build('rectangle', 'Graphic', spec) : kind === 3 ? build('circle', 'Graphic', { ...spec, fill: CLEAR, strokeColor: fill, strokeWidth: size * 0.16 }) : createShapeLayer((['plus', 'triangle'] as const)[kind === 2 ? 0 : 1], spec)
        return inFrames(animate(layer, { scale: [[from, 0.02, SPRING], [Math.min(end, from + 9), 1]], x: [[from, 0, 'linear'], [end, drift]], rotation: [[from, kind === 1 ? 0 : -90, GLIDE], [Math.min(end, from + 14), 0]] }), from, end)
      }),
    ),
  )
}

/** Fields of small dots in two corners. */
const dots: Overlay = ({ shots, canvas: { width, height } }) => {
  const short = Math.min(width, height)
  const size = short * 0.03
  const field = (x: number, y: number, back: number): Layer =>
    animate(build('text', 'Dots', { x, y, width: size * 14, height: size * 9, text: Array(6).fill('• • • • • •').join('\n'), fontSize: size, lineHeight: 1.35, letterSpacing: 18, fill: '#ffffff', opacity: 0.55, fontFamily: 'Arial, sans-serif', outFrame: endOf(shots) }), { x: [[0, 0, 'linear'], [endOf(shots), back * short * 0.12]], reveal: [[0, 0], [24, 1]] })
  return together([field(width * 0.06, height * 0.1, 1), field(width * 0.94 - size * 9, height * 0.78, -1)])
}

/** The corners of a viewfinder. */
const corners: Overlay = ({ shots, style, canvas: { width, height } }) => {
  const short = Math.min(width, height)
  const [inset, long, thick] = [short * 0.055, short * 0.1, Math.max(2, short * 0.006)]
  const fill = style.accent
  const pieces: Layer[] = []
  for (const right of [false, true])
    for (const low of [false, true]) {
      const [x, y] = [right ? width - inset : inset, low ? height - inset : inset]
      const from = { x: (right ? 1 : -1) * long, y: (low ? 1 : -1) * long }
      for (const level of [true, false]) {
        const box = level ? { x: right ? x - long : x, y: low ? y - thick : y, width: long, height: thick } : { x: right ? x - thick : x, y: low ? y - long : y, width: thick, height: long }
        pieces.push(inFrames(animate(plate('Corner', box, { fill }), { x: [[0, from.x, GLIDE], [18, 0]], y: [[0, from.y, GLIDE], [18, 0]] }), 0, endOf(shots)))
      }
    }
  return together(pieces)
}

/** A camera that is recording. */
const recording: Overlay = (context) => {
  const { shots, canvas: { width, height, fps } } = context
  const short = Math.min(width, height)
  const end = endOf(shots)
  const size = short * 0.036
  const [x, y] = [short * 0.09, short * 0.09]
  const blink: Key[] = []
  for (let frame = 0, on = true; frame < end; frame += Math.round(fps / 2), on = !on) blink.push([frame, on ? 1 : 0, 'hold'])
  return [
    ...corners(context),
    ...together([
      inFrames(animate(build('circle', 'Recording', { x, y: y + size * 0.12, width: size * 0.9, height: size * 0.9, fill: '#ff2b2b' }), { opacity: blink }), 0, end),
      inFrames(build('text', 'REC', { x: x + size * 1.3, y, width: size * 6, height: size * 1.2, text: 'REC', fontSize: size, fontStyle: 'bold', fill: '#ffffff', fontFamily: 'Courier New, Courier, monospace', shadow: { color: '#000000', blur: size * 0.3, offsetX: 0, offsetY: 0 } }), 0, end),
    ]),
  ]
}

/** An old tape: a label, and a band of noise that rolls through. */
const tape: Overlay = ({ shots, canvas: { width, height, fps } }) => {
  const short = Math.min(width, height)
  const end = endOf(shots)
  const size = short * 0.05
  const layers: Layer[] = [inFrames(build('text', 'PLAY', { x: short * 0.07, y: short * 0.07, width: size * 9, height: size * 1.3, text: 'PLAY ►', fontSize: size, fontStyle: 'bold', fill: '#ffffff', fontFamily: 'Courier New, Courier, monospace', shadow: { color: '#2b5bff', blur: 2, offsetX: size * 0.08, offsetY: 0 } }), 0, end)]
  for (let start = 10, round = 0; start < end; start += Math.round(fps * 2.4), round += 1) {
    const to = Math.min(end, start + Math.round(fps * 1.3))
    const roll = (name: string, tall: number, lag: number, opacity: number) => inFrames(animate(plate(name, { x: 0, y: -tall, width, height: tall }, { fill: '#ffffff', opacity }), { y: [[start, lag, 'linear'], [to, height + tall + lag]] }), start, to)
    layers.push(roll('Tape noise', height * 0.05, 0, 0.12), roll('Tape noise', height * 0.006, -height * 0.02, 0.4))
  }
  return layers
}

/** Colour that washes in from one side on the cuts, over a soft tint that stays. */
const wash: Overlay = ({ shots, style, canvas: { width, height } }) => {
  const end = endOf(shots)
  const tint = (angle: number, startOpacity: number, endOpacity: number) => plate('Colour wash', { x: 0, y: 0, width, height }, { fill: style.accent, gradient: { type: 'linear', angle, color: style.accent, startOpacity, endOpacity } })
  return [
    { ...inFrames(tint(300, 0.5, 0), 0, end) },
    ...shots.slice(1).flatMap(({ start }, index) => (index % 2 === 0 ? [inFrames(animate(tint(index % 4 === 0 ? 0 : 180, 0.95, 0), { opacity: [[Math.max(0, start - 5), 0, 'easeOut'], [start, 1, 'easeInOut'], [start + 14, 0]] }), Math.max(0, start - 5), Math.min(end, start + 15))] : [])),
  ]
}

/** The title in outlined letters, running across the top and the bottom. */
const ticker: Overlay = ({ shots, style, words, canvas: { width, height } }) => {
  if (!words) return []
  const end = endOf(shots)
  const size = Math.min(width, height) * 0.13
  const line = Array(Math.max(4, Math.ceil(70 / (words.length + 3)))).fill(words.toUpperCase()).join('  •  ')
  // Wide enough never to break the line.
  const long = line.length * size
  return together(
    [0, 1].map((low) => {
      const spec = { x: low ? -long * 0.3 : 0, y: low ? height - size * 1.45 : size * 0.25, width: long, height: size * 1.2, text: line, fontSize: size, fontFamily: style.font, fontStyle: 'bold' as const, fill: CLEAR, strokeColor: '#ffffff', strokeWidth: size * 0.012, opacity: 0.6 }
      return inFrames(animate(build('text', 'Running words', spec), { x: [[0, 0, 'linear'], [end, (low ? 1 : -1) * Math.min(long * 0.28, end * size * 0.03)]] }), 0, end)
    }),
  )
}

/** The number of each picture, and a line that fills up. */
const counter: Overlay = ({ shots, style, canvas: { width, height } }) => {
  const short = Math.min(width, height)
  const end = endOf(shots)
  const size = short * 0.075
  const [x, y] = [short * 0.07, height * 0.055]
  const bar = { x, y: y + size * 1.3, width: width - x * 2, height: Math.max(2, short * 0.004) }
  const shade = { color: '#000000', blur: size * 0.3, offsetX: 0, offsetY: 0 }
  return [
    ...together([
      inFrames(plate('Line', bar, { fill: '#ffffff', opacity: 0.35 }), 0, end),
      inFrames(animate(plate('Progress', bar, { fill: style.accent }), { width: [[0, 1, 'linear'], [end, bar.width]] }), 0, end),
      inFrames(build('text', 'Pictures', { x: x + bar.width - size * 3, y: y + size * 0.35, width: size * 3, height: size * 0.7, text: String(shots.length).padStart(2, '0'), align: 'right', fontSize: size * 0.5, fontFamily: style.font, fill: '#ffffff', shadow: shade }), 0, end),
    ]),
    ...shots.map(({ start, end: until }, index) => inFrames(build('text', 'Number', { x, y, width: size * 3, height: size * 1.2, text: String(index + 1).padStart(2, '0'), fontSize: size, fontStyle: 'bold', fontFamily: style.font, fill: '#ffffff', shadow: shade, motion: { kind: 'rise', by: 'letter', frames: 9, stagger: 2, color: style.accent, leave: false } }), start, until)),
  ]
}

/** A thin line of light across the picture on every other cut. */
const flare: Overlay = ({ shots, style, canvas: { width, height } }) => {
  const end = endOf(shots)
  return shots.slice(1).flatMap(({ start }, index) => {
    if (index % 2 === 1) return []
    const [from, to] = [Math.max(0, start - 8), Math.min(end, start + 18)]
    const y = height * (0.42 + scatter(index, 51) * 0.16)
    const side = index % 4 === 0 ? 1 : -1
    const beam = (long: number, thick: number, fill: string, blur: number) =>
      build('circle', 'Light streak', { x: width / 2 - long / 2, y: y - thick / 2, width: long, height: thick, fill, gradient: { type: 'radial', angle: 0, color: style.accent, startOpacity: 1, endOpacity: 0 }, shadow: { color: style.accent, blur, offsetX: 0, offsetY: 0 } })
    const move = (layer: Layer, most = 1) => inFrames(animate(layer, { x: [[from, -side * width * 0.5, 'linear'], [to, side * width * 0.5]], opacity: [[from, 0, 'easeOut'], [start, most, 'easeIn'], [to - 1, 0]] }), from, to)
    return together([move(beam(width * 2.2, height * 0.006, '#ffffff', height * 0.02)), move(beam(width * 0.5, height * 0.02, '#ffffff', height * 0.04)), move(beam(height * 0.34, height * 0.34, style.accent, 0), 0.5), move(beam(height * 0.05, height * 0.05, '#ffffff', height * 0.03))])
  })
}

/** Film burning through: warm light that swallows each cut. */
const burn: Overlay = ({ shots, canvas: { width, height } }) => {
  const end = endOf(shots)
  const size = Math.hypot(width, height) * 1.2
  return shots.slice(1).flatMap(({ start }, index) => {
    const [from, to] = [Math.max(0, start - 9), Math.min(end, start + 13)]
    const spot = (salt: number, fill: string, edge: string, share: number) => {
      const [x, y] = [width * (0.5 + scatter(index, salt) * 0.55) - (size * share) / 2, height * (0.5 + scatter(index, salt + 1) * 0.55) - (size * share) / 2]
      return inFrames(animate(build('circle', 'Film burn', { x, y, width: size * share, height: size * share, fill, gradient: { type: 'radial', angle: 0, color: edge, startOpacity: 1, endOpacity: 0 } }), { scale: [[from, 0.4, 'easeOut'], [to, 1.25]], opacity: [[from, 0, 'easeIn'], [start, 1, 'easeOut'], [to - 1, 0]] }), from, to)
    }
    return together([spot(61, '#ff7a1a', '#ff2a00', 1), spot(63, '#ffd27a', '#ff6a00', 0.8), spot(65, '#fff6dc', '#ffb347', 0.5)])
  })
}

/** A thin line all around, drawn as the video begins. */
const line: Overlay = ({ shots, style, canvas: { width, height } }) => {
  const short = Math.min(width, height)
  const [inset, thick] = [short * 0.045, Math.max(2, short * 0.004)]
  const [w, h] = [width - inset * 2, height - inset * 2]
  const draw = (box: { x: number; y: number; width: number; height: number }, level: boolean, back: boolean, wait: number) => {
    const long = level ? box.width : box.height
    const grow = [[wait, 1, GLIDE], [wait + 22, long]] as Key[]
    const slide = [[wait, back ? long : 0, GLIDE], [wait + 22, 0]] as Key[]
    return inFrames(animate(plate('Frame line', box, { fill: style.accent }), level ? { width: grow, x: slide } : { height: grow, y: slide }), 0, endOf(shots))
  }
  return together([
    draw({ x: inset, y: inset, width: w, height: thick }, true, false, 0),
    draw({ x: inset + w - thick, y: inset, width: thick, height: h }, false, false, 6),
    draw({ x: inset, y: inset + h - thick, width: w, height: thick }, true, true, 0),
    draw({ x: inset, y: inset, width: thick, height: h }, false, true, 6),
  ])
}

interface Floating {
  shape: ShapeId | 'circle'
  colors: readonly string[]
  /** Rising, or falling. */
  up: boolean
  /** Share of the canvas' shorter side. */
  size: [number, number]
  /** Degrees over its whole way. */
  turn: number
  glow: number
}

/** Pieces that keep coming, each once across the canvas. */
const floating = ({ shape, colors, up, size, turn, glow }: Floating): Overlay => ({ shots, canvas: { width, height, fps } }) => {
  const end = endOf(shots)
  const short = Math.min(width, height)
  const count = Math.min(70, Math.round((end / fps) * 3) + 8)
  return together(
    Array.from({ length: count }, (_, index) => {
      const share = Math.abs(scatter(index, 71))
      const side = short * (size[0] + (size[1] - size[0]) * share ** 2)
      const length = Math.round(fps * (6.5 - share * 2.5))
      // The first ones are already on their way.
      const start = Math.round((index / count) * (end + length * 0.6) - length * 0.6)
      const x = width * (0.5 + scatter(index, 72) * 0.52) - side / 2
      const [low, high] = [height + side, -side * 2]
      const at = (frame: number) => ({ y: (up ? low : high) + ((up ? high - low : low - high) * (frame - start)) / length, x: x + ((scatter(index, 73) * short * 0.24) * (frame - start)) / length })
      const [from, to] = [Math.max(0, start), Math.min(end, start + length)]
      const spec = { x, y: 0, width: side, height: side, fill: colors[index % colors.length] }
      const layer = shape === 'circle' ? build('circle', 'Floating', spec) : createShapeLayer(shape, { name: 'Floating', ...spec })
      const lit = { ...layer, y: 0, shadow: glow > 0 ? { color: spec.fill, blur: side * glow, offsetX: 0, offsetY: 0 } : null }
      const spin = scatter(index, 74) * turn
      const full = 0.55 + share * 0.45
      return inFrames(animate(lit, { x: [[from, at(from).x - x, 'linear'], [to, at(to).x - x]], y: [[from, at(from).y, 'linear'], [to, at(to).y]], rotation: [[from, spin, 'linear'], [to, spin + turn]], opacity: [[from, start < 0 ? full : 0, 'easeOut'], [from + Math.round((to - from) * 0.25), full, 'easeIn'], [to - 1, up ? 0 : full]] }), from, Math.max(from + 1, to))
    }).filter((layer) => layer.outFrame! - layer.inFrame > 4),
  )
}

/** Four-pointed glints that flash for a moment here and there. */
const sparkles: Overlay = ({ shots, canvas: { width, height, fps } }) => {
  const end = endOf(shots)
  const short = Math.min(width, height)
  const layers: Layer[] = []
  for (let index = 0, start = 4; start < end - 8; index += 1, start += Math.round(fps * 0.24)) {
    const size = short * (0.05 + Math.abs(scatter(index, 81)) * 0.11)
    const to = Math.min(end, start + Math.round(fps * 0.75))
    const middle = Math.round((start + to) / 2)
    const [x, y] = [width * (0.5 + scatter(index, 82) * 0.46) - size / 2, height * (0.5 + scatter(index, 83) * 0.46) - size / 2]
    layers.push(inFrames(animate({ ...createShapeLayer('sparkle', { name: 'Sparkle', x, y, width: size, height: size, fill: '#fffaf0' }), shadow: { color: '#ffd98a', blur: size * 0.5, offsetX: 0, offsetY: 0 } }, { scale: [[start, 0.02, 'easeOut'], [middle, 1, 'easeIn'], [to - 1, 0.02]], rotation: [[start, -25, 'linear'], [to, 25]] }), start, to))
  }
  return layers.length > 1 ? together(layers.slice(0, 160)) : layers
}

const snow: Overlay = ({ shots, canvas }) => createEffect('snow', { frame: 0, fps: canvas.fps, durationFrames: endOf(shots), width: canvas.width, height: canvas.height })

/** Fire along the bottom edge. */
const flames: Overlay = ({ shots, canvas: { width, height } }) => {
  const thick = height * 0.02
  return [inFrames({ ...plate('Flames', { x: -width * 0.02, y: height - thick * 0.6, width: width * 1.04, height: thick }, { fill: '#ff6a14' }), fire: { height: Math.round(height * 0.3), heat: 66, color: '#ff6a14', only: true } } as Layer, 0, endOf(shots))]
}

export const OVERLAYS = {
  flames,
  shapes, dots, corners, recording, tape, wash, ticker, counter, flare, burn, line, sparkles, snow,
  embers: floating({ shape: 'circle', colors: ['#ffb347', '#ff7a1a', '#ffe08a'], up: true, size: [0.004, 0.013], turn: 0, glow: 2.4 }),
  hearts: floating({ shape: 'heart', colors: ['#ff5d7d', '#ff9db0', '#ffffff'], up: true, size: [0.022, 0.075], turn: 24, glow: 0 }),
  petals: floating({ shape: 'drop', colors: ['#ffd3de', '#ffb6c9', '#fff1f4'], up: false, size: [0.026, 0.075], turn: 420, glow: 0 }),
} satisfies Record<string, Overlay>
export type OverlayId = keyof typeof OVERLAYS
