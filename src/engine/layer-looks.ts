import { clamp } from '../utils/math'
import { LIMITS } from './types'
import type { CaptionCue, Gradient, PictureAdjust, PictureCrop } from './types'

/** Rules and ready-made settings for picture colours, cropping, gradients and captions. */

export const NEUTRAL_ADJUST: PictureAdjust = { brightness: 0, contrast: 0, saturation: 0, warmth: 0, vignette: 0 }

const adjust = (values: Partial<PictureAdjust>): PictureAdjust => ({ ...NEUTRAL_ADJUST, ...values })

export const LOOKS = [
  { id: 'none', label: 'Original', adjust: null },
  { id: 'gold', label: 'Warm gold', adjust: adjust({ brightness: 4, contrast: 8, saturation: 8, warmth: 45, vignette: 25 }) },
  { id: 'cinematic', label: 'Cinematic', adjust: adjust({ brightness: -6, contrast: 22, saturation: -12, warmth: 12, vignette: 45 }) },
  { id: 'vivid', label: 'Vivid', adjust: adjust({ brightness: 4, contrast: 14, saturation: 40 }) },
  { id: 'bw', label: 'Black & white', adjust: adjust({ contrast: 15, saturation: -100 }) },
  { id: 'faded', label: 'Faded', adjust: adjust({ brightness: 10, contrast: -25, saturation: -25, warmth: 10 }) },
  { id: 'cool', label: 'Cool', adjust: adjust({ contrast: 6, warmth: -40 }) },
] as const satisfies readonly { id: string; label: string; adjust: PictureAdjust | null }[]

export const GRADIENTS = [
  { id: 'gold', label: 'Gold', fill: '#8a6420', gradient: { type: 'linear', angle: 25, color: '#f7e3a1', startOpacity: 1, endOpacity: 1 } },
  { id: 'night', label: 'Night', fill: '#0b1026', gradient: { type: 'linear', angle: 90, color: '#3b2a78', startOpacity: 1, endOpacity: 1 } },
  { id: 'sunset', label: 'Sunset', fill: '#ff7a3d', gradient: { type: 'linear', angle: 90, color: '#a92a7c', startOpacity: 1, endOpacity: 1 } },
  { id: 'shade', label: 'Shade', fill: '#000000', gradient: { type: 'linear', angle: 90, color: '#000000', startOpacity: 0, endOpacity: 0.85 } },
  { id: 'glow', label: 'Glow', fill: '#ffffff', gradient: { type: 'radial', angle: 0, color: '#ffffff', startOpacity: 0.9, endOpacity: 0 } },
] as const satisfies readonly { id: string; label: string; fill: string; gradient: Gradient }[]

const number = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback)

/** Null when nothing is changed, so unadjusted pictures take the fast path. */
export function sanitizeAdjust(value: PictureAdjust): PictureAdjust | null {
  const signed = (amount: number) => Math.round(clamp(number(amount, 0), -100, 100))
  const next: PictureAdjust = {
    brightness: signed(value.brightness),
    contrast: signed(value.contrast),
    saturation: signed(value.saturation),
    warmth: signed(value.warmth),
    vignette: Math.max(0, signed(value.vignette)),
  }
  return Object.values(next).some((amount) => amount !== 0) ? next : null
}

/** Something always stays visible: opposite sides together cut off at most 95 %. */
export function sanitizeCrop(crop: PictureCrop): PictureCrop | null {
  const pair = (first: number, second: number): [number, number] => {
    const a = clamp(number(first, 0), 0, LIMITS.maxCrop)
    return [a, clamp(number(second, 0), 0, LIMITS.maxCrop - a)]
  }
  const [left, right] = pair(crop.left, crop.right)
  const [top, bottom] = pair(crop.top, crop.bottom)
  const radius = clamp(number(crop.radius, 0), 0, 1)
  return left + right + top + bottom + radius > 0 ? { left, top, right, bottom, radius } : null
}

/** The largest centred crop of a box with the given shape (width divided by height). */
export function cropToAspect(width: number, height: number, aspect: number, radius = 0): PictureCrop | null {
  const visibleWidth = Math.min(1, (height * aspect) / width)
  const visibleHeight = Math.min(1, width / aspect / height)
  const x = (1 - visibleWidth) / 2
  const y = (1 - visibleHeight) / 2
  return sanitizeCrop({ left: x, right: x, top: y, bottom: y, radius })
}

/** The visible part of a cropped picture, in the picture's own coordinates. */
export function cropBox(crop: PictureCrop | null, width: number, height: number) {
  if (!crop) return { x: 0, y: 0, width, height, radius: 0 }
  const box = { x: crop.left * width, y: crop.top * height, width: (1 - crop.left - crop.right) * width, height: (1 - crop.top - crop.bottom) * height }
  return { ...box, radius: (crop.radius * Math.min(box.width, box.height)) / 2 }
}

export function sanitizeGradient(gradient: Gradient): Gradient {
  return {
    type: gradient.type === 'radial' ? 'radial' : 'linear',
    angle: ((Math.round(number(gradient.angle, 0)) % 360) + 360) % 360,
    color: /^#[0-9a-fA-F]{6}$/.test(gradient.color) ? gradient.color.toLowerCase() : '#ffffff',
    startOpacity: clamp(number(gradient.startOpacity, 1), 0, 1),
    endOpacity: clamp(number(gradient.endOpacity, 1), 0, 1),
  }
}

/** In order and never overlapping, so one caption shows at a time. Empty ones are dropped. */
export function sanitizeCaptions(cues: readonly CaptionCue[]): CaptionCue[] {
  const frame = (value: number) => Math.round(clamp(number(value, 0), 0, LIMITS.maxDurationFrames))
  const sorted = cues
    .map((cue) => ({ start: frame(cue.start), end: frame(cue.end), text: cue.text.slice(0, LIMITS.captionLength) }))
    .filter((cue) => cue.text.trim() !== '' && cue.end > cue.start)
    .sort((a, b) => a.start - b.start)
    .slice(0, LIMITS.captionsPerLayer)
  return sorted.flatMap((cue, index) => {
    const end = Math.min(cue.end, sorted[index + 1]?.start ?? Infinity)
    return end > cue.start ? [{ ...cue, end }] : []
  })
}

/** Room for three lines. */
export function captionBoxHeight(fontSize: number): number {
  return Math.ceil(fontSize * 3.6)
}

export function captionAt(cues: readonly CaptionCue[], frame: number): string {
  return cues.find((cue) => frame >= cue.start && frame < cue.end)?.text ?? ''
}

/** Smallest speed step worth storing. */
export function sanitizeSpeed(speed: number): number {
  return Math.round(clamp(number(speed, 1), LIMITS.minSpeed, LIMITS.maxSpeed) * 100) / 100
}
