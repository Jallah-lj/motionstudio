import type { SpokenWord } from './captions'
import { createCaptionLayer, captionLength, wordsToCaptions } from './captions'
import { createLayerTransition, setLayerTransition } from './layer-transitions'
import { PHOTO_SLOT } from './photo-slot'
import { slot } from './pro/parts'
import { camera } from './production'
import { createProject } from './project-factory'
import type { CaptionCue, CaptionStyle, Layer, Project } from './types'
import { LIMITS } from './types'

/** From written words to spoken ones: sentences, when each word is said, and a whole video laid out from a script. */

/** The voice reads best in pieces no longer than this. */
const LONGEST = 180
const SHORTEST = 24

/** Sentences short enough to be read at once. An empty line always begins a new one. */
export function sentencesOf(text: string, longest = LONGEST): string[] {
  const result: string[] = []
  for (const part of text.replace(/\r/g, '').split(/\n\s*\n/)) {
    // A point inside a number or a name, such as 3.5 or motionstudioapp.com, ends nothing.
    const pieces = part.replace(/\s+/g, ' ').trim().match(/.+?[.!?…。！？]+["'”’)]*(?=\s|$)|.+$/g) ?? []
    let open = ''
    for (const piece of pieces) {
      const joined = `${open} ${piece.trim()}`.trim()
      // Very short ones, such as "Hi." or "Dr.", go along with what follows.
      if (open && (open.length >= SHORTEST || joined.length > longest)) {
        result.push(...shorten(open, longest))
        open = piece.trim()
      } else open = joined
    }
    if (open) result.push(...shorten(open, longest))
  }
  return result
}

/** Cuts a long sentence at a comma where there is one, else between words. */
function shorten(text: string, longest: number): string[] {
  if (text.length <= longest) return [text]
  const reach = text.slice(0, longest)
  const comma = Math.max(reach.lastIndexOf(', '), reach.lastIndexOf('; '), reach.lastIndexOf(': '))
  const at = comma > longest * 0.4 ? comma + 1 : reach.lastIndexOf(' ') > 0 ? reach.lastIndexOf(' ') : longest
  return [text.slice(0, at).trim(), ...shorten(text.slice(at).trim(), longest)]
}

/** When each word is said, judged by its length. Commas and points take a breath. */
export function spokenWords(text: string, start: number, seconds: number): SpokenWord[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const weights = words.map((word) => word.length + 2 + (/[,;:]$/.test(word) ? 3 : /[.!?…]$/.test(word) ? 4 : 0))
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  let at = start
  return words.map((word, index) => {
    const from = at
    at += (weights[index] / total) * seconds
    return { text: ` ${word}`, start: from, end: at }
  })
}

/** How long it takes to read a text, for a video without a voice. */
export const readingSeconds = (text: string): number => Math.max(2, Math.round((text.length / 14) * 10) / 10)

export interface ScriptShot {
  text: string
  /** How long its words take. */
  seconds: number
}

/** Silence between two sentences. */
export const BREATH = 0.35

/** A video with a place for a picture and its captions for every sentence. `starts` says when each is spoken, in seconds. */
export function buildScriptVideo({ title, shots, width, height, fps, style, captions }: { title: string; shots: readonly ScriptShot[]; width: number; height: number; fps: number; captions: boolean; style: CaptionStyle | null }): { project: Project; starts: number[] } {
  const starts: number[] = []
  const words: SpokenWord[] = []
  const cuts = [0]
  let at = 0.3
  for (const { text, seconds } of shots) {
    starts.push(at)
    words.push(...spokenWords(text, at, seconds))
    at += seconds + BREATH
    cuts.push(Math.round((at - BREATH / 2) * fps))
  }
  const durationFrames = Math.min(LIMITS.maxDurationFrames, Math.round((at + 0.5) * fps))
  cuts[cuts.length - 1] = durationFrames
  const stage = { width, height, fps, durationFrames }
  const SIZES = ['wide', 'medium', 'close', 'move', 'detail'] as const
  let pictures: Layer[] = shots.map(({ text }, index) => ({
    ...camera({ ...slot(text.slice(0, LIMITS.nameLength), 0, 0, width, height), inFrame: cuts[index], outFrame: cuts[index + 1] }, SIZES[index % SIZES.length], index, width, cuts[index], cuts[index + 1]),
    zIndex: -index,
  }))
  for (const { id } of pictures.slice(1)) pictures = setLayerTransition(pictures, id, 'enter', { ...createLayerTransition('crossfade', 'enter', stage, true), frames: Math.round(fps * 0.4) }, stage)
  const cues = wordsToCaptions(words, fps, captionLength(stage, height > width))
  const layers = [...pictures.sort((a, b) => a.zIndex - b.zIndex), ...(captions && cues.length > 0 ? [createCaptionLayer(stage, cues, style)] : [])]
  const project = createProject({ name: title, ...stage, background: '#000000' })
  return { starts, project: { ...project, assets: [PHOTO_SLOT], scenes: [{ ...project.scenes[0], layers: layers.map((layer, zIndex) => ({ ...layer, zIndex })) }] } }
}

// ---- Captions as words ----

export interface TranscriptWord {
  text: string
  /** Scene frames. */
  from: number
  to: number
  cue: number
  /** Says nothing: um, uh, er. */
  filler: boolean
}

const FILLER = /^["'(]*(?:u+h+m*|u+m+|e+r+m*|e+h+m+|h+m+|m+h*m+|a+h+m*)["'.,…!?)-]*$/i

/** Every word of the captions with the time in which it is said. */
export function transcriptOf(cues: readonly CaptionCue[]): TranscriptWord[] {
  return cues.flatMap((cue, index) => {
    const tokens = cue.text.split(/\s+/).filter(Boolean)
    const moments = cue.words?.length === tokens.length ? cue.words : spokenWords(cue.text, cue.start, cue.end - cue.start).map(({ start }) => Math.round(start))
    return tokens.map((text, position) => ({ text, from: moments[position], to: Math.max(moments[position], moments[position + 1] ?? cue.end), cue: index, filler: FILLER.test(text) }))
  })
}

/** Silences between the words that last at least this many frames. A little of each stays, so that nobody runs out of breath. */
export function quietBetween(words: readonly TranscriptWord[], least: number, keep: number): { from: number; to: number; before: number }[] {
  return words.flatMap((word, index) => {
    const last = words[index - 1]
    if (!last || word.from - last.to < least) return []
    return [{ from: last.to + Math.round(keep / 2), to: word.from - Math.round(keep / 2), before: index }]
  })
}

/** Captions read aloud sound better as sentences than line by line. */
export function spokenGroups(cues: readonly CaptionCue[], fps: number): { text: string; start: number }[] {
  const groups: { text: string; start: number; end: number }[] = []
  for (const { text, start, end } of cues) {
    const last = groups.at(-1)
    if (last && start - last.end < fps * 0.4 && !/[.!?…]["'”’)]*$/.test(last.text) && last.text.length + text.length < LONGEST) {
      last.text += ` ${text}`
      last.end = end
    } else groups.push({ text, start, end })
  }
  return groups
}

/** Lines that belong to one sentence. A translator needs the whole of it. */
export function sentenceGroups(cues: readonly CaptionCue[], longestGap: number): CaptionCue[][] {
  const groups: CaptionCue[][] = []
  for (const cue of cues) {
    const last = groups.at(-1)
    const before = last?.at(-1)
    if (last && before && cue.start - before.end < longestGap && !/[.!?…。！？]["'”’)]*$/.test(before.text) && last.reduce((sum, { text }) => sum + text.length, 0) < 300) last.push(cue)
    else groups.push([cue])
  }
  return groups
}

/** Spreads a translated sentence over the lines of the first one, each as long as its share of the text. */
export function spreadOver(text: string, cues: readonly CaptionCue[]): CaptionCue[] {
  // Chinese, Japanese and Thai have no spaces between words.
  const spaced = /\s/.test(text.trim()) || !/[\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff]/.test(text)
  const pieces = spaced ? text.trim().split(/\s+/) : Array.from(text.trim())
  const total = cues.reduce((sum, cue) => sum + cue.text.length, 0)
  const letters = pieces.reduce((sum, piece) => sum + piece.length, 0)
  const lines: string[][] = cues.map(() => [])
  const ends = cues.map((_, index) => cues.slice(0, index + 1).reduce((sum, cue) => sum + cue.text.length, 0) / total)
  let at = 0
  for (const piece of pieces) {
    const middle = (at + piece.length / 2) / letters
    lines[Math.max(0, ends.findIndex((end) => middle <= end + 1e-9))].push(piece)
    at += piece.length
  }
  return cues.flatMap(({ start, end }, index) => (lines[index].length > 0 ? [{ start, end, text: lines[index].join(spaced ? ' ' : '') }] : []))
}
