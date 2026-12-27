import { layerBounds } from './geometry'
import { cropBox } from './layer-looks'
import type { ImageLayer, LayerPatch, PictureCrop, Project, VideoLayer } from './types'

type Picture = ImageLayer | VideoLayer
type Canvas = Pick<Project, 'width' | 'height'>

/** Rounding must not count as an open edge. */
const TOLERANCE = 1

const isAnimated = ({ animation: { tracks } }: Picture) => [tracks.x, tracks.y, tracks.width, tracks.height, tracks.scale, tracks.rotation].some((track) => track?.length)

/** Whether nothing of the canvas shows around the picture. */
export function coversCanvas(layer: Picture, canvas: Canvas): boolean {
  if (layer.rotation % 180 !== 0 || (layer.crop?.radius ?? 0) > 0) return false
  const { x, y, width, height } = layerBounds(layer)
  return x <= TOLERANCE && y <= TOLERANCE && x + width >= canvas.width - TOLERANCE && y + height >= canvas.height - TOLERANCE
}

/** Whether a new crop can enlarge the picture so that the canvas stays covered. Movement set by keyframes is left alone. */
export const canKeepCovering = (layer: Picture, canvas: Canvas): boolean => !isAnimated(layer) && coversCanvas(layer, canvas)

/**
 * Crops a picture and enlarges what is left so that it fills the canvas.
 * `zoom` is how much larger than needed it is; by default as much as before.
 */
export function cropToCover(layer: Picture, crop: PictureCrop | null, canvas: Canvas, zoom?: number): LayerPatch {
  const cover = (box: { width: number; height: number }) => Math.min(box.width / canvas.width, box.height / canvas.height)
  const before = layerBounds(layer)
  const seen = cropBox(crop, layer.width, layer.height)
  const factor = Math.max(1, zoom ?? cover(before)) / cover({ width: seen.width * layer.scale, height: seen.height * layer.scale })
  const next = { ...layer, crop, width: layer.width * factor, height: layer.height * factor }
  const after = layerBounds(next)
  // It stays where it was, as far as the edges allow.
  const centre = (at: number, size: number, room: number) => Math.min(size / 2, Math.max(room - size / 2, at))
  return {
    crop,
    width: next.width,
    height: next.height,
    x: layer.x + centre(before.cx, after.width, canvas.width) - after.cx,
    y: layer.y + centre(before.cy, after.height, canvas.height) - after.cy,
  }
}

/** Straightens a picture and fills the canvas with the part of it that is seen now. */
export function fillCanvas(layer: Picture, canvas: Canvas): LayerPatch {
  const straight: Picture = { ...layer, scale: 1, rotation: 0 }
  return { scale: 1, rotation: 0, ...cropToCover(straight, layer.crop && { ...layer.crop, radius: 0 }, canvas, 1) }
}

/** A video that filled the canvas until it was cropped, so its background shows at the sides. */
export function croppedOpen(layer: Picture, canvas: Canvas): boolean {
  if (layer.type !== 'video' || !layer.crop || layer.crop.radius > 0 || layer.enter || layer.exit || isAnimated(layer)) return false
  return !coversCanvas(layer, canvas) && coversCanvas({ ...layer, crop: null }, canvas)
}
