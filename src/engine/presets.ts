import { clamp } from '../utils/math'
import type { BezierCurve } from '../utils/bezier'
import { resolveLayerAtFrame, upsertKeyframe } from './animation'
import { withPivot } from './geometry'
import { isPropertyAnimated } from './keyframe-operations'
import type { AnimatableProperty, EasingName, Layer } from './types'

/** Ready-made animations. Each one writes ordinary keyframes, so the result stays fully editable. */
export const PRESETS = [
  { id: 'fadeIn', label: 'Fade in', group: 'in' },
  { id: 'slideLeft', label: 'From left', group: 'in' },
  { id: 'slideRight', label: 'From right', group: 'in' },
  { id: 'rise', label: 'Rise up', group: 'in' },
  { id: 'drop', label: 'Drop in', group: 'in' },
  { id: 'pop', label: 'Pop in', group: 'in' },
  { id: 'zoomIn', label: 'Zoom in', group: 'in' },
  { id: 'spinIn', label: 'Spin in', group: 'in' },
  { id: 'typewriter', label: 'Typewriter', group: 'in' },
  { id: 'fadeOut', label: 'Fade out', group: 'out' },
  { id: 'slideOutLeft', label: 'To left', group: 'out' },
  { id: 'slideOutRight', label: 'To right', group: 'out' },
  { id: 'sink', label: 'Sink down', group: 'out' },
  { id: 'shrink', label: 'Shrink away', group: 'out' },
  { id: 'bounce', label: 'Bounce', group: 'effect' },
  { id: 'spin', label: 'Spin', group: 'effect' },
  { id: 'pulse', label: 'Pulse', group: 'effect' },
  { id: 'heartbeat', label: 'Heartbeat', group: 'effect' },
  { id: 'shake', label: 'Shake', group: 'effect' },
  { id: 'swing', label: 'Swing', group: 'effect' },
  { id: 'float', label: 'Float', group: 'effect' },
  { id: 'flash', label: 'Flash', group: 'effect' },
] as const satisfies readonly { id: string; label: string; group: 'in' | 'out' | 'effect' }[]
export const PRESET_GROUPS = [
  { id: 'in', label: 'In' },
  { id: 'out', label: 'Out' },
  { id: 'effect', label: 'Effects' },
] as const
export type PresetId = (typeof PRESETS)[number]['id']

export interface PresetContext {
  firstFrame?: number
  /** Sample a visible pose when replacing an existing entrance. */
  referenceFrame?: number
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

/** Lengths in seconds; everything else takes 0.6. */
const SECONDS: Partial<Record<PresetId, number>> = { spin: 1, bounce: 1, pulse: 1, heartbeat: 1.2, shake: 0.6, swing: 1.4, float: 2, flash: 0.8 }
const TYPED_CHARACTERS_PER_SECOND = 14

/** Only text can be typed out. */
export function presetSupports(layer: Layer, preset: PresetId): boolean {
  return preset !== 'typewriter' || layer.type === 'text'
}

function presetSeconds(layer: Layer, preset: PresetId): number {
  if (preset === 'typewriter' && layer.type === 'text') return clamp([...layer.text].length / TYPED_CHARACTERS_PER_SECOND, 0.5, 6)
  return SECONDS[preset] ?? 0.6
}

const OVERSHOOT = { easing: 'custom' as const, bezier: [0.34, 1.56, 0.64, 1] as BezierCurve }

/** Applies `preset` from the playhead, ending on (or, for exits, starting from) the layer's current look. */
export function applyPreset<T extends Layer>(source: T, preset: PresetId, context: PresetContext): T {
  if (!presetSupports(source, preset)) return source
  const layer = turnsOrScales(preset) ? withPivot(source, 'center', context.frame) : source
  const now = resolveLayerAtFrame(layer, context.referenceFrame ?? context.frame)
  const lastFrame = context.durationFrames - 1
  const length = Math.max(1, Math.round(presetSeconds(layer, preset) * context.fps))
  // Near the end of the scene, start earlier so the whole preset fits.
  const first = context.firstFrame ?? 0
  const start = clamp(context.frame, first, Math.max(first, lastFrame - length))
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
  const fadeOut = () => write('opacity', [{ at: 0, value: now.opacity, easing: 'easeIn' }, { at: 1, value: 0 }])

  switch (preset) {
    case 'fadeIn':
      fadeIn()
      break
    case 'fadeOut':
      fadeOut()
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
    case 'drop':
      write('y', [
        { at: 0, value: now.y - context.canvasHeight * 0.25, easing: 'easeIn' },
        { at: 0.55, value: now.y, easing: 'easeOut' },
        { at: 0.75, value: now.y - context.canvasHeight * 0.04, easing: 'easeIn' },
        { at: 1, value: now.y },
      ])
      fadeIn(0.3)
      break
    case 'pop':
      write('scale', [{ at: 0, value: now.scale * 0.2, ...OVERSHOOT }, { at: 1, value: now.scale }])
      fadeIn(0.4)
      break
    case 'zoomIn':
      write('scale', [{ at: 0, value: now.scale * 2.4, easing: 'easeOut' }, { at: 1, value: now.scale }])
      fadeIn(0.6)
      break
    case 'spinIn':
      write('scale', [{ at: 0, value: now.scale * 0.1, easing: 'easeOut' }, { at: 1, value: now.scale }])
      write('rotation', [{ at: 0, value: now.rotation - 270, easing: 'easeOut' }, { at: 1, value: now.rotation }])
      fadeIn(0.4)
      break
    case 'typewriter':
      write('reveal', [{ at: 0, value: 0 }, { at: 1, value: 1 }])
      break
    case 'slideOutLeft':
      write('x', [{ at: 0, value: now.x, easing: 'easeIn' }, { at: 1, value: -now.width - 20 }])
      break
    case 'slideOutRight':
      write('x', [{ at: 0, value: now.x, easing: 'easeIn' }, { at: 1, value: context.canvasWidth + 20 }])
      break
    case 'sink':
      write('y', [{ at: 0, value: now.y, easing: 'easeIn' }, { at: 1, value: now.y + context.canvasHeight * 0.12 }])
      fadeOut()
      break
    case 'shrink':
      write('scale', [{ at: 0, value: now.scale, easing: 'easeIn' }, { at: 1, value: now.scale * 0.1 }])
      fadeOut()
      break
    case 'pulse':
      write('scale', around(now.scale, [0, 0.15, 0, 0.15, 0], (base, amount) => base * (1 + amount)))
      break
    case 'heartbeat':
      write('scale', [
        { at: 0, value: now.scale, easing: 'easeOut' },
        { at: 0.12, value: now.scale * 1.22, easing: 'easeInOut' },
        { at: 0.26, value: now.scale, easing: 'easeOut' },
        { at: 0.38, value: now.scale * 1.14, easing: 'easeInOut' },
        { at: 0.6, value: now.scale },
        { at: 1, value: now.scale },
      ])
      break
    case 'shake':
      write('x', around(now.x, [0, -16, 16, -12, 12, -6, 6, 0]))
      break
    case 'swing':
      write('rotation', around(now.rotation, [0, 14, -11, 7, -4, 0]))
      break
    case 'float':
      write('y', around(now.y, [0, -context.canvasHeight * 0.03, 0, -context.canvasHeight * 0.03, 0]))
      break
    case 'flash':
      write('opacity', around(now.opacity, [1, 0, 1, 0, 1], (base, amount) => base * amount))
      break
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

/** Presets that need the middle of the object as their fixed point. */
function turnsOrScales(preset: PresetId): boolean {
  return ['pop', 'zoomIn', 'spinIn', 'shrink', 'pulse', 'heartbeat', 'swing'].includes(preset)
}

/** Evenly spaced, smoothly joined keys at `base` changed by each amount. */
function around(base: number, amounts: readonly number[], combine = (value: number, amount: number) => value + amount): PresetKey[] {
  return amounts.map((amount, index) => ({ at: index / (amounts.length - 1), value: combine(base, amount), easing: 'easeInOut' }))
}
