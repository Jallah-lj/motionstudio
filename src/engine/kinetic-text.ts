import { createId } from '../utils/id'
import { inCase } from './text-format'
import type { Project, Scene, TextLayer, TextMotion, TextMotionKind } from './types'

/** Turns a text into a sequence of large moving words. The result is ordinary text layers, so every word can still be changed. */

export const KINETIC_STYLES = [
  { id: 'punch', label: 'Punch', hint: 'A few big words at a time' },
  { id: 'stack', label: 'Stack', hint: 'Lines pile up into a poster' },
  { id: 'glide', label: 'Glide', hint: 'Calm and easy to read' },
] as const
export type KineticStyle = (typeof KINETIC_STYLES)[number]['id']

export interface KineticOptions {
  style: KineticStyle
  canvas: Pick<Project, 'width' | 'height' | 'fps'>
  /** First frame. */
  from: number
  /** Beats to come in on, in frames. */
  beats: readonly number[]
  /** Width of a text at a font size of 1. */
  measure: (text: string) => number
}

const LIMIT: Record<KineticStyle, { words: number; letters: number }> = { punch: { words: 3, letters: 15 }, stack: { words: 3, letters: 16 }, glide: { words: 6, letters: 28 } }
const LINES_PER_PAGE = 4

/** Groups of words that belong together: never across the end of a sentence, and with no lonely little word at the end. */
export function splitPhrases(text: string, limit: { words: number; letters: number }): string[] {
  const phrases: string[] = []
  for (const part of text.split(/\n+|(?<=[.!?…:;,])\s+/)) {
    let line: string[] = []
    const close = () => {
      if (line.length > 0) phrases.push(line.join(' '))
      line = []
    }
    for (const word of part.trim().split(/\s+/).filter(Boolean)) {
      if (line.length > 0 && (line.length >= limit.words || [...line, word].join(' ').length > limit.letters)) close()
      line.push(word)
    }
    const last = line.join(' ')
    if (line.length === 1 && last.length <= 3 && phrases.length > 0 && part.trim() !== last) {
      phrases[phrases.length - 1] += ` ${last}`
      line = []
    }
    close()
  }
  return phrases
}

/** Frames at which each phrase comes in, and the end: long enough to read, on a beat where there is one near. */
export function phraseTimes(phrases: readonly string[], from: number, fps: number, beats: readonly number[], calm = 1): number[] {
  const times = [from]
  phrases.forEach((phrase) => {
    const last = times[times.length - 1]
    const length = Math.max(0.55, 0.3 + phrase.length * 0.042) * calm * fps
    const wanted = last + length
    const near = beats.filter((beat) => beat >= last + length * 0.7 && beat <= last + length * 1.6)
    times.push(Math.round(near.reduce((best, beat) => (Math.abs(beat - wanted) < Math.abs(best - wanted) ? beat : best), near[0] ?? wanted)))
  })
  // The last words stay a little longer.
  times[times.length - 1] += Math.round(fps * 0.6)
  return times
}

/** A colour that stands out beside the text's own. */
const accentFor = (fill: string) => {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(fill.slice(at, at + 2), 16) || 0)
  return red * 0.299 + green * 0.587 + blue * 0.114 > 140 ? '#ffc933' : '#c4501b'
}

const PUNCHES: { kind: TextMotionKind; by: TextMotion['by'] }[] = [
  { kind: 'stamp', by: 'word' },
  { kind: 'whip', by: 'word' },
  { kind: 'pop', by: 'letter' },
  { kind: 'scatter', by: 'letter' },
]

export function makeKinetic(source: TextLayer, { style, canvas, from, beats, measure }: KineticOptions): TextLayer[] {
  const { width, height, fps } = canvas
  const loud = style !== 'glide'
  const phrases = splitPhrases(source.text, LIMIT[style]).map((phrase) => (loud ? inCase(phrase, 'upper') : phrase))
  if (phrases.length === 0) return []
  const times = phraseTimes(phrases, from, fps, beats, style === 'glide' ? 1.45 : 1)
  const groupId = phrases.length > 1 ? createId() : null
  const accent = accentFor(source.fill)
  const strongest = phrases.reduce((best, phrase, index) => (phrase.length > phrases[best].length ? index : best), 0)
  const motion = (kind: TextMotionKind, by: TextMotion['by'], seconds: number, apart: number, leave: boolean): TextMotion => ({ kind, by, frames: Math.max(3, Math.round(seconds * fps)), stagger: Math.max(0.5, Math.round(apart * fps * 10) / 10), color: accent, leave })
  const make = (index: number, fontSize: number, y: number, until: number, moving: TextMotion): TextLayer => ({
    ...source,
    id: createId(),
    name: phrases[index],
    text: phrases[index],
    groupId,
    fontSize: Math.round(fontSize),
    // Wide enough never to break the line.
    width: Math.round(width * 0.98),
    height: Math.ceil(fontSize * 1.2),
    x: Math.round(width * 0.01),
    y: Math.round(y),
    rotation: 0,
    scale: 1,
    pivot: 'center',
    align: 'center',
    fontStyle: loud ? 'bold' : source.fontStyle,
    fill: loud && phrases.length > 1 && (phrases[index].includes('!') || index === strongest || index % 5 === 4) ? accent : source.fill,
    gradient: null,
    lineHeight: undefined,
    textCase: undefined,
    bend: undefined,
    spans: undefined,
    box: undefined,
    reveal: 1,
    animation: { tracks: {} },
    enter: null,
    exit: null,
    inFrame: times[index],
    outFrame: until,
    motion: moving,
  })
  const sizeFor = (phrase: string, share: number, most: number) => Math.min((width * share) / Math.max(0.1, measure(phrase)), height * most)

  if (style === 'stack') {
    const layers: TextLayer[] = []
    for (let page = 0; page < phrases.length; page += LINES_PER_PAGE) {
      const lines = phrases.slice(page, page + LINES_PER_PAGE)
      const sizes = lines.map((line) => sizeFor(line, 0.8, 0.2))
      const total = sizes.reduce((sum, size) => sum + size * 1.02, 0)
      const until = times[page + lines.length]
      let y = (height - total) / 2
      lines.forEach((_, line) => {
        // The letters sit in the middle of a box a little taller than the line.
        layers.push(make(page + line, sizes[line], y - sizes[line] * 0.09, until, line % 2 === 0 ? motion('whip', 'word', 0.34, 0.06, true) : motion('rise', 'letter', 0.3, 0.015, true)))
        y += sizes[line] * 1.02
      })
    }
    return layers
  }
  return phrases.map((phrase, index) => {
    const size = style === 'punch' ? sizeFor(phrase, 0.84, 0.3) : sizeFor(phrase, 0.78, 0.13)
    const { kind, by } = PUNCHES[index % PUNCHES.length]
    return make(index, size, (height - size * 1.2) / 2, times[index + 1], style === 'punch' ? motion(kind, by, kind === 'scatter' ? 0.4 : 0.26, by === 'word' ? 0.09 : 0.02, false) : motion('rise', 'word', 0.55, 0.07, true))
  })
}

/** Puts the words where the text was, and makes the scene longer if they need it. */
export function replaceWithKinetic(scene: Scene, id: string, words: readonly TextLayer[]): Scene {
  const source = scene.layers.find((layer) => layer.id === id)
  if (!source || words.length === 0) return scene
  const layers = scene.layers.flatMap((layer) => {
    if (layer.id === id) return words.map((word, index) => ({ ...word, zIndex: source.zIndex + index }))
    return [layer.zIndex > source.zIndex ? { ...layer, zIndex: layer.zIndex + words.length - 1 } : layer]
  })
  return { ...scene, layers, durationFrames: Math.max(scene.durationFrames, ...words.map((word) => word.outFrame ?? 0)) }
}
