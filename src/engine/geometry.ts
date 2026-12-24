import { resolveLayerAtFrame } from './animation'
import type { Layer, Pivot } from './types'

/** Rotation point relative to the top-left of the unrotated box. */
export function pivotOffset(layer: Pick<Layer, 'pivot' | 'width' | 'height'>): { x: number; y: number } {
  return layer.pivot === 'center' ? { x: layer.width / 2, y: layer.height / 2 } : { x: 0, y: 0 }
}

/**
 * Changes the pivot without moving the object at `frame`: the box centre stays
 * where it is on screen. Position keyframes shift by the same amount, so the
 * motion path keeps its shape.
 */
export function withPivot<T extends Layer>(layer: T, pivot: Pivot, frame: number): T {
  if (layer.pivot === pivot) return layer
  const shown = resolveLayerAtFrame(layer, frame)
  const radians = (shown.rotation * Math.PI) / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  const halfWidth = shown.width / 2
  const halfHeight = shown.height / 2
  // Where the centre lands when rotating and scaling about the top-left corner.
  const direction = pivot === 'center' ? 1 : -1
  const dx = (shown.scale * (halfWidth * cos - halfHeight * sin) - halfWidth) * direction
  const dy = (shown.scale * (halfWidth * sin + halfHeight * cos) - halfHeight) * direction
  const tracks = { ...layer.animation.tracks }
  if (tracks.x) tracks.x = tracks.x.map((key) => ({ ...key, value: key.value + dx }))
  if (tracks.y) tracks.y = tracks.y.map((key) => ({ ...key, value: key.value + dy }))
  return { ...layer, pivot, x: layer.x + dx, y: layer.y + dy, animation: { tracks } }
}
