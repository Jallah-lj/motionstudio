import { memo, useCallback, useLayoutEffect, useRef } from 'react'
import type Konva from 'konva'
import { Ellipse, Image as KonvaImage, Rect, Text } from 'react-konva'
import type { ImageLayer, Layer } from '../../engine/types'
import { useImageElement } from '../../hooks/useImageElement'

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
}

/**
 * Renders one layer as a Konva node. All shapes share the same geometry
 * convention: (x, y) is the top-left of the unrotated box and rotation pivots
 * there, so the Transformer can treat every type identically.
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
}: CanvasObjectProps) {
  const nodeRef = useRef<Konva.Node | null>(null)
  const ref = useCallback(
    (node: Konva.Node | null) => {
      nodeRef.current = node
      registerNode(layer.id, node)
    },
    [registerNode, layer.id],
  )

  // Text boxes grow/shrink vertically to fit their content (Konva computes the wrapped height).
  const textKey = layer.type === 'text' ? `${layer.text}|${layer.fontSize}|${layer.fontFamily}|${layer.fontStyle}|${layer.width}` : ''
  useLayoutEffect(() => {
    if (layer.type !== 'text' || !nodeRef.current) return
    const measured = Math.max(1, Math.ceil(nodeRef.current.height()))
    if (Math.abs(measured - layer.height) >= 1) onTextMeasured(layer.id, measured)
  }, [textKey, layer.type, layer.id, layer.height, onTextMeasured])

  const common = {
    ref,
    id: layer.id,
    name: 'layer-object',
    x: layer.x,
    y: layer.y,
    rotation: layer.rotation,
    opacity: layer.opacity,
    visible: layer.visible,
    fill: layer.fill,
    listening: interactive,
    draggable: interactive,
    perfectDrawEnabled: false,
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
      return <Rect {...common} width={layer.width} height={layer.height} cornerRadius={layer.cornerRadius} />
    case 'circle':
      return (
        <Ellipse
          {...common}
          radiusX={layer.width / 2}
          radiusY={layer.height / 2}
          // Negative offset moves the ellipse centre to (w/2, h/2) so the node origin is the top-left.
          offsetX={-layer.width / 2}
          offsetY={-layer.height / 2}
        />
      )
    case 'text':
      return (
        <Text
          {...common}
          width={layer.width}
          text={layer.text}
          fontSize={layer.fontSize}
          fontFamily={layer.fontFamily}
          fontStyle={layer.fontStyle}
          align={layer.align}
          wrap="word"
          lineHeight={1.2}
        />
      )
    case 'image':
      return <ImageObject common={common} layer={layer} src={imageSrc} />
  }
}

type CommonProps = Record<string, unknown> & { ref: (node: Konva.Node | null) => void }

/** Image layers show a neutral placeholder until the bitmap is decoded (or if it is missing). */
function ImageObject({ common, layer, src }: { common: CommonProps; layer: ImageLayer; src?: string }) {
  const image = useImageElement(src)
  if (!image) {
    return <Rect {...common} width={layer.width} height={layer.height} fill="#d5d8de" stroke="#9aa0ab" strokeWidth={1} dash={[6, 4]} />
  }
  return <KonvaImage {...common} image={image} width={layer.width} height={layer.height} fill={undefined} />
}

export const CanvasObject = memo(CanvasObjectComponent)
