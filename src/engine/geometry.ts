import { cropBox } from './layer-looks'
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

/** Visible crop, with the same pivot, scale and rotation as the canvas. */
export function layerBounds(layer: Layer) {
  const box = cropBox(layer.crop, layer.width, layer.height)
  const pivot = pivotOffset(layer)
  const angle = layer.rotation * Math.PI / 180
  const cos = Math.cos(angle) * layer.scale
  const sin = Math.sin(angle) * layer.scale
  const dx = box.x + box.width / 2 - pivot.x
  const dy = box.y + box.height / 2 - pivot.y
  const cx = layer.x + pivot.x + dx * cos - dy * sin
  const cy = layer.y + pivot.y + dx * sin + dy * cos
  const width = Math.abs(box.width * cos) + Math.abs(box.height * sin)
  const height = Math.abs(box.width * sin) + Math.abs(box.height * cos)
  return { x: cx - width / 2, y: cy - height / 2, width, height, cx, cy }
}

export function outsideCanvas(layer: Layer, canvas: { width: number; height: number }) {
  const { x, y, width, height } = layerBounds(layer)
  return x >= canvas.width || y >= canvas.height || x + width <= 0 || y + height <= 0
}
