import type { Layer } from '../engine/types'

/**
 * Konva geometry for a layer, shared by the editor canvas and the offline
 * renderer used for export and the share viewer, so all three draw identically.
 * Convention: (x, y) is the top-left of the unrotated box and rotation pivots there.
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
  return {
    x: layer.x,
    y: layer.y,
    rotation: layer.rotation,
    opacity: layer.opacity,
    visible: layer.visible,
    fill: layer.type === 'image' ? undefined : layer.fill,
  }
}

/** Type-specific geometry attributes (everything except transform/appearance). */
export function geometryAttrs(layer: Layer, imageReady: boolean): Record<string, unknown> {
  switch (layer.type) {
    case 'rectangle':
      return { width: layer.width, height: layer.height, cornerRadius: layer.cornerRadius }
    case 'circle':
      // Negative offset moves the ellipse centre to (w/2, h/2) so the node origin is the top-left.
      return { radiusX: layer.width / 2, radiusY: layer.height / 2, offsetX: -layer.width / 2, offsetY: -layer.height / 2 }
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
