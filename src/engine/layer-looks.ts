import { clamp } from '../utils/math'
import { sanitizeGrade } from './colour-grade'
import { LIMITS } from './types'
import type { AdjustAmount, CaptionCue, CaptionStyle, ChromaKey, Gradient, PictureAdjust, PictureBlend, PictureCrop } from './types'

/** Rules and ready-made settings for picture colours, cropping, gradients and captions. */

export const NEUTRAL_ADJUST: PictureAdjust = { brightness: 0, contrast: 0, saturation: 0, warmth: 0, vignette: 0, blur: 0, highlights: 0, shadows: 0, tint: 0, tone: 0, glow: 0, fade: 0, grain: 0, skin: 0 }

const adjust = (values: Partial<PictureAdjust>): PictureAdjust => ({ ...NEUTRAL_ADJUST, ...values })

export const LOOKS = [
  { id: 'none', label: 'Original', adjust: null },
  { id: 'cinematic', label: 'Cinema', adjust: adjust({ brightness: -3, contrast: 20, saturation: -8, highlights: -18, shadows: 8, tone: 45, grain: 12, vignette: 38 }) },
  { id: 'teal', label: 'Teal & orange', adjust: adjust({ contrast: 14, saturation: 12, highlights: -10, tone: 95, vignette: 22 }) },
  { id: 'gold', label: 'Golden hour', adjust: adjust({ brightness: 4, contrast: 6, saturation: 8, warmth: 46, shadows: 14, glow: 28, vignette: 18 }) },
  { id: 'portrait', label: 'Soft portrait', adjust: adjust({ brightness: 6, contrast: -6, saturation: 4, warmth: 10, highlights: -14, shadows: 24, glow: 32, skin: 45 }) },
  { id: 'airy', label: 'Bright & airy', adjust: adjust({ brightness: 16, contrast: -10, saturation: -4, highlights: -12, shadows: 34, glow: 16, fade: 14 }) },
  { id: 'studio', label: 'Studio', adjust: adjust({ brightness: 6, contrast: 16, saturation: 6, highlights: -16, shadows: 20 }) },
  { id: 'film', label: 'Classic film', adjust: adjust({ contrast: 8, saturation: -10, warmth: 14, tone: 22, fade: 38, grain: 38, vignette: 16 }) },
  { id: 'moody', label: 'Moody', adjust: adjust({ brightness: -14, contrast: 26, saturation: -28, warmth: -10, tone: 34, fade: 12, vignette: 52 }) },
  { id: 'night', label: 'Night city', adjust: adjust({ brightness: -4, contrast: 22, saturation: 16, warmth: -30, tint: 26, glow: 38, vignette: 36 }) },
  { id: 'vivid', label: 'Vivid', adjust: adjust({ brightness: 4, contrast: 14, saturation: 40 }) },
  { id: 'cool', label: 'Cool', adjust: adjust({ contrast: 8, warmth: -38, shadows: 6 }) },
  { id: 'rose', label: 'Rose', adjust: adjust({ brightness: 6, contrast: -4, warmth: 8, tint: 42, glow: 22, fade: 16 }) },
  { id: 'faded', label: 'Faded', adjust: adjust({ brightness: 6, contrast: -12, saturation: -22, warmth: 10, fade: 40 }) },
  { id: 'bw', label: 'Black & white', adjust: adjust({ contrast: 15, saturation: -100 }) },
  { id: 'noir', label: 'Noir', adjust: adjust({ brightness: -6, contrast: 46, saturation: -100, highlights: 12, grain: 34, vignette: 55 }) },
] as const satisfies readonly { id: string; label: string; adjust: PictureAdjust | null }[]

export const GRADIENTS = [
  { id: 'gold', label: 'Gold', fill: '#8a6420', gradient: { type: 'linear', angle: 25, color: '#f7e3a1', startOpacity: 1, endOpacity: 1 } },
  { id: 'night', label: 'Night', fill: '#0b1026', gradient: { type: 'linear', angle: 90, color: '#3b2a78', startOpacity: 1, endOpacity: 1 } },
  { id: 'sunset', label: 'Sunset', fill: '#ff7a3d', gradient: { type: 'linear', angle: 90, color: '#a92a7c', startOpacity: 1, endOpacity: 1 } },
  { id: 'shade', label: 'Shade', fill: '#000000', gradient: { type: 'linear', angle: 90, color: '#000000', startOpacity: 0, endOpacity: 0.85 } },
  { id: 'glow', label: 'Glow', fill: '#ffffff', gradient: { type: 'radial', angle: 0, color: '#ffffff', startOpacity: 0.9, endOpacity: 0 } },
] as const satisfies readonly { id: string; label: string; fill: string; gradient: Gradient }[]

const number = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback)

/** These go both ways from the middle; the others only add something. */
export const SIGNED: ReadonlySet<AdjustAmount> = new Set(['brightness', 'contrast', 'saturation', 'warmth', 'highlights', 'shadows', 'tint'])

/** Null when nothing is changed, so unadjusted pictures take the fast path. */
export function sanitizeAdjust(value: PictureAdjust): PictureAdjust | null {
  const next = { ...NEUTRAL_ADJUST }
  for (const name of Object.keys(next) as AdjustAmount[]) next[name] = Math.round(clamp(number(value[name], 0), SIGNED.has(name) ? -100 : 0, 100))
  const grade = sanitizeGrade(value.grade)
  if (grade) return { ...next, grade }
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
    .map((cue) => ({ start: frame(cue.start), end: frame(cue.end), text: cue.text.slice(0, LIMITS.captionLength), ...(cue.words ? { words: cue.words.map(frame) } : {}) }))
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

export function captionAt(cues: readonly CaptionCue[], frame: number): CaptionCue | undefined {
  return cues.find((cue) => frame >= cue.start && frame < cue.end)
}

export const captionWords = (text: string): string[] => text.match(/\S+/g) ?? []

/** The frame each word starts at. Without known times, longer words get more of the caption's time. */
export function captionWordStarts(cue: CaptionCue): number[] {
  const words = captionWords(cue.text)
  if (cue.words?.length === words.length) return cue.words
  // One extra per word for the gap after it.
  const total = words.reduce((sum, word) => sum + word.length + 1, 0)
  let before = 0
  return words.map((word) => {
    const start = cue.start + Math.round(((cue.end - cue.start) * before) / total)
    before += word.length + 1
    return start
  })
}

/** What a caption layer shows at a frame. */
export function captionState(cues: readonly CaptionCue[], style: CaptionStyle | null, frame: number): { text: string; spoken?: { word: number; since: number } } {
  const cue = captionAt(cues, frame)
  if (!cue || !style) return { text: cue?.text ?? '' }
  const starts = captionWordStarts(cue)
  const word = Math.max(0, starts.findLastIndex((start) => start <= frame))
  const since = Math.max(0, frame - (starts[word] ?? cue.start))
  return style.motion === 'single' ? { text: captionWords(cue.text)[word] ?? '', spoken: { word: 0, since } } : { text: cue.text, spoken: { word, since } }
}

export function sanitizeCaptionStyle(style: CaptionStyle): CaptionStyle {
  return { motion: style.motion, color: hex(style.color, '#ffd54a') }
}

const hex = (color: string, fallback: string) => (/^#[0-9a-fA-F]{6}$/.test(color) ? color.toLowerCase() : fallback)

export const GREEN_SCREEN: ChromaKey = { color: '#00b140', tolerance: 40, softness: 20 }

export const NO_BLEND: PictureBlend = { side: 'around', amount: 0, color: null, mode: 'normal' }

/** Null when it changes nothing. */
export function sanitizeBlend(blend: PictureBlend): PictureBlend | null {
  const amount = Math.round(clamp(number(blend.amount, 0), 0, 100))
  if (amount === 0 && blend.mode === 'normal') return null
  return { side: blend.side, amount, color: blend.color === null ? null : hex(blend.color, '#000000'), mode: blend.mode }
}

export function sanitizeKey(key: ChromaKey): ChromaKey {
  const percent = (value: number, fallback: number) => Math.round(clamp(number(value, fallback), 0, 100))
  return { color: hex(key.color, GREEN_SCREEN.color), tolerance: percent(key.tolerance, GREEN_SCREEN.tolerance), softness: percent(key.softness, GREEN_SCREEN.softness) }
}

/** Smallest speed step worth storing. */
export function sanitizeSpeed(speed: number): number {
  return Math.round(clamp(number(speed, 1), LIMITS.minSpeed, LIMITS.maxSpeed) * 100) / 100
}
