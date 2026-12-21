import { memo, useCallback, useLayoutEffect, useRef } from 'react'
import type Konva from 'konva'
import { Ellipse, Rect, Text } from 'react-konva'
import type { Layer } from '../../engine/types'

export interface CanvasObjectProps {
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
  }
}

export const CanvasObject = memo(CanvasObjectComponent)
