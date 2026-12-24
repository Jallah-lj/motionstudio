import { clamp } from '../utils/math'
import type { BezierCurve } from '../utils/bezier'
import { resolveLayerAtFrame, upsertKeyframe } from './animation'
import { isPropertyAnimated } from './keyframe-operations'
import type { AnimatableProperty, EasingName, Layer } from './types'

/** Ready-made animations. Each one writes ordinary keyframes, so the result stays fully editable. */
export const PRESETS = [
  { id: 'fadeIn', label: 'Fade in' },
  { id: 'fadeOut', label: 'Fade out' },
  { id: 'slideLeft', label: 'Slide in from left' },
  { id: 'slideRight', label: 'Slide in from right' },
  { id: 'rise', label: 'Rise up' },
  { id: 'pop', label: 'Pop in' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'spin', label: 'Spin' },
] as const
export type PresetId = (typeof PRESETS)[number]['id']

export interface PresetContext {
  frame: number
  fps: number
  durationFrames: number
  canvasWidth: number
  canvasHeight: number
}

interface PresetKey {
  /** Position within the preset, 0..1. */
  at: number
  value: number
  easing?: EasingName
  bezier?: BezierCurve
}

/** Text height follows its content, so scaling presets don't apply to text. */
export function presetSupports(layer: Layer, preset: PresetId): boolean {
  return preset !== 'pop' || layer.type !== 'text'
}

/** Applies `preset` from the playhead, ending on (or, for exits, starting from) the layer's current look. */
export function applyPreset<T extends Layer>(layer: T, preset: PresetId, context: PresetContext): T {
  if (!presetSupports(layer, preset)) return layer
  const now = resolveLayerAtFrame(layer, context.frame)
  const seconds = preset === 'spin' || preset === 'bounce' ? 1 : 0.6
  const lastFrame = context.durationFrames - 1
  const length = Math.max(1, Math.round(seconds * context.fps))
  // Near the end of the scene, start earlier so the whole preset fits.
  const start = clamp(context.frame, 0, Math.max(0, lastFrame - length))
  const end = Math.min(lastFrame, start + length)

  let next = layer
  const write = (property: AnimatableProperty, keys: PresetKey[]) => {
    // Replace whatever this property was doing during the preset.
    if (isPropertyAnimated(next, property)) {
      const track = (next.animation.tracks[property] ?? []).filter((key) => key.frame < start || key.frame > end)
      next = { ...next, animation: { tracks: { ...next.animation.tracks, [property]: track } } }
    }
    for (const key of keys) {
      const frame = Math.round(start + (end - start) * key.at)
      next = upsertKeyframe(next, property, frame, key.value, key.easing ?? 'linear', key.bezier)
    }
  }
  const fadeIn = (until = 1) => write('opacity', [{ at: 0, value: 0, easing: 'easeOut' }, { at: until, value: now.opacity }])

  switch (preset) {
    case 'fadeIn':
      fadeIn()
      break
    case 'fadeOut':
      write('opacity', [{ at: 0, value: now.opacity, easing: 'easeIn' }, { at: 1, value: 0 }])
      break
    case 'slideLeft':
      write('x', [{ at: 0, value: -now.width - 20, easing: 'easeOut' }, { at: 1, value: now.x }])
      break
    case 'slideRight':
      write('x', [{ at: 0, value: context.canvasWidth + 20, easing: 'easeOut' }, { at: 1, value: now.x }])
      break
    case 'rise':
      write('y', [{ at: 0, value: now.y + context.canvasHeight * 0.12, easing: 'easeOut' }, { at: 1, value: now.y }])
      fadeIn(0.7)
      break
    case 'pop': {
      // Overshoots slightly, growing from the centre.
      const curve = { easing: 'custom' as const, bezier: [0.34, 1.56, 0.64, 1] as BezierCurve }
      const small = 0.2
      write('width', [{ at: 0, value: Math.max(1, now.width * small), ...curve }, { at: 1, value: now.width }])
      write('height', [{ at: 0, value: Math.max(1, now.height * small), ...curve }, { at: 1, value: now.height }])
      write('x', [{ at: 0, value: now.x + (now.width * (1 - small)) / 2, ...curve }, { at: 1, value: now.x }])
      write('y', [{ at: 0, value: now.y + (now.height * (1 - small)) / 2, ...curve }, { at: 1, value: now.y }])
      fadeIn(0.4)
      break
    }
    case 'bounce': {
      const jump = Math.min(context.canvasHeight * 0.2, Math.max(40, now.height))
      write('y', [
        { at: 0, value: now.y, easing: 'easeOut' },
        { at: 0.3, value: now.y - jump, easing: 'easeIn' },
        { at: 0.6, value: now.y, easing: 'easeOut' },
        { at: 0.8, value: now.y - jump * 0.3, easing: 'easeIn' },
        { at: 1, value: now.y },
      ])
      break
    }
    case 'spin':
      write('rotation', [{ at: 0, value: now.rotation, easing: 'easeInOut' }, { at: 1, value: now.rotation + 360 }])
      break
  }
  return next
}
