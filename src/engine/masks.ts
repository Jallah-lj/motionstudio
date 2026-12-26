import { clamp } from '../utils/math'
import { shapeVertices } from './shapes'
import { ANIMATABLE_PROPERTIES, LIMITS } from './types'
import type { AnimatableProperty, LayerAnimation, LayerMask, MaskProperty, MaskShape } from './types'

/** Rules for masks. Drawing them is up to render/layer-effects.ts. */

export type MaskField = 'x' | 'y' | 'width' | 'height' | 'rotation' | 'feather'

const FIELDS: Record<MaskProperty, MaskField> = { maskX: 'x', maskY: 'y', maskWidth: 'width', maskHeight: 'height', maskRotation: 'rotation', maskFeather: 'feather' }

export const MASK_PROPERTIES = Object.keys(FIELDS) as MaskProperty[]
export const isMaskProperty = (property: string): property is MaskProperty => property in FIELDS
export const maskFieldOf = (property: MaskProperty): MaskField => FIELDS[property]

export const MASK_LABELS: Record<Exclude<MaskShape, 'free'>, string> = {
  rectangle: 'Box', ellipse: 'Oval', heart: 'Heart', star: 'Star', diamond: 'Diamond', hexagon: 'Hexagon', cloud: 'Cloud',
}

export function clampMaskField(field: MaskField, value: number): number {
  if (!Number.isFinite(value)) return field === 'width' || field === 'height' ? 1 : 0
  if (field === 'feather') return clamp(value, 0, 100)
  if (field === 'rotation') return clamp(value, -36_000, 36_000)
  return clamp(value, field === 'x' || field === 'y' ? -LIMITS.maxMaskReach : LIMITS.minMaskSize, LIMITS.maxMaskReach)
}

/** A mask in the middle of a layer of this size. Regular shapes keep their proportions. */
export function createMask(shape: Exclude<MaskShape, 'free'>, size: { width: number; height: number }): LayerMask {
  const free = shape === 'rectangle' || shape === 'ellipse'
  const side = Math.min(size.width, size.height) * 0.8
  return {
    shape, x: 0.5, y: 0.5,
    width: free ? 0.7 : side / size.width,
    height: free ? 0.7 : side / size.height,
    rotation: 0, feather: 0, round: 0, invert: false,
  }
}

/** A mask around an outline drawn over a layer; points are shares of the layer's box. Null when it is too small to mean anything. */
export function maskFromOutline(outline: readonly [number, number][]): LayerMask | null {
  if (outline.length < 3) return null
  const xs = outline.map(([x]) => x)
  const ys = outline.map(([, y]) => y)
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const width = right - left
  const height = bottom - top
  if (width < LIMITS.minMaskSize || height < LIMITS.minMaskSize) return null
  return sanitizeMask({
    shape: 'free', x: (left + right) / 2, y: (top + bottom) / 2, width, height, rotation: 0, feather: 0, round: 0, invert: false,
    points: outline.map(([x, y]) => [(x - left) / width, (y - top) / height]),
  })
}

export function sanitizeMask(mask: LayerMask): LayerMask {
  const points = mask.points?.slice(0, LIMITS.maskPoints).map(([x, y]): [number, number] => [clamp(Number.isFinite(x) ? x : 0, -1, 2), clamp(Number.isFinite(y) ? y : 0, -1, 2)])
  const drawn = mask.shape === 'free' && points !== undefined && points.length >= 3
  const fields = Object.fromEntries(Object.values(FIELDS).map((field) => [field, clampMaskField(field, mask[field])])) as Record<MaskField, number>
  return { shape: mask.shape === 'free' && !drawn ? 'ellipse' : mask.shape, ...fields, round: clamp(mask.round || 0, 0, 100), invert: mask.invert, ...(drawn ? { points } : {}) }
}

export function withoutMaskTracks(animation: LayerAnimation): LayerAnimation {
  if (!MASK_PROPERTIES.some((property) => animation.tracks[property])) return animation
  return { tracks: Object.fromEntries(ANIMATABLE_PROPERTIES.filter((property: AnimatableProperty) => !isMaskProperty(property) && animation.tracks[property]).map((property) => [property, animation.tracks[property]])) }
}

/** The outline around the middle of a mask of this size, as SVG path data. */
export function maskPath(mask: LayerMask, width: number, height: number): string {
  const [w, h] = [width / 2, height / 2]
  const at = (x: number, y: number) => `${Math.round(x * 1000) / 1000} ${Math.round(y * 1000) / 1000}`
  if (mask.shape === 'ellipse') return `M${at(-w, 0)}A${at(w, h)} 0 1 1 ${at(w, 0)}A${at(w, h)} 0 1 1 ${at(-w, 0)}Z`
  if (mask.shape === 'rectangle') {
    const r = (Math.min(w, h) * mask.round) / 100
    if (r <= 0) return `M${at(-w, -h)}L${at(w, -h)}L${at(w, h)}L${at(-w, h)}Z`
    const turn = (x: number, y: number) => `A${at(r, r)} 0 0 1 ${at(x, y)}`
    return `M${at(r - w, -h)}L${at(w - r, -h)}${turn(w, r - h)}L${at(w, h - r)}${turn(w - r, h)}L${at(r - w, h)}${turn(-w, h - r)}L${at(-w, r - h)}${turn(r - w, -h)}Z`
  }
  if (mask.shape === 'free') return smoothOutline((mask.points ?? []).map(([x, y]) => [x * width - w, y * height - h]), at)
  const vertices = shapeVertices(mask.shape, width, height)
  const line = vertices.map((from, index) => {
    const to = vertices[(index + 1) % vertices.length]
    return `C${at(from.v[0] + from.o[0] - w, from.v[1] + from.o[1] - h)} ${at(to.v[0] + to.i[0] - w, to.v[1] + to.i[1] - h)} ${at(to.v[0] - w, to.v[1] - h)}`
  })
  return `M${at(vertices[0].v[0] - w, vertices[0].v[1] - h)}${line.join('')}Z`
}

/** A closed curve through every point. */
function smoothOutline(points: readonly [number, number][], at: (x: number, y: number) => string): string {
  const count = points.length
  if (count < 3) return ''
  const pick = (index: number) => points[(index + count) % count]
  const line = points.map((from, index) => {
    const [before, to, after] = [pick(index - 1), pick(index + 1), pick(index + 2)]
    return `C${at(from[0] + (to[0] - before[0]) / 6, from[1] + (to[1] - before[1]) / 6)} ${at(to[0] - (after[0] - from[0]) / 6, to[1] - (after[1] - from[1]) / 6)} ${at(to[0], to[1])}`
  })
  return `M${at(points[0][0], points[0][1])}${line.join('')}Z`
}
