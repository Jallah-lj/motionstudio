import { useEffect, useRef } from 'react'
import type Konva from 'konva'
import { Transformer } from 'react-konva'
import { SELECTION_COLOR } from './canvas-colors'

export interface CanvasTransformerProps {
  /** Ids of layers that can be resized/rotated (selected, visible, unlocked). */
  nodeIds: readonly string[]
  getNode: (id: string) => Konva.Node | undefined
  /** Changes whenever the geometry of the scene changes, so the box is re-measured. */
  layoutKey: unknown
  onTransformEnd: (nodes: Konva.Node[]) => void
}

const ROTATION_SNAPS = [0, 45, 90, 135, 180, 225, 270, 315]
const MIN_SIZE = 4
/** Fingers need larger handles, and fewer of them on small objects. */
const TOUCH = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
const TOUCH_ANCHORS = ['top-left', 'top-right', 'bottom-left', 'bottom-right']

/** Konva Transformer bound to the current selection. */
export function CanvasTransformer({ nodeIds, getNode, layoutKey, onTransformEnd }: CanvasTransformerProps) {
  const transformerRef = useRef<Konva.Transformer>(null)

  const idsKey = nodeIds.join('|')
  useEffect(() => {
    // Runs after the objects' refs are attached in the same commit.
    const transformer = transformerRef.current
    if (!transformer) return
    const nodes = idsKey
      .split('|')
      .filter(Boolean)
      .map((id) => getNode(id))
      .filter((node): node is Konva.Node => node !== undefined)
    transformer.nodes(nodes)
    transformer.forceUpdate()
    transformer.getLayer()?.batchDraw()
  }, [idsKey, getNode, layoutKey])

  return (
    <Transformer
      ref={transformerRef}
      name="selection-transformer"
      keepRatio={false}
      rotationSnaps={ROTATION_SNAPS}
      rotationSnapTolerance={4}
      anchorSize={TOUCH ? 14 : 9}
      anchorCornerRadius={TOUCH ? 7 : 5}
      {...(TOUCH && { enabledAnchors: TOUCH_ANCHORS, padding: 8, rotateAnchorOffset: 34, anchorStyleFunc: (anchor: Konva.Rect) => anchor.hitStrokeWidth(26) })}
      anchorStroke={SELECTION_COLOR}
      anchorFill="#ffffff"
      borderStroke={SELECTION_COLOR}
      borderStrokeWidth={1.25}
      ignoreStroke
      flipEnabled={false}
      boundBoxFunc={(oldBox, newBox) => (Math.abs(newBox.width) < MIN_SIZE || Math.abs(newBox.height) < MIN_SIZE ? oldBox : newBox)}
      onTransformEnd={() => {
        const transformer = transformerRef.current
        if (transformer) onTransformEnd(transformer.nodes())
      }}
    />
  )
}
