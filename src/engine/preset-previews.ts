import { createEffect } from './effects'
import type { EffectId } from './effects'
import { applyPreset } from './presets'
import type { PresetId } from './presets'
import { createLayerTransition } from './layer-transitions'
import type { TransitionSide } from './layer-transitions'
import { createLayer } from './project-factory'
import { createTransition } from './transitions'
import type { TransitionId } from './transitions'
import { applyProAnimation } from './pro-animations'
import type { ProAnimation } from './pro-animations'
import type { Layer, TransitionKind } from './types'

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

/** A small sample with a transition on one side, and a moment at which its movement can be told from a still. */
export function layerTransitionPreview(kind: TransitionKind, side: TransitionSide): { layers: Layer[]; stillFrame: number } {
  const { width, height } = PRESET_STAGE
  const enters = side === 'enter'
  const frames = 20
  const box = (x: number, size: number): Layer => ({ ...createLayer('rectangle', { name: 'Preview', x, y: (height - size) / 2, width: size, height: size }), cornerRadius: 4 }) as Layer
  const start = enters ? 8 : 14
  const made = createLayerTransition(kind, side, { width, height, fps: PREVIEW_FPS })
  // Moves further and stays visible, so that small stills differ from each other.
  const state = kind === 'fade' || kind === 'crossfade' ? made.state : { ...made.state, x: Math.sign(made.state.x) * 24, y: Math.sign(made.state.y) * 14, opacity: 0.45 }
  const transition = { ...made, frames, state }
  if (kind === 'crossfade') {
    // One steps aside for the other, drawn apart so that both can be seen.
    const leaving = { ...box(width / 2 - 21, 22), outFrame: start + frames, exit: { ...transition } }
    const arriving = { ...box(width / 2 - 1, 22), inFrame: start, enter: { ...transition } }
    return { layers: [leaving, arriving], stillFrame: start + 9 }
  }
  const layer = { ...box((width - 22) / 2, 22), ...(enters ? { inFrame: start, enter: transition } : { outFrame: start + frames, exit: transition }) }
  return { layers: [layer], stillFrame: enters ? start + (kind === 'fade' ? 9 : 2) : start + frames - (kind === 'fade' ? 9 : 2) }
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

export const ANIMATION_STAGE = { width: 96, height: 60 }

/** A pro animation on a small card, with the moment at which it can best be told from a still. */
export function animationPreview(animation: ProAnimation): { layer: Layer; durationFrames: number; stillFrame: number } {
  const { width, height } = ANIMATION_STAGE
  const { place, seconds } = animation
  const length = Math.round(seconds * PREVIEW_FPS)
  const rounds = place !== 'whole' || animation.category === 'camera' ? 1 : Math.max(1, Math.round(2 / seconds))
  const [before, after] = place === 'whole' ? [0, 0] : place === 'start' ? [4, 22] : place === 'end' ? [20, 10] : [8, 14]
  const durationFrames = before + length * rounds + after + 1
  // A camera moves over a picture that fills the frame; everything else happens to a card in the middle.
  const size = animation.category === 'camera' ? { width, height } : { width: 42, height: 30 }
  const card = { ...createLayer('rectangle', { name: 'Preview', x: (width - size.width) / 2, y: (height - size.height) / 2, ...size }), cornerRadius: animation.category === 'camera' ? 0 : 4, inFrame: place === 'start' ? before : 0, outFrame: place === 'end' ? before + length + 1 : null } as Layer
  const layer = applyProAnimation(card, animation, { frame: before, fps: PREVIEW_FPS, durationFrames, canvasWidth: width, canvasHeight: height })
  const share = place === 'start' ? 0.22 : place === 'end' ? 0.62 : animation.category === 'camera' ? 0.98 : 0.24
  return { layer, durationFrames, stillFrame: Math.round(before + length * share) }
}
