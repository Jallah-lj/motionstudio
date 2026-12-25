import { cubicBezier } from '../utils/bezier'
import type { BezierCurve } from '../utils/bezier'
import { colorToNumber, mixColors, numberToColor } from '../utils/color'
import { createId } from '../utils/id'
import { captionState } from './layer-looks'
import { ANIMATABLE_PROPERTIES, DEFAULT_BEZIER, LIMITS } from './types'
import type { AnimatableProperty, EasingName, Keyframe, Layer } from './types'

/**
 * Keyframe evaluation, independent of any renderer. The canvas asks
 * `resolveLayerAtFrame` for the state of a layer at the playhead and draws
 * whatever comes back; a future exporter can use the very same function.
 */

const EASING_FUNCTIONS: Record<Exclude<EasingName, 'hold' | 'custom'>, (t: number) => number> = {
  linear: (t) => t,
  easeIn: (t) => t * t * t,
  easeOut: (t) => 1 - (1 - t) ** 3,
  easeInOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
}

export function applyEasing(easing: EasingName, t: number, bezier: BezierCurve = DEFAULT_BEZIER): number {
  if (easing === 'hold') return 0
  if (easing === 'custom') return cubicBezier(bezier, t)
  return EASING_FUNCTIONS[easing](Math.min(1, Math.max(0, t)))
}

/**
 * Samples a keyframe track at a (possibly fractional) frame.
 * Before the first key the first value holds; after the last key the last
 * value holds. Between two keys the *left* key's easing shapes the curve.
 * Returns undefined for an empty track. `mix` blends two key values.
 */
export function sampleTrack(
  track: readonly Keyframe[] | undefined,
  frame: number,
  mix: (from: number, to: number, t: number) => number = mixNumbers,
): number | undefined {
  if (!track || track.length === 0) return undefined
  const keys = isSorted(track) ? track : [...track].sort((a, b) => a.frame - b.frame)
  if (frame <= keys[0].frame) return keys[0].value
  const last = keys[keys.length - 1]
  if (frame >= last.frame) return last.value

  // Binary search for the segment [left, right] containing `frame`.
  let low = 0
  let high = keys.length - 1
  while (high - low > 1) {
    const mid = (low + high) >> 1
    if (keys[mid].frame <= frame) low = mid
    else high = mid
  }
  const left = keys[low]
  const right = keys[high]
  const span = right.frame - left.frame
  if (span <= 0) return right.value
  return mix(left.value, right.value, applyEasing(left.easing, (frame - left.frame) / span, left.bezier))
}

function mixNumbers(from: number, to: number, t: number): number {
  return from + (to - from) * t
}

/** A property's current value in keyframe form (colours become numbers). */
export function keyframeValueOf(layer: Layer, property: AnimatableProperty): number {
  return property === 'fill' ? colorToNumber(layer.fill) : layer[property]
}

function isSorted(track: readonly Keyframe[]): boolean {
  for (let i = 1; i < track.length; i += 1) if (track[i - 1].frame > track[i].frame) return false
  return true
}

export function hasAnimation(layer: Layer): boolean {
  return ANIMATABLE_PROPERTIES.some((property) => (layer.animation.tracks[property]?.length ?? 0) > 0)
}

/** Whether `frame` falls inside the layer's own start and end. */
export function isOnScreen(layer: Pick<Layer, 'inFrame' | 'outFrame'>, frame: number): boolean {
  return frame >= layer.inFrame && (layer.outFrame === null || frame < layer.outFrame)
}

/** Returns the layer as it appears at `frame`. Unanimated layers on screen are returned as-is (same reference). */
export function resolveLayerAtFrame<T extends Layer>(source: T, frame: number): T {
  const shown = source.visible && !isOnScreen(source, frame) ? { ...source, visible: false } : source
  const layer = shown.type === 'text' && shown.captions ? { ...shown, spoken: undefined, ...captionState(shown.captions, shown.captionStyle, frame) } : shown
  if (!hasAnimation(layer)) return layer
  const resolved: T = { ...layer }
  for (const property of ANIMATABLE_PROPERTIES) {
    const track = layer.animation.tracks[property]
    if (property === 'fill') {
      const color = sampleTrack(track, frame, mixColors)
      if (color !== undefined) resolved.fill = numberToColor(color)
      continue
    }
    const value = sampleTrack(track, frame)
    if (value !== undefined) resolved[property] = value
  }
  resolved.opacity = Math.min(1, Math.max(0, resolved.opacity))
  resolved.scale = Math.min(LIMITS.maxScale, Math.max(LIMITS.minScale, resolved.scale))
  resolved.reveal = Math.min(1, Math.max(0, resolved.reveal))
  resolved.width = Math.max(1, resolved.width)
  resolved.height = Math.max(1, resolved.height)
  return resolved
}

/** Inserts or replaces the keyframe for `property` at `frame`, keeping the track sorted. */
export function upsertKeyframe<T extends Layer>(
  layer: T,
  property: AnimatableProperty,
  frame: number,
  value: number,
  easing: EasingName = 'linear',
  bezier?: BezierCurve,
): T {
  const track = layer.animation.tracks[property] ?? []
  const existing = track.find((key) => key.frame === frame)
  const nextTrack = existing
    ? track.map((key) => (key.frame === frame ? { ...key, value, easing, ...(bezier ? { bezier } : {}) } : key))
    : [...track, { id: createId(), frame, value, easing, ...(bezier ? { bezier } : {}) }].sort((a, b) => a.frame - b.frame)
  return { ...layer, animation: { tracks: { ...layer.animation.tracks, [property]: nextTrack } } }
}

export function removeKeyframe<T extends Layer>(layer: T, property: AnimatableProperty, keyframeId: string): T {
  const track = layer.animation.tracks[property]
  if (!track) return layer
  const nextTrack = track.filter((key) => key.id !== keyframeId)
  const tracks = { ...layer.animation.tracks }
  if (nextTrack.length === 0) delete tracks[property]
  else tracks[property] = nextTrack
  return { ...layer, animation: { tracks } }
}
