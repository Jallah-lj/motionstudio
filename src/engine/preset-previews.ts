import { createEffect } from './effects'
import type { EffectId } from './effects'
import { applyPreset } from './presets'
import type { PresetId } from './presets'
import { createLayer } from './project-factory'
import { createTransition } from './transitions'
import type { TransitionId } from './transitions'
import type { Layer } from './types'

export const PREVIEW_FPS = 30
export const PRESET_STAGE = { width: 76, height: 40, durationFrames: 45 }
export const TRANSITION_STAGE = { width: 130, height: 73, durationFrames: 45, coveredFrame: 22 }

export const EFFECT_STAGE = { width: 130, height: 73, durationFrames: 90, stillFrame: 24 }

/** A small sample layer with the preset applied, for thumbnails. */
export function presetPreviewLayer(id: PresetId): Layer {
  const { width, height, durationFrames } = PRESET_STAGE
  const typed = id === 'typewriter'
  const size = typed ? { width: 48, height: 18 } : { width: 18, height: 18 }
  const base = { ...createLayer(typed ? 'text' : 'rectangle', { name: 'Preview', x: 0, y: 0 }), ...size, x: (width - size.width) / 2, y: (height - size.height) / 2 } as Layer
  const layer: Layer = base.type === 'text' ? { ...base, text: 'Title' } : base.type === 'rectangle' ? { ...base, cornerRadius: 4 } : base
  return applyPreset(layer, id, { frame: 6, fps: PREVIEW_FPS, durationFrames, canvasWidth: width, canvasHeight: height })
}

export function transitionPreviewLayers(id: TransitionId): Layer[] {
  const { width, height, durationFrames, coveredFrame } = TRANSITION_STAGE
  return createTransition(id, { frame: coveredFrame, fps: PREVIEW_FPS, durationFrames, width, height })
}

export function effectPreviewLayers(id: EffectId): Layer[] {
  const { width, height, durationFrames } = EFFECT_STAGE
  // Pieces larger than they would really be on such a small stage, or nothing could be seen.
  return createEffect(id, { frame: 0, fps: PREVIEW_FPS, durationFrames, width, height, unit: 0.17 })
}
