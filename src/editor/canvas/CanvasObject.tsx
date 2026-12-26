import { memo, useCallback, useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'
import type Konva from 'konva'
import { Ellipse, Image as KonvaImage, Path, Rect, Text } from 'react-konva'
import type { ImageLayer, Layer, VideoLayer } from '../../engine/types'
import { needsRichText } from '../../engine/text-format'
import { useImageElement } from '../../hooks/useImageElement'
import { useLiveVideo } from '../../hooks/useLiveVideo'
import { setEffects } from '../../render/layer-effects'
import type { LayerEffects } from '../../render/layer-effects'
import { baseAttrs, geometryAttrs } from '../../render/layer-shapes'

export interface CanvasObjectProps {
  /** Data URL of the image asset, for image layers. */
  imageSrc?: string
  onDragMove?: (id: string, node: Konva.Node, event: Konva.KonvaEventObject<DragEvent>) => void
  /** Layer already resolved for the current frame. */
  layer: Layer
  /** Whether the object reacts to pointer input (select tool, not locked, not previewing). */
  interactive: boolean
  registerNode: (id: string, node: Konva.Node | null) => void
  onPointerDown: (id: string, event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void
  onDragEnd: (id: string) => void
  onHover: (id: string | null) => void
  onDoubleClick: (layer: Layer) => void
  /** Reports the rendered height of a text layer when it differs from the stored one. */
  onTextMeasured: (id: string, height: number) => void
  /** Mask, motion blur or adjustment, worked out for the current frame. */
  effects?: LayerEffects | null
}

/**
 * Renders one layer as a Konva node positioned on the layer's pivot, so the
 * Transformer can treat every type identically.
 */
function CanvasObjectComponent({
  layer,
  interactive,
  registerNode,
  onPointerDown,
  onDragEnd,
  onHover,
  onDoubleClick,
  onTextMeasured,
  imageSrc,
  onDragMove,
  effects = null,
}: CanvasObjectProps) {
  const nodeRef = useRef<Konva.Node | null>(null)
  const effectsRef = useRef(effects)
  useLayoutEffect(() => {
    if (!effects && !effectsRef.current) return
    effectsRef.current = effects
    if (nodeRef.current) setEffects(nodeRef.current as Konva.Shape, effects)
    nodeRef.current?.getLayer()?.batchDraw()
  }, [effects])
  const ref = useCallback(
    (node: Konva.Node | null) => {
      nodeRef.current = node
      // A photo gets another node once it is decoded.
      if (node && effectsRef.current) setEffects(node as Konva.Shape, effectsRef.current)
      registerNode(layer.id, node)
    },
    [registerNode, layer.id],
  )

  // Text boxes grow/shrink vertically to fit their content (Konva computes the wrapped height).
  const typing = layer.reveal < 1
  const textKey = layer.type === 'text' ? JSON.stringify([layer.text, layer.fontSize, layer.fontFamily, layer.fontStyle, layer.width, layer.letterSpacing, layer.lineHeight, layer.textCase, layer.bend, layer.spans, layer.align, needsRichText(layer)]) : ''
  useLayoutEffect(() => {
    // Half-typed text is shorter than the box it will fill; captions keep room for two lines.
    if (layer.type !== 'text' || layer.captions || !nodeRef.current || typing) return
    const measured = Math.max(1, Math.ceil(nodeRef.current.height()))
    if (Math.abs(measured - layer.height) >= 1) onTextMeasured(layer.id, measured)
  }, [textKey, layer, typing, onTextMeasured])

  const common = {
    ref,
    id: layer.id,
    name: 'layer-object',
    ...baseAttrs(layer),
    listening: interactive,
    draggable: interactive,
    onMouseDown: (event: Konva.KonvaEventObject<MouseEvent>) => onPointerDown(layer.id, event),
    onTouchStart: (event: Konva.KonvaEventObject<TouchEvent>) => onPointerDown(layer.id, event),
    onDragEnd: () => onDragEnd(layer.id),
    onDragMove: (event: Konva.KonvaEventObject<DragEvent>) => onDragMove?.(layer.id, event.target, event),
    onMouseEnter: () => onHover(layer.id),
    onMouseLeave: () => onHover(null),
    onDblClick: () => onDoubleClick(layer),
    onDblTap: () => onDoubleClick(layer),
  }

  switch (layer.type) {
    case 'rectangle':
      return <Rect {...common} {...geometryAttrs(layer, false)} />
    case 'circle':
      return <Ellipse {...common} {...(geometryAttrs(layer, false) as { radiusX: number; radiusY: number })} />
    case 'shape':
      return <Path {...common} {...(geometryAttrs(layer, false) as { data: string })} />
    case 'text':
      return <Text {...common} {...geometryAttrs(layer, false)} />
    case 'image':
      return <ImageObject common={common} layer={layer} src={imageSrc} />
    case 'video':
      return <VideoObject common={common} layer={layer} nodeRef={nodeRef} />
  }
}

type CommonProps = Record<string, unknown> & { ref: (node: Konva.Node | null) => void }

/** Image layers show a neutral placeholder until the bitmap is decoded (or if it is missing). */
function ImageObject({ common, layer, src }: { common: CommonProps; layer: ImageLayer; src?: string }) {
  const image = useImageElement(src)
  if (!image) return <Rect {...common} {...geometryAttrs(layer, false)} />
  return <KonvaImage {...common} {...geometryAttrs(layer, true)} image={image} />
}

function VideoObject({ common, layer, nodeRef }: { common: CommonProps; layer: VideoLayer; nodeRef: RefObject<Konva.Node | null> }) {
  useLiveVideo(layer, nodeRef)
  return <KonvaImage {...common} {...geometryAttrs(layer, true)} image={undefined} />
}

export const CanvasObject = memo(CanvasObjectComponent)
