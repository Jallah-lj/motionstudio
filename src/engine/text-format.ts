import { clamp } from '../utils/math'
import { LIMITS } from './types'
import type { TextBox, TextCase, TextLayer, TextLook, TextMotion, TextMotionKind, TextSpan } from './types'

/** Rules for formatted text. How it is laid out and drawn is in render/rich-text.ts. */

export const DEFAULT_LINE_HEIGHT = 1.2

export const DEFAULT_TEXT_BOX: TextBox = { color: '#14161c', opacity: 1, padding: 30, radius: 30, fit: 'text' }

/** A first background the text can be read on: dark behind light letters, warm yellow behind dark ones. */
export function createTextBox(textColor: string): TextBox {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(textColor.slice(at, at + 2), 16) || 0)
  return { ...DEFAULT_TEXT_BOX, color: red * 0.299 + green * 0.587 + blue * 0.114 > 140 ? DEFAULT_TEXT_BOX.color : '#ffd54a' }
}

export const TEXT_MOTION_LABELS: readonly { kind: TextMotionKind; label: string; loops?: boolean }[] = [
  { kind: 'fade', label: 'Fade' },
  { kind: 'rise', label: 'Rise' },
  { kind: 'drop', label: 'Drop' },
  { kind: 'pop', label: 'Pop' },
  { kind: 'slide', label: 'Slide' },
  { kind: 'spin', label: 'Spin' },
  { kind: 'marker', label: 'Highlighter' },
  { kind: 'stamp', label: 'Stamp' },
  { kind: 'whip', label: 'Whip' },
  { kind: 'swing', label: 'Swing' },
  { kind: 'scatter', label: 'Scatter' },
  { kind: 'flicker', label: 'Flicker' },
  { kind: 'wave', label: 'Wave', loops: true },
  { kind: 'bounce', label: 'Bounce', loops: true },
  { kind: 'pulse', label: 'Pulse', loops: true },
  { kind: 'shake', label: 'Shake', loops: true },
]

export const repeats = (kind: TextMotionKind) => TEXT_MOTION_LABELS.find((motion) => motion.kind === kind)?.loops === true

/** Settings that look good right away. */
export function createTextMotion(kind: TextMotionKind, fps: number): TextMotion {
  const by = ['marker', 'pop', 'drop', 'stamp', 'whip', 'swing'].includes(kind) ? 'word' : 'letter'
  const seconds = kind === 'shake' ? 0.6 : repeats(kind) ? 1.4 : kind === 'swing' ? 1 : kind === 'scatter' ? 0.7 : kind === 'marker' ? 0.4 : kind === 'stamp' ? 0.3 : 0.5
  return { kind, by, frames: Math.max(1, Math.round(seconds * fps)), stagger: Math.max(1, Math.round((by === 'letter' ? 0.04 : 0.12) * fps)), color: '#ffd54a', leave: false }
}

const hex = (color: string, fallback: string) => (/^#[0-9a-fA-F]{6}/.test(color) ? color.slice(0, 7).toLowerCase() : fallback)
const number = (value: number, fallback: number, min: number, max: number) => clamp(Number.isFinite(value) ? value : fallback, min, max)

export function sanitizeBox(box: TextBox): TextBox {
  return { color: hex(box.color, DEFAULT_TEXT_BOX.color), opacity: number(box.opacity, 1, 0, 1), padding: number(box.padding, 30, 0, 200), radius: number(box.radius, 30, 0, 100), fit: box.fit }
}

export function sanitizeTextMotion(motion: TextMotion): TextMotion {
  const { maxTextMotionFrames: most } = LIMITS
  return { ...motion, color: hex(motion.color, '#ffd54a'), frames: number(motion.frames, 15, 1, most), stagger: number(motion.stagger, 2, 0, most) }
}

const LOOKS = ['color', 'fontStyle', 'size', 'mark'] as const
const sameLook = (a: TextLook, b: TextLook) => LOOKS.every((key) => a[key] === b[key])
const isPlain = (look: TextLook) => LOOKS.every((key) => look[key] === undefined)

/** In order, without overlaps, equal neighbours joined; undefined when nothing is formatted. */
export function sanitizeSpans(spans: readonly TextSpan[], length: number): TextSpan[] | undefined {
  const result: TextSpan[] = []
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    const last = result[result.length - 1]
    const start = Math.max(0, Math.round(span.start), last?.end ?? 0)
    const end = Math.min(length, Math.round(span.end))
    if (end <= start || isPlain(span)) continue
    const look: TextLook = {
      ...(span.color ? { color: hex(span.color, '#000000') } : {}),
      ...(span.fontStyle ? { fontStyle: span.fontStyle } : {}),
      ...(span.size !== undefined && span.size !== 1 ? { size: number(span.size, 1, 0.25, 4) } : {}),
      ...(span.mark ? { mark: hex(span.mark, '#ffd54a') } : {}),
    }
    if (isPlain(look)) continue
    if (last && last.end === start && sameLook(last, look)) last.end = end
    else result.push({ start, end, ...look })
  }
  return result.length > 0 ? result.slice(0, LIMITS.spansPerText) : undefined
}

/** What the character at a position looks like, where it differs from the layer. */
export function lookAt(spans: readonly TextSpan[] | undefined, position: number): TextSpan | undefined {
  return spans?.find(({ start, end }) => position >= start && position < end)
}

/** Changes how a part of the text looks. A setting given as undefined goes back to the layer's. */
export function formatRange(spans: readonly TextSpan[] | undefined, start: number, end: number, look: Partial<Record<keyof TextLook, TextLook[keyof TextLook] | undefined>>, length: number): TextSpan[] | undefined {
  if (end <= start) return spans ? [...spans] : undefined
  const edges = [...new Set([start, end, ...(spans ?? []).flatMap((span) => [span.start, span.end])])].sort((a, b) => a - b)
  const pieces = edges.slice(0, -1).map((from, index): TextSpan => {
    const now = lookAt(spans, from)
    const piece = { ...now, start: from, end: edges[index + 1] }
    return from >= start && from < end ? ({ ...piece, ...look } as TextSpan) : piece
  })
  return sanitizeSpans(pieces, length)
}

/** Keeps formatted words formatted while the text around or inside them is edited. */
export function moveSpans(spans: readonly TextSpan[], before: string, after: string): TextSpan[] | undefined {
  const shorter = Math.min(before.length, after.length)
  let head = 0
  while (head < shorter && before[head] === after[head]) head += 1
  let tail = 0
  while (tail < shorter - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1
  const removedTo = before.length - tail
  const change = after.length - before.length
  const move = (position: number, isEnd: boolean) => {
    if (position < head || (position === head && !isEnd && removedTo > head)) return position
    // Typing at the end of a coloured word carries its colour on.
    if (position === head && removedTo === head) return isEnd ? position + change : position + (head === 0 ? 0 : change)
    if (position >= removedTo) return position + change
    return isEnd ? after.length - tail : head
  }
  return sanitizeSpans(spans.map((span) => ({ ...span, start: move(span.start, false), end: move(span.end, true) })), after.length)
}

/** The word around a position in the text. */
export function wordAt(text: string, position: number): { start: number; end: number } {
  let start = clamp(position, 0, text.length)
  let end = start
  while (start > 0 && !/\s/.test(text[start - 1])) start -= 1
  while (end < text.length && !/\s/.test(text[end])) end += 1
  return { start, end }
}

/** Always as long as the text itself, so formatted parts stay where they are. */
export function inCase(text: string, textCase: TextCase | undefined): string {
  if (!textCase) return text
  const same = (from: string, to: string) => (to.length === from.length ? to : from)
  return text.replace(/\S+/g, (word) => {
    const letters = Array.from(word)
    if (textCase === 'title') {
      const first = letters.findIndex((letter) => letter.toLowerCase() !== letter.toUpperCase())
      return letters.map((letter, index) => (index === first ? same(letter, letter.toUpperCase()) : letter)).join('')
    }
    return letters.map((letter) => same(letter, textCase === 'upper' ? letter.toUpperCase() : letter.toLowerCase())).join('')
  })
}

/** Whether Konva's own text can't show it and it has to be drawn letter by letter. */
export function needsRichText(layer: TextLayer): boolean {
  return !layer.captions && Boolean(layer.bend || layer.box || layer.spans?.length || layer.motion)
}
