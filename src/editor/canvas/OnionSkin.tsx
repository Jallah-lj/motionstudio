import { memo } from 'react'
import { Ellipse, Image as KonvaImage, Rect, Text } from 'react-konva'
import { hasAnimation } from '../../engine/animation'
import { layerOnCanvas } from '../../engine/layer-transitions'
import type { Layer } from '../../engine/types'
import { useImageElement } from '../../hooks/useImageElement'
import { baseAttrs, geometryAttrs, shapeKind } from '../../render/layer-shapes'

/** Ghost offsets from the playhead, in frames, with their opacity. */
const GHOSTS = [
  { offset: -10, opacity: 0.12 },
  { offset: 10, opacity: 0.12 },
  { offset: -5, opacity: 0.25 },
  { offset: 5, opacity: 0.25 },
] as const

export interface OnionSkinProps {
  layers: readonly Layer[]
  frame: number
  durationFrames: number
  assetUrls: ReadonlyMap<string, string>
}

/** Faint copies of animated objects just before and after the playhead. */
function OnionSkinComponent({ layers, frame, durationFrames, assetUrls }: OnionSkinProps) {
  const animated = layers.filter((layer) => layer.visible && layer.type !== 'video' && (hasAnimation(layer) || layer.enter || layer.exit))
  return (
    <>
      {GHOSTS.filter(({ offset }) => frame + offset >= 0 && frame + offset < durationFrames).flatMap(({ offset, opacity }) =>
        animated.map((layer) => (
          <Ghost
            key={`${layer.id}:${offset}`}
            layer={layerOnCanvas(layer, frame + offset, durationFrames)}
            opacity={opacity}
            src={layer.type === 'image' ? assetUrls.get(layer.assetId) : undefined}
          />
        )),
      )}
    </>
  )
}

function Ghost({ layer, opacity, src }: { layer: Layer; opacity: number; src?: string }) {
  const image = useImageElement(src)
  const attrs = { ...baseAttrs(layer), opacity: layer.opacity * opacity, listening: false, name: 'onion-ghost' }
  const geometry = geometryAttrs(layer, image !== undefined)
  switch (shapeKind(layer, image !== undefined)) {
    case 'Rect':
      return <Rect {...attrs} {...geometry} />
    case 'Ellipse':
      return <Ellipse {...attrs} {...(geometry as { radiusX: number; radiusY: number })} />
    case 'Text':
      return <Text {...attrs} {...geometry} />
    case 'Image':
      return <KonvaImage {...attrs} {...geometry} image={image} />
  }
}

export const OnionSkin = memo(OnionSkinComponent)
