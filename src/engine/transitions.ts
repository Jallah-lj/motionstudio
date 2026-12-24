import { createId } from '../utils/id'
import { clamp } from '../utils/math'
import { upsertKeyframe } from './animation'
import { createLayer } from './project-factory'
import type { AnimatableProperty, EasingName, Layer, ShapeLayerType } from './types'

/**
 * Transitions made of ordinary shapes that close over the canvas and open
 * again. The canvas is fully covered at the playhead, so that is the frame at
 * which one group of layers can end and the next can begin.
 */
export const TRANSITIONS = [
  { id: 'fadeBlack', label: 'Fade through black' },
  { id: 'flashWhite', label: 'White flash' },
  { id: 'wipe', label: 'Wipe across' },
  { id: 'wipeUp', label: 'Wipe up' },
  { id: 'curtain', label: 'Curtain' },
  { id: 'circle', label: 'Circle' },
  { id: 'blinds', label: 'Blinds' },
] as const
export type TransitionId = (typeof TRANSITIONS)[number]['id']

export interface TransitionContext {
  frame: number
  fps: number
  durationFrames: number
  width: number
  height: number
}

type Key = [frame: number, value: number, easing?: EasingName]

const HALF_SECONDS = 0.4
const BLINDS = 6

export function createTransition(id: TransitionId, { frame, fps, durationFrames, width, height }: TransitionContext): Layer[] {
  const last = durationFrames - 1
  const middle = clamp(Math.round(frame), 0, last)
  const half = Math.max(1, Math.round((id === 'flashWhite' ? 0.2 : HALF_SECONDS) * fps))
  const start = Math.max(0, middle - half)
  const end = Math.min(last, middle + half)
  const label = TRANSITIONS.find((transition) => transition.id === id)!.label
  const shapes: Layer[] = []

  const cover = (box: { x: number; y: number; width: number; height: number }, fill: string, tracks: Partial<Record<AnimatableProperty, Key[]>>, type: ShapeLayerType = 'rectangle') => {
    let layer: Layer = { ...createLayer(type, { name: label, fill, ...box }), inFrame: start, outFrame: end >= last ? null : end + 1 }
    for (const [property, keys] of Object.entries(tracks) as [AnimatableProperty, Key[]][]) {
      for (const [at, value, easing = 'easeInOut'] of keys) layer = upsertKeyframe(layer, property, at, value, easing)
    }
    shapes.push(layer)
  }
  const full = { x: 0, y: 0, width, height }
  /** Closed at the playhead whatever happens at the scene's edges, so that key is always written last. */
  const through = (before: number, closed: number, after: number): Key[] => [[start, before], [end, after], [middle, closed]]

  switch (id) {
    case 'fadeBlack':
      cover(full, '#000000', { opacity: through(0, 1, 0) })
      break
    case 'flashWhite':
      cover(full, '#ffffff', { opacity: through(0, 1, 0) })
      break
    case 'wipe':
      cover(full, '#5b9dff', { x: through(-width, 0, width) })
      break
    case 'wipeUp':
      cover(full, '#ff7a59', { y: through(height, 0, -height) })
      break
    case 'curtain': {
      const side = Math.ceil(width / 2)
      cover({ ...full, width: side }, '#15171c', { x: through(-side, 0, -side) })
      cover({ ...full, x: width - side, width: side }, '#15171c', { x: through(width, width - side, width) })
      break
    }
    case 'circle': {
      // Just big enough for the circle to reach the canvas corners.
      const size = Math.ceil(Math.hypot(width, height)) + 4
      cover({ x: (width - size) / 2, y: (height - size) / 2, width: size, height: size }, '#ffb454', { scale: through(0.01, 1, 0.01) }, 'circle')
      break
    }
    case 'blinds': {
      const slat = Math.ceil(height / BLINDS)
      for (let i = 0; i < BLINDS; i += 1) {
        const from = i % 2 === 0 ? -width : width
        cover({ x: 0, y: i * slat, width, height: slat }, '#5b9dff', { x: through(from, 0, -from) })
      }
      break
    }
  }
  if (shapes.length === 1) return shapes
  const groupId = createId()
  return shapes.map((layer, index) => ({ ...layer, name: `${label} ${index + 1}`, groupId }))
}
