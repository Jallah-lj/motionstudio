import { DEFAULT_LINE_HEIGHT, inCase, lookAt } from '../engine/text-format'
import type { TextLayer, TextMotion, TextOrder, TextSpan } from '../engine/types'

/**
 * Places every letter of formatted text: wrapping, mixed sizes, bending, and
 * where each letter is while the text moves. Only arithmetic; drawing is in
 * rich-text.ts. Plain text is laid out by Konva, and both put it in the same place.
 */
export interface FontMetrics {
  width: number
  ascent: number
  descent: number
}
export type Measure = (text: string, font: string) => FontMetrics

/** A letter, or a whole word in scripts whose letters join up. */
export interface Piece {
  text: string
  /** Middle of the letter on its baseline, in the layer's box. */
  x: number
  y: number
  width: number
  ascent: number
  descent: number
  /** Radians. */
  turn: number
  font: string
  size: number
  look: TextSpan | undefined
  /** Position in the typed text, in characters as people count them. */
  order: number
  letter: number
  word: number
  line: number
}

export interface TextLine {
  x: number
  width: number
  top: number
  height: number
  /** Set when bent: the line's own arc, around the layout's centre. */
  arc?: { radius: number; from: number; to: number }
}

export interface TextLayout {
  pieces: Piece[]
  lines: TextLine[]
  height: number
  /** Middle of the circle bent text follows, and whether the text stands on its outside. */
  circle: { x: number; y: number; outside: boolean } | null
  /** Middles of the letters, words and lines, for turning and growing around. */
  centers: Record<TextMotion['by'], { x: number; y: number }[]>
}

type LayoutLayer = Pick<TextLayer, 'text' | 'width' | 'fontSize' | 'fontFamily' | 'fontStyle' | 'align' | 'letterSpacing' | 'lineHeight' | 'textCase' | 'bend' | 'spans'>

/** Letters of these scripts change shape next to each other, so words are never taken apart. */
const JOINED = /[\u0590-\u08ff\u0900-\u109f\u0e00-\u0eff\u1780-\u17ff\ufb1d-\ufdff\ufe70-\ufeff]/
const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/
/** Chinese and Japanese can break between any two characters. */
const IDEOGRAPH = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null
export const graphemes = (text: string): string[] => (segmenter ? Array.from(segmenter.segment(text), ({ segment }) => segment) : Array.from(text))

interface Glyph extends FontMetrics {
  text: string
  font: string
  size: number
  look: TextSpan | undefined
  order: number
  space: boolean
  breaks: boolean
}

/** Takes a paragraph apart. Letters are measured as part of their word, which keeps pairs such as "AV" close. */
function glyphsOf(paragraph: string, offset: number, order: number, layer: LayoutLayer, spacing: number, measure: Measure): Glyph[] {
  const glyphs: Glyph[] = []
  const letters = graphemes(paragraph)
  let at = offset
  let run = { text: '', font: '', width: 0 }
  letters.forEach((text, index) => {
    const look = lookAt(layer.spans, at)
    const size = layer.fontSize * (look?.size ?? 1)
    const font = `${look?.fontStyle ?? layer.fontStyle} ${size}px ${layer.fontFamily}`
    const space = /^\s$/.test(text)
    at += text.length
    const last = glyphs[glyphs.length - 1]
    if (run.text && run.font === font && !space && JOINED.test(text) && last.look === look && JOINED.test(last.text)) {
      last.text += text
      last.width = measure(last.text, font).width
      return
    }
    const metrics = measure(text, font)
    let { width } = metrics
    if (space || spacing !== 0) run = { text: '', font, width: 0 }
    else {
      if (run.font !== font) run = { text: '', font, width: 0 }
      const total = measure(run.text + text, font).width
      width = total - run.width
      run = { text: run.text + text, font, width: total }
    }
    const next = letters[index + 1] ?? ''
    glyphs.push({ ...metrics, width, text, font, size, look, order: order + index, space, breaks: space || (text === '-' && next !== '-') || IDEOGRAPH.test(text) || IDEOGRAPH.test(next) })
  })
  return glyphs
}

/** Fills lines word by word; a word wider than the box is broken where it has to be. */
function wrapGlyphs(glyphs: Glyph[], width: number, spacing: number): Glyph[][] {
  if (glyphs.length === 0) return [[]]
  const lines: Glyph[][] = []
  let start = 0
  while (start < glyphs.length) {
    let used = 0
    let breakAt = -1
    let end = start
    for (; end < glyphs.length; end += 1) {
      const glyph = glyphs[end]
      if (!glyph.space && end > start && used + glyph.width > width + 0.01) break
      used += glyph.width + spacing
      if (glyph.breaks) breakAt = end + 1
    }
    if (end < glyphs.length && breakAt > start) end = breakAt
    const line = glyphs.slice(start, end)
    while (line.length > 0 && line[line.length - 1].space && end < glyphs.length) line.pop()
    lines.push(line)
    start = end
    if (end < glyphs.length) while (start < glyphs.length && glyphs[start].space) start += 1
  }
  return lines
}

export function layOutText(layer: LayoutLayer, measure: Measure): TextLayout {
  const text = inCase(layer.text, layer.textCase)
  const spacing = ((layer.letterSpacing ?? 0) / 100) * layer.fontSize
  const lineHeight = layer.lineHeight ?? DEFAULT_LINE_HEIGHT
  const base = measure('M', `${layer.fontStyle} ${layer.fontSize}px ${layer.fontFamily}`)
  const pieces: Piece[] = []
  const lines: TextLine[] = []
  let top = 0
  let offset = 0
  let order = 0
  let word = -1
  let letter = 0

  for (const paragraph of text.split('\n')) {
    const glyphs = glyphsOf(paragraph, offset, order, layer, spacing, measure)
    const turnedAround = RIGHT_TO_LEFT.test(paragraph.trim()[0] ?? '')
    for (const line of wrapGlyphs(glyphs, layer.width, spacing)) {
      const size = line.reduce((largest, glyph) => Math.max(largest, glyph.size), 0) || layer.fontSize
      const height = size * lineHeight
      const width = Math.max(0, line.reduce((total, glyph) => total + glyph.width + spacing, line.length > 0 ? -spacing : 0))
      const x = layer.align === 'left' ? 0 : layer.align === 'right' ? layer.width - width : (layer.width - width) / 2
      // The same baseline Konva uses, for the largest letters of the line.
      const baseline = top + height / 2 + ((base.ascent - base.descent) / 2) * (size / layer.fontSize)
      let pen = 0
      let inWord = false
      for (const glyph of line) {
        if (glyph.space) inWord = false
        else {
          if (!inWord) word += 1
          inWord = true
          const middle = pen + glyph.width / 2
          pieces.push({ text: glyph.text, x: x + (turnedAround ? width - middle : middle), y: baseline, width: glyph.width, ascent: glyph.ascent, descent: glyph.descent, turn: 0, font: glyph.font, size: glyph.size, look: glyph.look, order: glyph.order, letter, word, line: lines.length })
          letter += 1
        }
        pen += glyph.width + spacing
      }
      lines.push({ x, width, top, height })
      top += height
    }
    offset += paragraph.length + 1
    order += graphemes(paragraph).length + 1
  }

  const layout: TextLayout = { pieces, lines, height: Math.max(1, top), circle: null, centers: { letter: [], word: [], line: [] } }
  if (layer.bend) bendLayout(layout, layer.bend)
  for (const by of ['letter', 'word', 'line'] as const) layout.centers[by] = centersOf(pieces, by)
  return layout
}

/** Lays the lines along circles with one middle, the widest line taking up its share of the circle. */
function bendLayout(layout: TextLayout, bend: number): void {
  const { pieces, lines } = layout
  const widest = Math.max(1, ...lines.map(({ width }) => width))
  const left = Math.min(...lines.map(({ x }) => x))
  const middle = left + widest / 2
  const outside = bend > 0
  const angle = (Math.abs(bend) / 100) * Math.PI * 1.94
  const radius = widest / angle
  const center = layout.height / 2
  // Upper lines are further out when the text arches up, further in when it hangs down.
  const radiusAt = (y: number) => Math.max(1, outside ? radius - (y - center) : radius + (y - center))
  let [highest, lowest] = [Infinity, -Infinity]
  for (const piece of pieces) {
    const own = radiusAt(piece.y)
    const turn = (piece.x - middle) / radiusAt(lines[piece.line].top + lines[piece.line].height / 2)
    piece.x = middle + own * Math.sin(turn)
    piece.y = outside ? -own * Math.cos(turn) : own * Math.cos(turn)
    piece.turn = outside ? turn : -turn
    const [sin, cos] = [Math.sin(piece.turn), Math.cos(piece.turn)]
    for (const x of [-piece.width / 2, piece.width / 2]) {
      for (const y of [-piece.ascent, piece.descent]) {
        const corner = piece.y + x * sin + y * cos
        highest = Math.min(highest, corner)
        lowest = Math.max(lowest, corner)
      }
    }
  }
  if (pieces.length === 0) return
  for (const piece of pieces) piece.y -= highest
  layout.circle = { x: middle, y: -highest, outside }
  layout.height = Math.max(1, lowest - highest)
  for (const line of lines) {
    const own = radiusAt(line.top + line.height / 2)
    line.arc = { radius: own, from: (line.x - middle) / own, to: (line.x + line.width - middle) / own }
  }
}

function centersOf(pieces: readonly Piece[], by: TextMotion['by']): { x: number; y: number }[] {
  const boxes: { left: number; right: number; top: number; bottom: number }[] = []
  for (const piece of pieces) {
    const box = (boxes[piece[by]] ??= { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity })
    const up = piece.size * 0.36
    const [x, y] = [piece.x + Math.sin(piece.turn) * up, piece.y - Math.cos(piece.turn) * up]
    box.left = Math.min(box.left, x - piece.width / 2)
    box.right = Math.max(box.right, x + piece.width / 2)
    box.top = Math.min(box.top, y)
    box.bottom = Math.max(box.bottom, y)
  }
  // A line without letters leaves a hole.
  return Array.from(boxes, (box) => (box ? { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 } : { x: 0, y: 0 }))
}

// ---- Movement ----

export interface Pose {
  dx: number
  dy: number
  scale: number
  turn: number
  alpha: number
  /** How far the highlighter has come, 0..1. */
  swept: number
}

export const RESTING: Pose = { dx: 0, dy: 0, scale: 1, turn: 0, alpha: 1, swept: 0 }

const settle = (t: number) => 1 - (1 - t) ** 3
const overshoot = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2
function bounce(t: number): number {
  const [n, d] = [7.5625, 2.75]
  if (t < 1 / d) return n * t * t
  if (t < 2 / d) return n * (t - 1.5 / d) ** 2 + 0.75
  if (t < 2.5 / d) return n * (t - 2.25 / d) ** 2 + 0.9375
  return n * (t - 2.625 / d) ** 2 + 0.984375
}

/** Always the same number between 0 and 1 for the same input. */
function chance(index: number, salt: number): number {
  const value = Math.sin((index + 1) * 127.1 + salt * 311.7) * 43_758.5453
  return value - Math.floor(value)
}

/** When it is the turn of the letter, word or line at a place. */
export function turnOf(order: TextOrder | undefined, index: number, count: number): number {
  if (order === 'backward') return count - 1 - index
  if (order === 'middle') return Math.abs(index - (count - 1) / 2) * 2
  if (order === 'random') {
    const mine = chance(index, 7)
    let before = 0
    for (let other = 0; other < count; other += 1) if (other !== index && chance(other, 7) < mine) before += 1
    return before
  }
  return index
}

/** How far a letter, word or line has come: 0 not there yet, 1 in place. */
export function progressOf(motion: TextMotion, place: number, count: number, played: { since: number; left: number | null }): number {
  const index = turnOf(motion.order, place, count)
  const inside = (value: number) => Math.min(1, Math.max(0, value))
  const arrived = inside((played.since - index * motion.stagger) / motion.frames)
  if (!motion.leave || played.left === null) return arrived
  // The first to come is the first to go, and the last is gone when the layer ends.
  return Math.min(arrived, inside((played.left - (count - 1 - index) * motion.stagger) / motion.frames))
}

export function poseOf(motion: TextMotion, index: number, count: number, played: { since: number; left: number | null }, fontSize: number): Pose {
  const turn = ((played.since - turnOf(motion.order, index, count) * motion.stagger) / motion.frames) * Math.PI * 2
  if (motion.kind === 'wave') return { ...RESTING, dy: -Math.sin(turn) * fontSize * 0.16 }
  if (motion.kind === 'bounce') return { ...RESTING, dy: -Math.abs(Math.sin(turn / 2)) * fontSize * 0.3 }
  if (motion.kind === 'pulse') return { ...RESTING, scale: 1 + 0.12 * Math.sin(turn) }
  if (motion.kind === 'shake') {
    const beat = Math.floor((played.since / motion.frames) * 8)
    const reach = fontSize * 0.07
    return { ...RESTING, dx: (chance(index, beat) - 0.5) * reach, dy: (chance(index, beat + 50) - 0.5) * reach, turn: (chance(index, beat + 90) - 0.5) * 0.14 }
  }

  const t = progressOf(motion, index, count, played)
  const soft = settle(t)
  switch (motion.kind) {
    case 'fade':
      return { ...RESTING, alpha: t }
    case 'rise':
      return { ...RESTING, dy: (1 - soft) * fontSize * 0.7, alpha: t }
    case 'drop':
      return { ...RESTING, dy: (bounce(t) - 1) * fontSize * 1.3, alpha: Math.min(1, t * 4) }
    case 'pop':
      return { ...RESTING, scale: Math.max(0.001, overshoot(t)), alpha: Math.min(1, t * 3) }
    case 'slide':
      return { ...RESTING, dx: (soft - 1) * fontSize * 1.1, alpha: t }
    case 'spin':
      return { ...RESTING, turn: (soft - 1) * Math.PI * 0.6, scale: 0.4 + 0.6 * soft, alpha: Math.min(1, t * 2) }
    case 'stamp':
      return { ...RESTING, scale: 1 + (1 - t) ** 2 * 2.4 - Math.sin(Math.min(1, t) * Math.PI) * 0.06 * t, alpha: Math.min(1, t * 2.5) }
    case 'whip':
      return { ...RESTING, dx: (1 - overshoot(t)) * fontSize * 3.2, turn: (1 - soft) * 0.22, alpha: Math.min(1, t * 3) }
    case 'swing':
      return { ...RESTING, turn: Math.cos(t * Math.PI * 3.5) * (1 - t) ** 1.5 * 0.9, dy: (soft - 1) * fontSize * 0.4, alpha: Math.min(1, t * 5) }
    case 'scatter':
      return { ...RESTING, dx: (chance(index, 1) - 0.5) * fontSize * 7 * (1 - soft), dy: (chance(index, 2) - 0.5) * fontSize * 5 * (1 - soft), turn: (chance(index, 3) - 0.5) * 5 * (1 - soft), scale: 0.5 + 0.5 * soft, alpha: Math.min(1, t * 2) }
    case 'flicker':
      return { ...RESTING, alpha: t >= 1 ? 1 : t <= 0 ? 0 : chance(index, Math.floor(t * 9)) < 0.25 + t * 0.6 ? 0.55 + t * 0.45 : 0.08 }
    case 'marker':
      return { ...RESTING, swept: soft }
  }
}

/** Frames until everything has arrived. */
export const arrivalFrames = (motion: TextMotion, count: number) => Math.ceil(motion.frames + Math.max(0, count - 1) * motion.stagger)
