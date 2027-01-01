import { createLayer, createProject } from './project-factory'
import type { Layer, LayerShadow, Project, TextLayer, TextMotion } from './types'

export const TEXT_KINDS = [
  { id: 'clean', name: 'Clean' },
  { id: 'cinema', name: 'Cinema' },
  { id: 'solid', name: '3D' },
  { id: 'neon', name: 'Neon' },
  { id: 'social', name: 'Social' },
  { id: 'elegant', name: 'Elegant' },
  { id: 'fun', name: 'Fun' },
  { id: 'moving', name: 'Moving' },
] as const
export type TextKind = (typeof TEXT_KINDS)[number]['id']

type Look = Pick<TextLayer, 'fill' | 'fontStyle' | 'fontFamily' | 'strokeColor' | 'strokeWidth' | 'shadow' | 'gradient' | 'letterSpacing' | 'textCase' | 'box' | 'motion' | 'solid'>

/** Ready-made looks for text. */
export interface TextStyle {
  id: string
  label: string
  kind: TextKind
  /** What it says in the list, and behind it. */
  sample: string
  back: string
  patch: Look
}

const shadow = (color: string, blur: number, offsetX = 0, offsetY = 0): LayerShadow => ({ color, blur, offsetX, offsetY })
/** Says everything a look can say, so that nothing of the last one stays. */
const PLAIN: Look = { fill: '#ffffff', fontStyle: 'normal', fontFamily: 'Geist Variable, Segoe UI, sans-serif', strokeColor: '#000000', strokeWidth: 0, shadow: null, gradient: null, letterSpacing: 0, textCase: undefined, box: undefined, motion: undefined, solid: undefined }
const look = (kind: TextKind, id: string, label: string, sample: string, back: string, patch: Partial<Look>): TextStyle => ({ id, label, kind, sample, back, patch: { ...PLAIN, ...patch } })

const [BODONI, ANTON, ARCHIVO, SERIF, SCRIPT, HAND, CODE] = ['Bodoni Moda Variable, Didot, Georgia, serif', 'Anton, Impact, sans-serif', 'Archivo Black, Arial Black, sans-serif', 'Cormorant Variable, Garamond, Georgia, serif', 'Pinyon Script, Snell Roundhand, cursive', 'Caveat Variable, Segoe Script, cursive', 'Geist Mono Variable, Consolas, monospace']
const shade = (color: string, angle = 90): Look['gradient'] => ({ type: 'linear', angle, color, startOpacity: 1, endOpacity: 1 })
const panel = (color: string, opacity = 1, radius = 20, padding = 26, fit: 'text' | 'lines' = 'text'): Look['box'] => ({ color, opacity, radius, padding, fit })
const metal = (material: 'matte' | 'gloss' | 'chrome' | 'gold', depth: number, edge = 5): Look['solid'] => ({ material, depth, edge, light: 0, floor: 0 })
const moves = (kind: TextMotion['kind'], by: TextMotion['by'], frames = 14, stagger = 2, color = '#ffd21f'): TextMotion => ({ kind, by, frames, stagger, color, leave: false })
const [DARK, PAPER, SEA, WINE, SAND, NIGHT] = ['#17181d', '#f3ede0', '#1f4a55', '#5a1f2c', '#c9a77a', '#130f1c']

export const TEXT_STYLES: readonly TextStyle[] = [
  look('clean', 'plain', 'Plain', 'Hello', PAPER, { fill: '#1f2330' }),
  look('clean', 'plainWhite', 'Plain white', 'Hello', DARK, {}),
  look('clean', 'strong', 'Strong', 'Hello', DARK, { fontStyle: 'bold', letterSpacing: -3 }),
  look('clean', 'soft', 'Soft shadow', 'Hello', SEA, { fontStyle: 'bold', shadow: shadow('#000000', 14, 0, 4) }),
  look('clean', 'spaced', 'Spaced out', 'Studio', DARK, { letterSpacing: 20, textCase: 'upper' }),
  look('clean', 'code', 'Code', 'build()', '#0d1117', { fontFamily: CODE, fill: '#8ff0b4' }),

  look('cinema', 'filmTitle', 'Film title', 'The Coast', '#1a1512', { fontFamily: SERIF, fill: '#fff6e0', letterSpacing: 14, textCase: 'upper' }),
  look('cinema', 'trailer', 'Trailer', 'This winter', '#0c0c10', { fontFamily: ANTON, letterSpacing: 6, textCase: 'upper', fill: '#ffffff', gradient: shade('#8d929c') }),
  look('cinema', 'goldLeaf', 'Gold leaf', 'Premiere', '#14100a', { fontFamily: BODONI, fontStyle: 'bold', fill: '#fbeab4', gradient: shade('#b8892b') }),
  look('cinema', 'subtitle', 'Subtitle', 'Where are we?', '#20242b', { fill: '#fff3a8', strokeWidth: 2, shadow: shadow('#000000', 6, 0, 2) }),
  look('cinema', 'noirTitle', 'Noir', 'Midnight', '#0a0a0a', { fontFamily: BODONI, fontStyle: 'italic', fill: '#f4f4f4', shadow: shadow('#ffffff', 24) }),
  look('cinema', 'western', 'Dusty', 'High noon', SAND, { fontFamily: ARCHIVO, fill: '#4a2412', textCase: 'upper', shadow: shadow('#f1d3a4', 0, 3, 3) }),

  look('solid', 'solidGold', 'Solid gold', 'GOLD', '#0f0d09', { fontFamily: BODONI, fontStyle: 'bold', strokeColor: '#ffffff', strokeWidth: 2, solid: metal('gold', 34) }),
  look('solid', 'solidChrome', 'Chrome', 'SPEED', '#10141c', { fontFamily: ARCHIVO, solid: metal('chrome', 40, 6) }),
  look('solid', 'solidCandy', 'Candy', 'Sweet', '#ffe1ec', { fontFamily: ARCHIVO, fill: '#ff4f8b', solid: metal('gloss', 40, 9) }),
  look('solid', 'solidSky', 'Balloon blue', 'Party', '#dcecff', { fontFamily: ARCHIVO, fill: '#2d7bff', solid: metal('gloss', 46, 12) }),
  look('solid', 'solidClay', 'Clay', 'Made', PAPER, { fontFamily: ARCHIVO, fill: '#d9763f', solid: metal('matte', 44, 8) }),
  look('solid', 'solidIvory', 'Ivory', 'Museum', '#6f6657', { fontFamily: ANTON, fill: '#f6efdf', letterSpacing: 3, solid: metal('matte', 36, 4) }),

  look('neon', 'neonBlue', 'Neon blue', 'Open', NIGHT, { fontStyle: 'bold', fill: '#e8fbff', strokeColor: '#22b8ff', strokeWidth: 1, shadow: shadow('#22b8ff', 28) }),
  look('neon', 'neonPink', 'Neon pink', 'Open', NIGHT, { fontStyle: 'bold', fill: '#fff0fa', strokeColor: '#ff3da5', strokeWidth: 1, shadow: shadow('#ff3da5', 28) }),
  look('neon', 'neonScript', 'Neon script', 'Tonight', NIGHT, { fontFamily: HAND, fontStyle: 'bold', fill: '#fff4d9', strokeColor: '#ffa51f', strokeWidth: 1, shadow: shadow('#ff8a00', 34) }),
  look('neon', 'neonGreen', 'Neon green', 'Go', '#0b1512', { fontFamily: ANTON, fill: '#eafff2', strokeColor: '#1cff8a', strokeWidth: 1, shadow: shadow('#1cff8a', 30) }),
  look('neon', 'laser', 'Outline glow', 'LASER', NIGHT, { fontFamily: ARCHIVO, fill: '#2a0f3d', strokeColor: '#c98bff', strokeWidth: 3, shadow: shadow('#9a3dff', 30) }),
  look('neon', 'sunset', 'Synth sunset', '1986', '#1b0f33', { fontFamily: ARCHIVO, fontStyle: 'italic', fill: '#ffe45c', gradient: shade('#ff2e88'), shadow: shadow('#ff2e88', 22) }),

  look('social', 'caption', 'Caption', 'Look here', SEA, { fontStyle: 'bold', strokeWidth: 4 }),
  look('social', 'highlight', 'Highlight', 'Look here', WINE, { fontStyle: 'bold', fill: '#ffe14d', strokeWidth: 4, shadow: shadow('#000000', 0, 4, 4) }),
  look('social', 'label', 'White label', 'Day one', SEA, { fontStyle: 'bold', fill: '#14161c', box: panel('#ffffff', 1, 24, 24, 'lines') }),
  look('social', 'labelBlack', 'Black label', 'Day one', SAND, { fontStyle: 'bold', box: panel('#0d0d10', 0.9, 24, 24, 'lines') }),
  look('social', 'sticker', 'Sticker', 'Wow', PAPER, { fontFamily: ARCHIVO, fill: '#7b4dff', strokeColor: '#ffffff', strokeWidth: 7, shadow: shadow('#5a5a66', 10, 0, 3) }),
  look('social', 'loud', 'Loud', 'STOP', '#c81e1e', { fontFamily: ANTON, textCase: 'upper', fill: '#ffffff', strokeWidth: 5, shadow: shadow('#000000', 0, 5, 5) }),

  look('elegant', 'didone', 'Magazine', 'Vision', PAPER, { fontFamily: BODONI, fill: '#17140e', letterSpacing: -2 }),
  look('elegant', 'script', 'Wedding script', 'Ama & Kofi', '#efe3d3', { fontFamily: SCRIPT, fill: '#6d4a22' }),
  look('elegant', 'scriptGold', 'Gold script', 'Forever', '#231a12', { fontFamily: SCRIPT, fill: '#fbe9b5', gradient: shade('#c79a3a') }),
  look('elegant', 'garamond', 'Bookish', 'Chapter one', PAPER, { fontFamily: SERIF, fontStyle: 'italic', fill: '#3a2f22' }),
  look('elegant', 'capitals', 'Fine capitals', 'Atelier', '#e8e2d6', { fontFamily: SERIF, fill: '#1c1913', letterSpacing: 30, textCase: 'upper' }),
  look('elegant', 'rose', 'Rose', 'Beloved', '#5a2a36', { fontFamily: BODONI, fontStyle: 'italic', fill: '#ffe3e3', gradient: shade('#e79aa6') }),

  look('fun', 'retro', 'Retro', 'Groovy', PAPER, { fontFamily: ARCHIVO, fill: '#ff7a59', strokeColor: '#ffffff', strokeWidth: 3, shadow: shadow('#2b3a67', 0, 6, 6) }),
  look('fun', 'comic', 'Comic', 'BOOM!', '#2a8fd6', { fontFamily: ANTON, fontStyle: 'italic', fill: '#ffe000', strokeWidth: 6, shadow: shadow('#d1141f', 0, 6, 6) }),
  look('fun', 'chalk', 'Chalk', 'Class 4B', '#28453a', { fontFamily: HAND, fontStyle: 'bold', fill: '#f7f5ec' }),
  look('fun', 'marker', 'Note to self', 'Buy milk', '#ffe777', { fontFamily: HAND, fontStyle: 'bold', fill: '#27251d' }),
  look('fun', 'arcade', 'Arcade', 'LEVEL 2', '#12122a', { fontFamily: CODE, fontStyle: 'bold', fill: '#5cffe1', shadow: shadow('#ff2e88', 0, 4, 4) }),
  look('fun', 'ice', 'Ice', 'Frozen', '#0f3a5a', { fontFamily: ARCHIVO, fill: '#ffffff', gradient: shade('#7fd0ff'), shadow: shadow('#0a2438', 10, 0, 5) }),

  look('moving', 'moveRise', 'Rise by letter', 'Welcome', DARK, { fontFamily: BODONI, motion: moves('rise', 'letter') }),
  look('moving', 'movePop', 'Pop by word', 'One two three', '#2d5bd6', { fontFamily: ARCHIVO, motion: moves('pop', 'word', 12, 7) }),
  look('moving', 'moveMarker', 'Marker', 'Read this', PAPER, { fontStyle: 'bold', fill: '#17140e', motion: moves('marker', 'word', 12, 6, '#ffdf3d') }),
  look('moving', 'moveWave', 'Wave', 'La la la', '#e4572e', { fontFamily: ARCHIVO, motion: moves('wave', 'letter', 40, 3) }),
  look('moving', 'moveFlicker', 'Flickering sign', 'Motel', NIGHT, { fontStyle: 'bold', fill: '#fff0fa', strokeColor: '#ff3da5', strokeWidth: 1, shadow: shadow('#ff3da5', 30), motion: moves('flicker', 'letter', 16, 4) }),
  look('moving', 'moveStamp', 'Stamp', 'APPROVED', PAPER, { fontFamily: ANTON, fill: '#b3202a', motion: moves('stamp', 'word', 10, 8) }),
]

/** The size the looks are drawn for: lines, shadows and thickness grow with the letters. */
const DRAWN_AT = 97

export function styledFor({ patch }: TextStyle, fontSize: number): Look {
  const k = fontSize / DRAWN_AT
  return {
    ...patch,
    strokeWidth: Math.round(patch.strokeWidth * k * 10) / 10,
    shadow: patch.shadow && { ...patch.shadow, blur: patch.shadow.blur * k, offsetX: patch.shadow.offsetX * k, offsetY: patch.shadow.offsetY * k },
    solid: patch.solid && { ...patch.solid, depth: Math.max(1, patch.solid.depth * k), edge: patch.solid.edge * k },
  }
}

export function createStyledText(style: TextStyle, canvas: { width: number; height: number }): Layer {
  const fontSize = Math.max(12, Math.round(Math.min(canvas.height * 0.13, canvas.width * 0.13)))
  const width = Math.round(canvas.width * 0.86)
  const height = Math.ceil(fontSize * 1.2)
  const layer = createLayer('text', { name: style.label, x: Math.round((canvas.width - width) / 2), y: Math.round((canvas.height - height) / 2), width, height })
  return { ...layer, ...styledFor(style, fontSize), ...(style.patch.solid ? { tiltY: -14, tiltX: 6 } : {}), fontSize, align: 'center' } as TextLayer
}

/** The look by itself, as the list shows it. */
export function styleProject(style: TextStyle): Project {
  const stage = { width: 540, height: 320 }
  const layer = createStyledText(style, stage) as TextLayer
  const fontSize = style.sample.length > 9 ? 68 : (style.patch.letterSpacing ?? 0) > 15 ? 70 : 100
  const height = Math.ceil(fontSize * 1.2)
  const project = createProject({ name: style.label, durationFrames: 90, background: style.back, ...stage })
  project.scenes[0].layers = [{ ...layer, ...styledFor(style, fontSize), text: style.sample, fontSize, x: 20, width: 500, height, y: Math.round((stage.height - height) / 2) } as TextLayer]
  return project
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

const firstName = (family: string) => family.split(',')[0].trim()
/** The font of the list a layer uses, whatever stands behind it in case it is missing. */
export const fontOf = (family: string): string => FONTS.find((font) => firstName(font.family) === firstName(family))?.family ?? family
