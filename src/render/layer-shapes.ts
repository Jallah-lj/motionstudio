import { pivotOffset } from '../engine/geometry'
import type { Layer } from '../engine/types'

/**
 * Konva geometry for a layer, shared by the editor canvas and the offline
 * renderer used for export and the share viewer, so all three draw identically.
 * Layers store the top-left of the unrotated box; nodes sit on the layer's pivot
 * (via Konva's offset), so rotation turns around it.
 */
export type ShapeKind = 'Rect' | 'Ellipse' | 'Text' | 'Image'

export const TEXT_LINE_HEIGHT = 1.2
export const IMAGE_PLACEHOLDER = { fill: '#d5d8de', stroke: '#9aa0ab', strokeWidth: 1, dash: [6, 4] } as const

export function shapeKind(layer: Layer, imageReady: boolean): ShapeKind {
  switch (layer.type) {
    case 'rectangle':
      return 'Rect'
    case 'circle':
      return 'Ellipse'
    case 'text':
      return 'Text'
    case 'image':
      return imageReady ? 'Image' : 'Rect'
  }
}

/** Common transform and appearance attributes. */
export function baseAttrs(layer: Layer) {
  const pivot = pivotOffset(layer)
  return {
    x: layer.x + pivot.x,
    y: layer.y + pivot.y,
    offsetX: pivot.x,
    offsetY: pivot.y,
    rotation: layer.rotation,
    opacity: layer.opacity,
    visible: layer.visible,
    fill: layer.type === 'image' ? undefined : layer.fill,
  }
}

/** The layer's rotated bounding box as a Konva rect (selection and hover outlines). */
export function boxAttrs(layer: Layer) {
  const pivot = pivotOffset(layer)
  return {
    x: layer.x + pivot.x,
    y: layer.y + pivot.y,
    offsetX: pivot.x,
    offsetY: pivot.y,
    width: layer.width,
    height: layer.height,
    rotation: layer.rotation,
  }
}

/** Type-specific geometry attributes (everything except transform/appearance). */
export function geometryAttrs(layer: Layer, imageReady: boolean): Record<string, unknown> {
  switch (layer.type) {
    case 'rectangle':
      return { width: layer.width, height: layer.height, cornerRadius: layer.cornerRadius }
    case 'circle': {
      // Konva draws ellipses around their centre, so the offset is relative to that.
      const pivot = pivotOffset(layer)
      const radiusX = layer.width / 2
      const radiusY = layer.height / 2
      return { radiusX, radiusY, offsetX: pivot.x - radiusX, offsetY: pivot.y - radiusY }
    }
    case 'text':
      return {
        width: layer.width,
        text: layer.text,
        fontSize: layer.fontSize,
        fontFamily: layer.fontFamily,
        fontStyle: layer.fontStyle,
        align: layer.align,
        wrap: 'word',
        lineHeight: TEXT_LINE_HEIGHT,
      }
    case 'image':
      return imageReady
        ? { width: layer.width, height: layer.height }
        : { width: layer.width, height: layer.height, ...IMAGE_PLACEHOLDER }
  }
}
