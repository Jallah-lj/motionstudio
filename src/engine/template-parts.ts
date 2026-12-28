import type { BezierCurve } from '../utils/bezier'
import { colorToNumber } from '../utils/color'
import { upsertKeyframe } from './animation'
import { addLayer } from './layer-operations'
import { PHOTO_SLOT } from './photo-slot'
import { isPhotoSlot } from './picture-frames'
import { createLayer, createProject } from './project-factory'
import { propAssetsOf } from './props'
import type { AnimatableProperty, EasingName, Layer, PictureAdjust, Project, ShapeLayerType, TextLayer } from './types'

/** Short ways to write down the layers and keyframes of a template. */

type KeySpec = [frame: number, value: number | string, easing?: EasingName | BezierCurve]
export type Tracks = Partial<Record<AnimatableProperty, KeySpec[]>>
export type LayerSpec = Partial<Omit<TextLayer, 'type' | 'animation'>> & { cornerRadius?: number; adjust?: PictureAdjust | null; animate?: Tracks }

export const OVERSHOOT: BezierCurve = [0.34, 1.56, 0.64, 1]

export function build(type: ShapeLayerType, name: string, { animate = {}, ...props }: LayerSpec): Layer {
  let layer = { ...createLayer(type, { name, x: 0, y: 0 }), ...props } as Layer
  for (const [property, keys] of Object.entries(animate) as [AnimatableProperty, KeySpec[]][]) {
    for (const [frame, value, easing = 'easeOut'] of keys) {
      const custom = Array.isArray(easing)
      layer = upsertKeyframe(
        layer,
        property,
        frame,
        typeof value === 'string' ? colorToNumber(value) : value,
        custom ? 'custom' : easing,
        custom ? easing : undefined,
      )
    }
  }
  return layer
}

export function assemble(name: string, durationFrames: number, background: string, layers: Layer[], size = { width: 1280, height: 720 }): Project {
  const project = createProject({ name, durationFrames, background, ...size })
  project.scenes[0].layers = layers.reduce<Layer[]>((stack, layer) => addLayer(stack, layer), [])
  project.assets = [...(layers.some(isPhotoSlot) ? [PHOTO_SLOT] : []), ...propAssetsOf(layers)]
  return project
}
