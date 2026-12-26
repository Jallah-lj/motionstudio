import { pivotOffset } from '../engine/geometry'
import { shapePath } from '../engine/shapes'
import type { Layer, TextLayer } from '../engine/types'
import { withOpacity } from '../utils/color'
import { DEFAULT_LINE_HEIGHT, inCase, needsRichText } from '../engine/text-format'
import { captionScene } from './caption-paint'
import { pictureAttrs } from './picture-paint'
import { layoutOf, richTextScene } from './rich-text'

/**
 * Konva geometry for a layer, shared by the editor canvas and the offline
 * renderer used for export and the share viewer, so all three draw identically.
 * Layers store the top-left of the unrotated box; nodes sit on the layer's pivot
 * (via Konva's offset), so rotation turns around it.
 */
export type ShapeKind = 'Rect' | 'Ellipse' | 'Path' | 'Text' | 'Image'

export const IMAGE_PLACEHOLDER = { fill: '#d5d8de', stroke: '#9aa0ab', strokeWidth: 1, dash: [6, 4] } as const

export function shapeKind(layer: Layer, imageReady: boolean): ShapeKind {
  switch (layer.type) {
    case 'rectangle':
      return 'Rect'
    case 'circle':
      return 'Ellipse'
    case 'shape':
      return 'Path'
    case 'text':
      return 'Text'
    case 'image':
    case 'video':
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
    fill: layer.type === 'image' || layer.type === 'video' ? undefined : layer.fill,
    ...effectAttrs(layer),
    globalCompositeOperation: layer.blend && layer.blend.mode !== 'normal' ? layer.blend.mode : ('source-over' as const),
    ...(layer.type === 'image' || layer.type === 'video' ? {} : gradientAttrs(layer)),
  }
}

/** Every key is always present so removing a gradient clears it. */
function gradientAttrs(layer: Layer) {
  const { gradient, width, height } = layer
  // Konva draws ellipses around their centre, everything else from the corner.
  const cx = layer.type === 'circle' ? 0 : width / 2
  const cy = layer.type === 'circle' ? 0 : height / 2
  const stops = gradient ? [0, withOpacity(layer.fill, gradient.startOpacity), 1, withOpacity(gradient.color, gradient.endOpacity)] : undefined
  const turn = ((gradient?.angle ?? 0) * Math.PI) / 180
  // Long enough for the end colours to reach the corners in every direction.
  const reach = (Math.abs(Math.cos(turn)) * width + Math.abs(Math.sin(turn)) * height) / 2
  const dx = Math.cos(turn) * reach
  const dy = Math.sin(turn) * reach
  return {
    fillPriority: gradient ? `${gradient.type}-gradient` : 'color',
    fillLinearGradientStartPoint: { x: cx - dx, y: cy - dy },
    fillLinearGradientEndPoint: { x: cx + dx, y: cy + dy },
    fillLinearGradientColorStops: gradient?.type === 'linear' ? stops : undefined,
    fillRadialGradientStartPoint: { x: cx, y: cy },
    fillRadialGradientEndPoint: { x: cx, y: cy },
    fillRadialGradientStartRadius: 0,
    fillRadialGradientEndRadius: Math.max(width, height) / 2,
    fillRadialGradientColorStops: gradient?.type === 'radial' ? stops : undefined,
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
    case 'shape':
      return { data: shapePath(layer.shape, layer.width, layer.height) }
    case 'text': {
      const rich = needsRichText(layer)
      return {
        width: layer.width,
        text: inCase(revealedText(layer), layer.textCase),
        fontSize: layer.fontSize,
        fontFamily: layer.fontFamily,
        fontStyle: layer.fontStyle,
        align: layer.align,
        wrap: 'word',
        // Captions stand on the bottom of a fixed box; other text sets the height itself.
        height: layer.captions ? layer.height : rich ? layoutOf(layer).height : undefined,
        verticalAlign: layer.captions ? 'bottom' : 'top',
        lineHeight: layer.captions ? DEFAULT_LINE_HEIGHT : (layer.lineHeight ?? DEFAULT_LINE_HEIGHT),
        letterSpacing: layer.captions ? 0 : ((layer.letterSpacing ?? 0) / 100) * layer.fontSize,
        // Undefined keeps Konva's own drawing.
        sceneFunc: layer.captions && layer.captionStyle ? captionScene(layer, layer.captionStyle) : rich ? richTextScene(layer) : undefined,
      }
    }
    case 'image':
    case 'video':
      return imageReady
        ? { width: layer.width, height: layer.height, ...pictureAttrs(layer) }
        : { width: layer.width, height: layer.height, ...IMAGE_PLACEHOLDER }
  }
}
