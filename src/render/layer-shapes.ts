import { pivotOffset } from '../engine/geometry'
import type { Layer, TextLayer } from '../engine/types'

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
    scaleX: layer.scale,
    scaleY: layer.scale,
    opacity: layer.opacity,
    visible: layer.visible,
    fill: layer.type === 'image' ? undefined : layer.fill,
    ...effectAttrs(layer),
  }
}

/** Outline and shadow. Every key is always present so turning an effect off clears the old value. */
function effectAttrs(layer: Layer) {
  const hasStroke = layer.strokeWidth > 0
  return {
    stroke: hasStroke ? layer.strokeColor : undefined,
    // The outline sits half inside the shape; text is filled last, so double it there to keep the visible width.
    strokeWidth: layer.type === 'text' ? layer.strokeWidth * 2 : layer.strokeWidth,
    strokeEnabled: hasStroke,
    fillAfterStrokeEnabled: layer.type === 'text',
    lineJoin: 'round' as const,
    // Fill and outline must be composed first, or fading shows the overlap and the shadow falls on the outline.
    perfectDrawEnabled: hasStroke,
    shadowEnabled: layer.shadow !== null,
    shadowColor: layer.shadow?.color,
    shadowBlur: layer.shadow?.blur ?? 0,
    shadowOffsetX: layer.shadow?.offsetX ?? 0,
    shadowOffsetY: layer.shadow?.offsetY ?? 0,
  }
}

/** The part of a text layer typed out so far. Counts whole characters, so emoji are never cut in half. */
export function revealedText(layer: Pick<TextLayer, 'text' | 'reveal'>): string {
  if (layer.reveal >= 1) return layer.text
  const characters = [...layer.text]
  return characters.slice(0, Math.floor(characters.length * layer.reveal + 1e-6)).join('')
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
    scaleX: layer.scale,
    scaleY: layer.scale,
    strokeScaleEnabled: false,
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
        text: revealedText(layer),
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
