import type { BezierCurve } from '../utils/bezier'
import { colorToNumber } from '../utils/color'
import { clamp } from '../utils/math'
import { keyframeValueOf, removeKeyframe, resolveLayerAtFrame, upsertKeyframe, withKeyframeValue } from './animation'
import { applyLayerPatch } from './layer-operations'
import { clampMaskField, isMaskProperty, MASK_PROPERTIES, maskFieldOf } from './masks'
import { ANIMATABLE_PROPERTIES, DEFAULT_BEZIER, LIMITS } from './types'
import type { AnimatableProperty, EasingName, Keyframe, KeyframeRef, Layer, LayerMask, LayerPatch } from './types'

/**
 * Editing operations for keyframed layers. All functions are pure and return
 * the same layer object when nothing changes.
 *
 * Editing model (as in most motion tools): a property without a track is a
 * static value; once a property has a track, editing it at the playhead writes
 * a keyframe at that frame instead of the static value ("auto-key").
 */

export function isAnimatableProperty(key: string): key is AnimatableProperty {
  return (ANIMATABLE_PROPERTIES as readonly string[]).includes(key)
}

export function isPropertyAnimated(layer: Layer, property: AnimatableProperty): boolean {
  return (layer.animation.tracks[property]?.length ?? 0) > 0
}

export function keyframeAtFrame(layer: Layer, property: AnimatableProperty, frame: number): Keyframe | undefined {
  return layer.animation.tracks[property]?.find((key) => key.frame === frame)
}

/** Range-checks a value destined for a keyframe. Rotation is not wrapped, so 0→360 spins fully. */
export function sanitizeAnimatedValue(property: AnimatableProperty, value: number): number {
  if (!Number.isFinite(value)) return 0
  if (isMaskProperty(property)) return clampMaskField(maskFieldOf(property), value)
  switch (property) {
    case 'x':
    case 'y':
      return clamp(value, -LIMITS.maxCoordinate, LIMITS.maxCoordinate)
    case 'width':
    case 'height':
      return clamp(value, LIMITS.minLayerSize, LIMITS.maxCoordinate)
    case 'rotation':
    case 'tiltX':
    case 'tiltY':
      return clamp(value, -36_000, 36_000)
    case 'scale':
      return clamp(value, LIMITS.minScale, LIMITS.maxScale)
    case 'opacity':
    case 'reveal':
      return clamp(value, 0, 1)
    case 'fill':
      return clamp(Math.round(value), 0, 0xffffffff)
  }
}

/**
 * Applies a user edit made while the playhead is at `frame`: animated
 * properties get a keyframe at `frame`, everything else is a static change.
 */
export function applyAnimatedPatch<T extends Layer>(layer: T, patch: LayerPatch, frame: number): T {
  const staticPatch: LayerPatch = {}
  let next: T = layer
  for (const [key, value] of Object.entries(patch) as [keyof LayerPatch, unknown][]) {
    if (isAnimatableProperty(key) && isPropertyAnimated(layer, key)) {
      const numeric = key === 'fill' ? colorToNumber(String(value)) : value
      if (typeof numeric !== 'number') continue
      const existing = keyframeAtFrame(next, key, frame)
      const sanitized = sanitizeAnimatedValue(key, numeric)
      if (existing?.value === sanitized) continue
      next = upsertKeyframe(next, key, frame, sanitized, existing?.easing ?? 'linear')
    } else if (key === 'mask' && value && layer.mask) {
      const edited = editMask(next, value as LayerMask, frame)
      next = edited.layer
      staticPatch.mask = edited.rest
    } else {
      ;(staticPatch as Record<string, unknown>)[key] = value
    }
  }
  return Object.keys(staticPatch).length > 0 ? applyLayerPatch(next, staticPatch) : next
}

/** Writes keyframes for the animated parts of a mask that were changed; the rest is returned to be set as usual. */
function editMask<T extends Layer>(layer: T, mask: LayerMask, frame: number): { layer: T; rest: LayerMask } {
  const shown = resolveLayerAtFrame(layer, frame).mask
  let next = layer
  const rest = { ...mask }
  for (const property of MASK_PROPERTIES) {
    if (!isPropertyAnimated(layer, property)) continue
    const field = maskFieldOf(property)
    if (mask[field] !== shown?.[field]) next = upsertKeyframe(next, property, frame, clampMaskField(field, mask[field]), keyframeAtFrame(layer, property, frame)?.easing ?? 'easeInOut')
    rest[field] = layer.mask![field]
  }
  return { layer: next, rest }
}

/** Sets keyframes for several properties at once, or removes them when they are all there already. */
export function toggleKeyframes<T extends Layer>(layer: T, properties: readonly AnimatableProperty[], frame: number): T {
  const all = properties.every((property) => keyframeAtFrame(layer, property, frame))
  return properties.reduce((next, property) => (all || !keyframeAtFrame(next, property, frame) ? toggleKeyframe(next, property, frame) : next), layer)
}

/** Sets values of single keyframes, as in the graph editor. */
export function setKeyframeValues<T extends Layer>(layer: T, values: ReadonlyMap<string, number>): T {
  let changed = false
  const tracks = { ...layer.animation.tracks }
  for (const property of ANIMATABLE_PROPERTIES) {
    if (!tracks[property]?.some((key) => values.has(key.id))) continue
    tracks[property] = tracks[property].map((key) => {
      const value = values.get(key.id)
      if (value === undefined) return key
      const next = sanitizeAnimatedValue(property, value)
      if (next === key.value) return key
      changed = true
      return { ...key, value: next }
    })
  }
  return changed ? { ...layer, animation: { tracks } } : layer
}

/**
 * Adds a keyframe holding the property's current (resolved) value at `frame`,
 * or removes the keyframe that is already there.
 */
export function toggleKeyframe<T extends Layer>(layer: T, property: AnimatableProperty, frame: number): T {
  const existing = keyframeAtFrame(layer, property, frame)
  if (existing) return removeKeyframesFromLayer(layer, [{ property, keyframeId: existing.id }], frame)
  const value = keyframeValueOf(resolveLayerAtFrame(layer, frame), property)
  return upsertKeyframe(layer, property, frame, value)
}

/**
 * Removes keyframes. When a track becomes empty the property keeps the value
 * it showed at `frame`, so objects don't jump when animation is removed.
 */
export function removeKeyframesFromLayer<T extends Layer>(
  layer: T,
  refs: readonly Pick<KeyframeRef, 'property' | 'keyframeId'>[],
  frame: number,
): T {
  if (refs.length === 0) return layer
  const resolvedBefore = resolveLayerAtFrame(layer, frame)
  let next = layer
  for (const ref of refs) next = removeKeyframe(next, ref.property, ref.keyframeId)
  if (next === layer) return layer
  for (const property of ANIMATABLE_PROPERTIES) {
    if (isPropertyAnimated(layer, property) && !isPropertyAnimated(next, property)) {
      next = withKeyframeValue(next, property, keyframeValueOf(resolvedBefore, property))
    }
  }
  return next
}

/**
 * Shifts keyframes by `delta` frames (clamped to [0, maxFrame]). A moved
 * keyframe replaces any unmoved keyframe it lands on in the same track.
 */
export function moveKeyframesInLayer<T extends Layer>(
  layer: T,
  refs: readonly Pick<KeyframeRef, 'property' | 'keyframeId'>[],
  delta: number,
  maxFrame: number,
): T {
  if (refs.length === 0 || delta === 0) return layer
  const tracks = { ...layer.animation.tracks }
  let changed = false
  for (const property of ANIMATABLE_PROPERTIES) {
    const track = tracks[property]
    if (!track) continue
    const movingIds = new Set(refs.filter((ref) => ref.property === property).map((ref) => ref.keyframeId))
    if (movingIds.size === 0) continue
    const moved = track
      .filter((key) => movingIds.has(key.id))
      .map((key) => ({ ...key, frame: Math.round(clamp(key.frame + delta, 0, maxFrame)) }))
    const occupied = new Set(moved.map((key) => key.frame))
    const kept = track.filter((key) => !movingIds.has(key.id) && !occupied.has(key.frame))
    // If several moved keys collapse onto one frame (clamping), keep the last.
    const dedupedMoved = [...new Map(moved.map((key) => [key.frame, key])).values()]
    tracks[property] = [...kept, ...dedupedMoved].sort((a, b) => a.frame - b.frame)
    changed = true
  }
  return changed ? { ...layer, animation: { tracks } } : layer
}

function sameCurve(a: BezierCurve | undefined, b: BezierCurve): boolean {
  return a !== undefined && a.every((value, index) => value === b[index])
}

export function setKeyframesEasingInLayer<T extends Layer>(
  layer: T,
  refs: readonly Pick<KeyframeRef, 'property' | 'keyframeId'>[],
  easing: EasingName,
  bezier?: BezierCurve,
): T {
  let changed = false
  const tracks = { ...layer.animation.tracks }
  for (const property of ANIMATABLE_PROPERTIES) {
    const ids = new Set(refs.filter((ref) => ref.property === property).map((ref) => ref.keyframeId))
    const track = tracks[property]
    if (!track || ids.size === 0) continue
    tracks[property] = track.map((key) => {
      if (!ids.has(key.id)) return key
      if (key.easing === easing && (easing !== 'custom' || !bezier || sameCurve(key.bezier, bezier))) return key
      changed = true
      const { bezier: previous, ...rest } = key
      return easing === 'custom' ? { ...rest, easing, bezier: bezier ?? previous ?? DEFAULT_BEZIER } : { ...rest, easing }
    })
  }
  return changed ? { ...layer, animation: { tracks } } : layer
}

/** Every keyframe of a layer as refs, for selection and display. */
export function listKeyframes(layer: Layer): (KeyframeRef & { frame: number; easing: EasingName; bezier?: BezierCurve })[] {
  return ANIMATABLE_PROPERTIES.flatMap((property) =>
    (layer.animation.tracks[property] ?? []).map((key) => ({
      layerId: layer.id,
      property,
      keyframeId: key.id,
      frame: key.frame,
      easing: key.easing,
      bezier: key.bezier,
    })),
  )
}
