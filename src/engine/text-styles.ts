import { createLayer } from './project-factory'
import type { Layer, LayerShadow, TextLayer } from './types'

/** Ready-made looks for text. */
export interface TextStyle {
  id: string
  label: string
  patch: Pick<TextLayer, 'fill' | 'fontStyle' | 'strokeColor' | 'strokeWidth'> & { shadow: LayerShadow | null }
}

const shadow = (color: string, blur: number, offsetX = 0, offsetY = 0): LayerShadow => ({ color, blur, offsetX, offsetY })
const look = (id: string, label: string, fill: string, strokeColor: string, strokeWidth: number, effect: LayerShadow | null, fontStyle: TextLayer['fontStyle'] = 'bold'): TextStyle => ({
  id,
  label,
  patch: { fill, fontStyle, strokeColor, strokeWidth, shadow: effect },
})

export const TEXT_STYLES: readonly TextStyle[] = [
  look('plain', 'Plain', '#1f2330', '#000000', 0, null, 'normal'),
  look('caption', 'Caption', '#ffffff', '#000000', 4, null),
  look('highlight', 'Highlight', '#ffe14d', '#000000', 4, shadow('#000000', 0, 4, 4)),
  look('soft', 'Soft shadow', '#ffffff', '#000000', 0, shadow('#000000', 14, 0, 4)),
  look('neonBlue', 'Neon blue', '#e8fbff', '#22b8ff', 1, shadow('#22b8ff', 28)),
  look('neonPink', 'Neon pink', '#fff0fa', '#ff3da5', 1, shadow('#ff3da5', 28)),
  look('retro', 'Retro', '#ff7a59', '#ffffff', 3, shadow('#2b3a67', 0, 6, 6)),
  look('sticker', 'Sticker', '#7b4dff', '#ffffff', 7, shadow('#5a5a66', 10, 0, 3)),
]

export function createStyledText(style: TextStyle, canvas: { width: number; height: number }): Layer {
  const fontSize = Math.max(12, Math.round(canvas.height * 0.09))
  const width = Math.round(canvas.width * 0.7)
  const height = Math.ceil(fontSize * 1.2)
  const layer = createLayer('text', { name: style.label, x: Math.round((canvas.width - width) / 2), y: Math.round((canvas.height - height) / 2), width, height })
  return { ...layer, ...style.patch, fontSize, align: 'center' } as TextLayer
}

export const STICKERS = ['😀', '😂', '😍', '🤩', '😎', '😱', '🥳', '🤔', '👍', '👏', '🙌', '💪', '👀', '❤️', '💥', '🔥', '⭐', '✨', '🎉', '🎵', '🚀', '💡', '💯', '✅', '❌', '⚡', '🌈', '☀️', '🌍', '🏆', '🎁', '📣'] as const

/** Stickers are emoji in a text layer, so they stay sharp at any size and work with every animation. */
export function createSticker(emoji: string, canvas: { width: number; height: number }): Layer {
  const fontSize = Math.round(Math.min(canvas.width, canvas.height) * 0.22)
  const width = Math.round(fontSize * 1.5)
  const height = Math.ceil(fontSize * 1.2)
  const layer = createLayer('text', { name: `Sticker ${emoji}`, x: Math.round((canvas.width - width) / 2), y: Math.round((canvas.height - height) / 2), width, height })
  return { ...layer, text: emoji, fontSize, align: 'center', fontFamily: 'Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, sans-serif' } as TextLayer
}

/** The first ones come with the app and look the same everywhere; most computers have the others, each with a close relative to fall back on. */
export const FONTS = [
  { label: 'Geist', family: 'Geist Variable, Segoe UI, sans-serif' },
  { label: 'Bodoni', family: 'Bodoni Moda Variable, Didot, Georgia, serif' },
  { label: 'Anton', family: 'Anton, Impact, sans-serif' },
  { label: 'Archivo Black', family: 'Archivo Black, Arial Black, sans-serif' },
  { label: 'Cormorant', family: 'Cormorant Variable, Garamond, Georgia, serif' },
  { label: 'Pinyon Script', family: 'Pinyon Script, Snell Roundhand, cursive' },
  { label: 'Caveat', family: 'Caveat Variable, Segoe Script, cursive' },
  { label: 'Geist Mono', family: 'Geist Mono Variable, Consolas, monospace' },
  { label: 'Inter', family: 'Inter, Segoe UI, sans-serif' },
  { label: 'Georgia', family: 'Georgia, Times New Roman, serif' },
  { label: 'Garamond', family: 'Garamond, EB Garamond, Georgia, serif' },
  { label: 'Arial Black', family: 'Arial Black, Arial, sans-serif' },
  { label: 'Impact', family: 'Impact, Haettenschweiler, sans-serif' },
  { label: 'Trebuchet', family: 'Trebuchet MS, Verdana, sans-serif' },
  { label: 'Handwriting', family: 'Segoe Script, Bradley Hand, Snell Roundhand, cursive' },
  { label: 'Typewriter', family: 'Courier New, Courier, monospace' },
] as const
