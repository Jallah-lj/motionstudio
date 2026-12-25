import { createId } from '../utils/id'
import { clamp } from '../utils/math'
import { build } from './template-parts'
import type { LayerSpec, Tracks } from './template-parts'
import type { Layer, ShapeLayerType } from './types'

/**
 * Decorations made of ordinary shapes with keyframes, so they export everywhere.
 * Snow, lights and the frame cover the whole video; fireworks and confetti start at the playhead.
 */
export const EFFECTS = [
  { id: 'snow', label: 'Snow' },
  { id: 'lights', label: 'Twinkling lights' },
  { id: 'fireworks', label: 'Fireworks' },
  { id: 'confetti', label: 'Confetti' },
  { id: 'goldFrame', label: 'Gold frame' },
] as const
export type EffectId = (typeof EFFECTS)[number]['id']

export interface EffectContext {
  frame: number
  fps: number
  durationFrames: number
  width: number
  height: number
  /** Size of the pieces; by default it follows the canvas. */
  unit?: number
}

/** Longer videos get this much from the playhead on, which keeps the number of keyframes sensible. */
export const MAX_EFFECT_SECONDS = 60

const FESTIVE = ['#ffd76a', '#ff5a4d', '#fff3d6', '#5fe0a0', '#6cb8ff'] as const
export const GOLD = { fill: '#b8892b', gradient: { type: 'linear', angle: 35, color: '#fbeab4', startOpacity: 1, endOpacity: 1 } } as const

/** Repeatable, so that the same effect always looks the same. */
function randomizer(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 16_807) % 2_147_483_647
    return state / 2_147_483_647
  }
}

interface Span {
  from: number
  /** The last frame it is on screen. */
  to: number
}

function wholeVideo({ frame, fps, durationFrames }: EffectContext): Span {
  const length = Math.min(durationFrames, MAX_EFFECT_SECONDS * fps)
  const from = clamp(Math.round(frame), 0, durationFrames - length)
  return { from, to: from + length - 1 }
}

/** From the playhead, or earlier when the video would end before it is over. */
function fromPlayhead({ frame, durationFrames }: EffectContext, frames: number): Span {
  const from = clamp(Math.round(frame), 0, Math.max(0, durationFrames - frames))
  return { from, to: Math.min(durationFrames - 1, from + frames - 1) }
}

/** Falls from above the canvas to below it, again and again. `phase` 0..1 is how far down it is at first. */
function falling(span: Span, period: number, phase: number, top: number, bottom: number, x: (round: number) => [number, number]): Tracks {
  const y: NonNullable<Tracks['y']> = []
  const across: NonNullable<Tracks['x']> = []
  let start = span.from - phase * period
  for (let round = 0; start <= span.to; round += 1) {
    const [left, right] = x(round)
    const at = (frame: number) => (frame - start) / period
    const first = Math.max(span.from, Math.ceil(start))
    const last = Math.min(span.to, Math.ceil(start + period) - 1)
    for (const frame of last > first ? [first, last] : [first]) {
      // Below the canvas it waits, then it is back at the top at once.
      const easing = frame === last ? 'hold' : 'linear'
      y.push([frame, top + (bottom - top) * at(frame), easing])
      across.push([frame, left + (right - left) * at(frame), easing])
    }
    start += period
  }
  return { x: across, y }
}

export function createEffect(id: EffectId, context: EffectContext): Layer[] {
  const { fps, width, height } = context
  const unit = context.unit ?? Math.min(width, height) / 1080
  const random = randomizer(97)
  const { label } = EFFECTS.find((effect) => effect.id === id)!
  const groupId = createId()
  const layers: Layer[] = []
  // Locked, so that the picture underneath can still be tapped and moved.
  const add = (type: ShapeLayerType, { from, to }: Span, { animate, ...spec }: LayerSpec) => {
    if (from >= context.durationFrames) return
    // In very short videos several keyframes can fall on the same frame: the last one counts.
    const tracks = Object.fromEntries(Object.entries(animate ?? {}).map(([property, keys]) => [property, keys.filter(([frame], index) => frame !== keys[index + 1]?.[0])]))
    layers.push(build(type, label, { inFrame: from, outFrame: to + 1, groupId, locked: true, ...spec, animate: tracks }))
  }

  switch (id) {
    case 'snow': {
      const span = wholeVideo(context)
      for (let i = 0; i < 38; i += 1) {
        const size = (6 + random() ** 2 * 18) * unit
        // Larger flakes seem closer, so they fall faster.
        const period = (9 - (size / unit / 24) * 5 + random()) * fps
        const home = random()
        const sway = (random() - 0.5) * 160 * unit
        add('circle', span, {
          width: size,
          height: size,
          fill: '#ffffff',
          opacity: 0.6 + random() * 0.4,
          // Otherwise white snow can't be seen on a white background.
          shadow: { color: '#3f6fa8', blur: 7 * unit, offsetX: 0, offsetY: 0 },
          animate: falling(span, period, random(), -size * 2, height + size, (round) => {
            const x = ((home + round * 0.382) % 1) * width
            return [x, x + sway]
          }),
        })
      }
      break
    }
    case 'lights': {
      const span = wholeVideo(context)
      const swags = width > height ? 4 : 3
      const perSwag = 6
      const point = (index: number) => {
        const within = (index % perSwag) / perSwag
        return { x: (index / (swags * perSwag)) * width, y: (26 + Math.sin(within * Math.PI) * 92) * unit }
      }
      const count = swags * perSwag
      for (let i = 0; i < count; i += 1) {
        const [a, b] = [point(i), point(i + 1)]
        const length = Math.hypot(b.x - a.x, b.y - a.y) + 2 * unit
        add('rectangle', span, {
          x: (a.x + b.x - length) / 2,
          y: (a.y + b.y) / 2 - 2 * unit,
          width: length,
          height: 4 * unit,
          rotation: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
          fill: '#1d3326',
        })
      }
      for (let i = 0; i <= count; i += 1) {
        const { x, y } = point(i)
        const size = 30 * unit
        const color = FESTIVE[i % FESTIVE.length]
        const opacity: NonNullable<Tracks['opacity']> = []
        let bright = i % 2 === 0
        for (let frame = span.from; frame < span.to; frame += Math.round((0.5 + random() * 0.4) * fps)) {
          opacity.push([frame, bright ? 1 : 0.35, 'easeInOut'])
          bright = !bright
        }
        add('circle', span, { x: x - size / 2, y, width: size, height: size, fill: color, shadow: { color, blur: 34 * unit, offsetX: 0, offsetY: 0 }, animate: { opacity } })
      }
      break
    }
    case 'fireworks': {
      const bursts = [[0.3, 0.26], [0.72, 0.18], [0.5, 0.36], [0.2, 0.14]] as const
      const seconds = (value: number) => Math.round(value * fps)
      const life = seconds(1.5)
      const gap = seconds(0.45)
      const { from } = fromPlayhead(context, life + gap * (bursts.length - 1) + 1)
      bursts.forEach(([left, down], burst) => {
        const start = from + burst * gap
        const span = { from: start, to: Math.min(context.durationFrames - 1, start + life) }
        const center = { x: width * left, y: height * down }
        const colors = [FESTIVE[burst % FESTIVE.length], '#fff3d6']
        const sparks = 24
        for (let i = 0; i < sparks; i += 1) {
          const angle = (i / sparks) * Math.PI * 2 + burst
          const reach = (i % 2 === 0 ? 300 : 190) * unit * (0.9 + random() * 0.2)
          const length = (i % 2 === 0 ? 64 : 40) * unit
          const thickness = (i % 2 === 0 ? 11 : 8) * unit
          const open = Math.min(span.to, start + seconds(0.6))
          const [x, y] = [center.x - length / 2, center.y - thickness / 2]
          const color = colors[i % 2]
          add('rectangle', span, {
            width: length,
            height: thickness,
            cornerRadius: thickness / 2,
            rotation: (angle * 180) / Math.PI,
            fill: color,
            shadow: { color, blur: 22 * unit, offsetX: 0, offsetY: 0 },
            animate: {
              x: [[start, x], [open, x + Math.cos(angle) * reach, 'linear'], [span.to, x + Math.cos(angle) * reach * 1.1]],
              y: [[start, y], [open, y + Math.sin(angle) * reach, 'easeIn'], [span.to, y + Math.sin(angle) * reach * 1.1 + 110 * unit]],
              opacity: [[start, 1, 'linear'], [open, 1, 'easeIn'], [span.to, 0]],
            },
          })
        }
      })
      break
    }
    case 'confetti': {
      const colors = ['#d4af37', '#ff5a4d', '#ffffff', '#2f9e6b', '#3f7fe0', '#ff8fb1']
      const { from } = fromPlayhead(context, Math.round(4 * fps))
      for (let i = 0; i < 42; i += 1) {
        const start = from + Math.round(random() * Math.min(1.2 * fps, context.durationFrames / 3))
        const span = { from: start, to: Math.min(context.durationFrames - 1, start + Math.round((1.9 + random() * 0.8) * fps)) }
        const size = (16 + random() * 16) * unit
        const x = random() * width
        const round = i % 4 === 0
        add(round ? 'circle' : 'rectangle', span, {
          width: size,
          height: round ? size : size * 1.7,
          fill: colors[i % colors.length],
          animate: {
            x: [[start, x, 'easeInOut'], [span.to, x + (random() - 0.5) * 260 * unit]],
            y: [[start, -size * 2, 'linear'], [span.to, height + size]],
            rotation: [[start, random() * 180, 'linear'], [span.to, (random() - 0.5) * 1080]],
          },
        })
      }
      break
    }
    case 'goldFrame': {
      const span = { from: 0, to: context.durationFrames - 1 }
      // A thick line with a thin one inside it.
      for (const [inset, thickness] of [[30, 16], [58, 4]].map((line) => line.map((value) => value * unit))) {
        const [w, h] = [width - inset * 2, height - inset * 2]
        for (const [x, y, barWidth, barHeight] of [
          [inset, inset, w, thickness],
          [inset, height - inset - thickness, w, thickness],
          [inset, inset, thickness, h],
          [width - inset - thickness, inset, thickness, h],
        ]) {
          add('rectangle', span, { x, y, width: barWidth, height: barHeight, ...GOLD, outFrame: null })
        }
      }
      break
    }
  }
  return layers
}
