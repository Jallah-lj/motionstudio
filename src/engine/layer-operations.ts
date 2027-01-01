import { retimeSpots, sanitizeRetouch } from './retouch'
import { retimeSteer } from './steer'
import { cleanEffects } from './pro-effects'
import { clamp } from '../utils/math'
import { dissolveSingletons } from './group-operations'
import { captionBoxHeight, sanitizeAdjust, sanitizeBlend, sanitizeCaptions, sanitizeCaptionStyle, sanitizeCrop, sanitizeGradient, sanitizeKey, sanitizeSpeed } from './layer-looks'
import { sanitizeTransition } from './layer-transitions'
import { createId } from '../utils/id'
import { sanitizeEnhance } from './sound-settings'
import { sanitizeMask, withoutMaskTracks } from './masks'
import { moveSpans, sanitizeBox, sanitizeSpans, sanitizeTextMotion } from './text-format'
import { LIMITS, SOLID_MATERIALS } from './types'
import type { KeyframeTracks, Layer, LayerFire, LayerPatch, LayerShadow, LayerSolid, LayerType } from './types'

/**
 * Pure, immutable operations on a scene's layer list. Every function returns a
 * new array (and new objects for changed layers) so React/Zustand can rely on
 * reference equality, and undo history can share unchanged layers.
 */

export function sortByZIndex(layers: readonly Layer[]): Layer[] {
  return [...layers].sort((a, b) => a.zIndex - b.zIndex)
}

/** Re-numbers zIndex to a dense 0..n-1 sequence, preserving relative order. */
export function normalizeZIndices(layers: readonly Layer[]): Layer[] {
  return sortByZIndex(layers).map((layer, index) => (layer.zIndex === index ? layer : { ...layer, zIndex: index }))
}

export function addLayer(layers: readonly Layer[], layer: Layer): Layer[] {
  const topZ = layers.reduce((max, current) => Math.max(max, current.zIndex), -1)
  return normalizeZIndices([...layers, { ...layer, zIndex: topZ + 1 }])
}

export function removeLayers(layers: readonly Layer[], ids: ReadonlySet<string> | readonly string[]): Layer[] {
  const toRemove = ids instanceof Set ? ids : new Set(ids)
  if (toRemove.size === 0) return [...layers]
  return dissolveSingletons(normalizeZIndices(layers.filter((layer) => !toRemove.has(layer.id))))
}


/** Deep-copies a layer with new layer and keyframe ids. */
export function cloneLayerWithNewIds(layer: Layer, offset = 0, groupId: string | null = null): Layer {
  const tracks: KeyframeTracks = Object.fromEntries(
    Object.entries(layer.animation.tracks).map(([property, track]) => [property, track?.map((key) => ({ ...key, id: createId() }))]),
  )
  // Position keyframes override x/y, so they are offset too.
  for (const property of ['x', 'y'] as const) {
    tracks[property] = tracks[property]?.map((key) => ({ ...key, value: key.value + offset }))
    if (!tracks[property]) delete tracks[property]
  }
  return { ...layer, id: createId(), groupId, x: layer.x + offset, y: layer.y + offset, animation: { tracks } }
}

function finite(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/**
 * Applies a patch with validation: clamps numeric ranges, ignores fields that
 * don't belong to the layer type, and rejects empty names. Returns the same
 * object when nothing actually changed.
 */
export function applyLayerPatch<T extends Layer>(layer: T, patch: LayerPatch): T {
  const next: Record<string, unknown> = { ...layer }
  const max = LIMITS.maxCoordinate

  if (patch.name !== undefined) {
    const trimmed = patch.name.trim().slice(0, LIMITS.nameLength)
    if (trimmed.length > 0) next.name = trimmed
  }
  if (patch.x !== undefined) next.x = clamp(finite(patch.x, layer.x), -max, max)
  if (patch.y !== undefined) next.y = clamp(finite(patch.y, layer.y), -max, max)
  if (patch.width !== undefined) next.width = clamp(finite(patch.width, layer.width), LIMITS.minLayerSize, max)
  if (patch.height !== undefined) next.height = clamp(finite(patch.height, layer.height), LIMITS.minLayerSize, max)
  if (patch.rotation !== undefined) next.rotation = normalizeRotation(finite(patch.rotation, layer.rotation))
  if (patch.opacity !== undefined) next.opacity = clamp(finite(patch.opacity, layer.opacity), 0, 1)
  if (patch.fill !== undefined && /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(patch.fill)) next.fill = patch.fill.toLowerCase()
  if (patch.pivot !== undefined) next.pivot = patch.pivot
  if (patch.groupId !== undefined) next.groupId = patch.groupId
  if (patch.visible !== undefined) next.visible = patch.visible
  if (patch.locked !== undefined) next.locked = patch.locked
  if (patch.scale !== undefined) next.scale = clamp(finite(patch.scale, layer.scale), LIMITS.minScale, LIMITS.maxScale)
  if (patch.reveal !== undefined) next.reveal = clamp(finite(patch.reveal, layer.reveal), 0, 1)
  if (patch.strokeColor !== undefined && /^#[0-9a-fA-F]{6}$/.test(patch.strokeColor)) next.strokeColor = patch.strokeColor.toLowerCase()
  if (patch.strokeWidth !== undefined) next.strokeWidth = clamp(finite(patch.strokeWidth, layer.strokeWidth), 0, LIMITS.maxStrokeWidth)
  if (patch.shadow !== undefined) next.shadow = patch.shadow && sanitizeShadow(patch.shadow)
  if (layer.type === 'image' || layer.type === 'video') {
    if (patch.adjust !== undefined) next.adjust = patch.adjust && sanitizeAdjust(patch.adjust)
    if (patch.crop !== undefined) next.crop = patch.crop && sanitizeCrop(patch.crop)
    if (patch.blend !== undefined) next.blend = patch.blend && sanitizeBlend(patch.blend)
    if ('steer' in patch) next.steer = patch.steer
    if ('retouch' in patch) next.retouch = sanitizeRetouch(patch.retouch)
    if (patch.key !== undefined) next.key = patch.key && sanitizeKey(patch.key)
  } else if (patch.gradient !== undefined) next.gradient = patch.gradient && sanitizeGradient(patch.gradient)
  if (patch.inFrame !== undefined || patch.outFrame !== undefined) {
    const start = Math.round(clamp(finite(patch.inFrame, layer.inFrame), 0, LIMITS.maxDurationFrames - 1))
    const end = patch.outFrame === undefined ? layer.outFrame : patch.outFrame
    next.inFrame = start
    // A layer always stays on screen for at least one frame.
    next.outFrame = end === null ? null : Math.round(clamp(end, start + 1, LIMITS.maxDurationFrames))
  }
  if (patch.enter !== undefined) next.enter = patch.enter && sanitizeTransition(patch.enter)
  if (patch.exit !== undefined) next.exit = patch.exit && sanitizeTransition(patch.exit)
  if ('mask' in patch) {
    next.mask = patch.mask && sanitizeMask(patch.mask)
    if (!patch.mask) next.animation = withoutMaskTracks(layer.animation)
  }
  if (patch.motionBlur !== undefined) next.motionBlur = Math.round(clamp(finite(patch.motionBlur, 0), 0, 100)) || undefined
  if (patch.followPath !== undefined) next.followPath = patch.followPath || undefined
  if (patch.tiltX !== undefined) next.tiltX = clamp(finite(patch.tiltX, 0), -36_000, 36_000) || undefined
  if (patch.tiltY !== undefined) next.tiltY = clamp(finite(patch.tiltY, 0), -36_000, 36_000) || undefined
  if ('tiltAround' in patch) next.tiltAround = patch.tiltAround
  if ('effects' in patch) next.effects = cleanEffects(patch.effects)
  if ('fire' in patch) next.fire = patch.fire && sanitizeFire(patch.fire)
  if ('solid' in patch) next.solid = patch.solid && sanitizeSolid(patch.solid)
  if (patch.zIndex !== undefined) next.zIndex = Math.max(0, Math.round(finite(patch.zIndex, layer.zIndex)))

  if (layer.type === 'text') {
    if (patch.text !== undefined) {
      const text = patch.text.slice(0, LIMITS.textLength)
      next.text = text
      // Coloured words keep their colour while text is typed around them.
      if (layer.spans && patch.spans === undefined) next.spans = moveSpans(layer.spans, layer.text, text)
    }
    if (patch.spans !== undefined) next.spans = sanitizeSpans(patch.spans, String(next.text).length)
    if (patch.letterSpacing !== undefined) next.letterSpacing = clamp(finite(patch.letterSpacing, 0), -20, 200) || undefined
    if (patch.lineHeight !== undefined) next.lineHeight = clamp(finite(patch.lineHeight, 1.2), 0.6, 4)
    // Given as undefined, these are taken away again.
    if ('textCase' in patch) next.textCase = patch.textCase
    if (patch.bend !== undefined) next.bend = Math.round(clamp(finite(patch.bend, 0), -100, 100)) || undefined
    if ('box' in patch) next.box = patch.box && sanitizeBox(patch.box)
    if ('motion' in patch) next.motion = patch.motion && sanitizeTextMotion(patch.motion)
    if (patch.fontSize !== undefined) {
      next.fontSize = clamp(finite(patch.fontSize, layer.fontSize), LIMITS.minFontSize, LIMITS.maxFontSize)
    }
    if (patch.fontFamily !== undefined && /^[\w\s,'"-]{1,120}$/.test(patch.fontFamily)) next.fontFamily = patch.fontFamily
    if (patch.fontStyle !== undefined) next.fontStyle = patch.fontStyle
    if (patch.align !== undefined) next.align = patch.align
    if (next.captions && next.fontSize !== layer.fontSize) {
      const height = captionBoxHeight(Number(next.fontSize))
      next.height = height
      next.y = layer.y + layer.height - height
    }
    if (patch.captionStyle !== undefined) next.captionStyle = patch.captionStyle && sanitizeCaptionStyle(patch.captionStyle)
    if (patch.captions !== undefined) next.captions = patch.captions && sanitizeCaptions(patch.captions)
  } else if (layer.type === 'video') {
    if (patch.volume !== undefined) next.volume = clamp(finite(patch.volume, layer.volume), 0, LIMITS.maxVolume)
    if (patch.muted !== undefined) next.muted = patch.muted
    if (patch.smooth !== undefined) next.smooth = patch.smooth
    if ('enhance' in patch) next.enhance = patch.enhance && sanitizeEnhance(patch.enhance)
    if (patch.speed !== undefined) {
      const speed = sanitizeSpeed(patch.speed)
      const change = layer.speed / speed
      // The first picture stays, and the clip gets longer or shorter so the same part of the video is shown.
      next.speed = speed
      next.startFrame = layer.inFrame - (layer.inFrame - layer.startFrame) * change
      if (layer.steer) next.steer = retimeSteer(layer.steer, change)
      if (layer.retouch) next.retouch = retimeSpots(layer.retouch, change)
      if (layer.ramp) next.ramp = { ...layer.ramp, frames: layer.ramp.frames * change }
      if (layer.outFrame !== null) next.outFrame = Math.round(clamp(layer.inFrame + (layer.outFrame - layer.inFrame) * change, layer.inFrame + 1, LIMITS.maxDurationFrames))
    }
  } else if (layer.type === 'rectangle') {
    if (patch.cornerRadius !== undefined) {
      next.cornerRadius = clamp(finite(patch.cornerRadius, layer.cornerRadius), 0, max)
    }
    if (layer.adjustment && patch.adjust !== undefined) next.adjust = patch.adjust && sanitizeAdjust(patch.adjust)
  }

  const keys = Object.keys(next) as (keyof T)[]
  const changed = keys.some((key) => next[key as string] !== layer[key])
  return changed ? (next as T) : layer
}

function sanitizeFire({ height, heat, color, only, down }: LayerFire): LayerFire {
  return {
    height: Math.round(clamp(finite(height, 200), 1, LIMITS.maxFireHeight)),
    heat: Math.round(clamp(finite(heat, 60), 1, 100)),
    color: /^#[0-9a-fA-F]{6}$/.test(color) ? color.toLowerCase() : '#ff7a1a',
    ...(only ? { only } : {}),
    ...(down ? { down } : {}),
  }
}

function sanitizeSolid({ depth, edge, material, light, floor }: LayerSolid): LayerSolid {
  return {
    depth: clamp(finite(depth, 40), 1, LIMITS.maxSolidDepth),
    edge: clamp(finite(edge, 6), 0, LIMITS.maxSolidDepth / 4),
    material: SOLID_MATERIALS.includes(material) ? material : 'matte',
    light: clamp(finite(light, 0), -180, 180),
    floor: Math.round(clamp(finite(floor, 0), 0, 100)),
  }
}

function sanitizeShadow(shadow: LayerShadow): LayerShadow {
  const offset = (value: number) => clamp(finite(value, 0), -LIMITS.maxShadowOffset, LIMITS.maxShadowOffset)
  return {
    color: /^#[0-9a-fA-F]{6}$/.test(shadow.color) ? shadow.color.toLowerCase() : '#000000',
    blur: clamp(finite(shadow.blur, 0), 0, LIMITS.maxShadowBlur),
    offsetX: offset(shadow.offsetX),
    offsetY: offset(shadow.offsetY),
  }
}

/** Keeps rotation in (-180, 180] so values stay readable after repeated spins. */
export function normalizeRotation(degrees: number): number {
  let value = degrees % 360
  if (value > 180) value -= 360
  if (value <= -180) value += 360
  return Object.is(value, -0) ? 0 : value
}

export function updateLayer(layers: readonly Layer[], id: string, patch: LayerPatch): Layer[] {
  let changed = false
  const result = layers.map((layer) => {
    if (layer.id !== id) return layer
    const next = applyLayerPatch(layer, patch)
    if (next !== layer) changed = true
    return next
  })
  if (!changed) return layers as Layer[]
  return patch.zIndex !== undefined ? normalizeZIndices(result) : result
}

export function updateLayers(layers: readonly Layer[], patches: ReadonlyMap<string, LayerPatch>): Layer[] {
  let changed = false
  const result = layers.map((layer) => {
    const patch = patches.get(layer.id)
    if (!patch) return layer
    const next = applyLayerPatch(layer, patch)
    if (next !== layer) changed = true
    return next
  })
  return changed ? result : (layers as Layer[])
}

export type LayerMove = 'forward' | 'backward' | 'front' | 'back'

/** Moves a layer within the stacking order. Returns the input when it's already at the limit. */
export function moveLayer(layers: readonly Layer[], id: string, move: LayerMove): Layer[] {
  const ordered = normalizeZIndices(layers)
  const index = ordered.findIndex((layer) => layer.id === id)
  if (index === -1) return layers as Layer[]
  const lastIndex = ordered.length - 1
  const target =
    move === 'forward' ? index + 1 : move === 'backward' ? index - 1 : move === 'front' ? lastIndex : 0
  return moveLayerToIndex(layers, id, target)
}

/** Places a layer at an absolute stacking index (0 = bottom), shifting the others. */
export function moveLayerToIndex(layers: readonly Layer[], id: string, targetIndex: number): Layer[] {
  const ordered = normalizeZIndices(layers)
  const index = ordered.findIndex((layer) => layer.id === id)
  if (index === -1) return layers as Layer[]
  const target = clamp(Math.round(targetIndex), 0, ordered.length - 1)
  if (target === index) return layers as Layer[]
  const [moving] = ordered.splice(index, 1)
  ordered.splice(target, 0, moving)
  return ordered.map((layer, z) => (layer.zIndex === z ? layer : { ...layer, zIndex: z }))
}

const TYPE_LABELS: Record<LayerType, string> = { rectangle: 'Rectangle', circle: 'Circle', shape: 'Shape', text: 'Text', image: 'Image', video: 'Video' }

export function layerTypeLabel(type: LayerType): string {
  return TYPE_LABELS[type]
}

/** Next free default name, e.g. "Rectangle 3". */
export function nextLayerName(layers: readonly Layer[], type: LayerType): string {
  const label = TYPE_LABELS[type]
  const pattern = new RegExp(`^${label} (\\d+)$`)
  const highest = layers.reduce((max, layer) => {
    const match = pattern.exec(layer.name)
    return match ? Math.max(max, Number(match[1])) : max
  }, 0)
  return `${label} ${highest + 1}`
}

