import { createLayer } from './project-factory'
import { captionBoxHeight } from './layer-looks'
import type { CaptionCue, CaptionMotion, CaptionStyle, Project, TextLayer } from './types'

/** Turning recognised words into captions that are comfortable to read. */

export interface SpokenWord {
  text: string
  /** Seconds from the start of the scene. */
  start: number
  end: number
}

/** A pause this long starts a new caption. */
const PAUSE_SECONDS = 0.7
const MAX_CAPTION_SECONDS = 4
/** Very short captions stay up a little longer when nothing follows. */
const MIN_CAPTION_SECONDS = 0.8

/** Characters, counting those of Chinese, Japanese and Korean as two because they are twice as wide. */
function textWidth(text: string): number {
  const trimmed = text.trim()
  return trimmed.length + (trimmed.match(/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/g)?.length ?? 0)
}

export function wordsToCaptions(words: readonly SpokenWord[], fps: number, maxLength: number): CaptionCue[] {
  const groups: SpokenWord[][] = []
  for (const word of words) {
    // Descriptions of noises, such as [Music] or ♪, are not speech.
    if (/^[\s[(♪*]*[\])♪*]*$/.test(word.text) || /^\s*[[(♪]/.test(word.text)) continue
    const group = groups.at(-1)
    const last = group?.at(-1)
    const length = group ? group.reduce((total, item) => total + textWidth(item.text) + 1, 0) : 0
    const joins =
      group && last && word.start - last.end < PAUSE_SECONDS && length + textWidth(word.text) <= maxLength && word.end - group[0].start <= MAX_CAPTION_SECONDS && !/[.!?…。？！]$/.test(last.text.trim())
    if (joins) group.push(word)
    else groups.push([word])
  }
  return groups.map((group, index) => {
    const start = group[0].start
    const next = groups[index + 1]?.[0].start ?? Infinity
    const end = Math.min(next, Math.max(group.at(-1)!.end, start + MIN_CAPTION_SECONDS))
    const startFrame = Math.round(start * fps)
    // Languages without spaces come as pieces that already belong together.
    const text = group.map((word) => word.text).join('').trim().replace(/\s+/g, ' ')
    // A piece without a space in front belongs to the word before it.
    const words = group.filter((word, position) => position === 0 || /^\s/.test(word.text)).map((word) => Math.round(word.start * fps))
    return { start: startFrame, end: Math.max(startFrame + 1, Math.round(end * fps)), text, words }
  })
}

/** Characters that fit on two lines (the box has room for a third) of the caption layer below. */
export function captionLength(canvas: Pick<Project, 'width' | 'height'>, short = false): number {
  // Three or four words, which is easy to follow while they light up.
  if (short) return 22
  return canvas.width >= canvas.height ? 64 : 40
}

export function createCaptionLayer(canvas: Pick<Project, 'width' | 'height'>, captions: CaptionCue[], captionStyle: CaptionStyle | null = null): TextLayer {
  const fontSize = Math.max(12, Math.round(Math.min(canvas.width, canvas.height) * (captionStyle ? 0.07 : 0.055)))
  const width = Math.round(canvas.width * 0.86)
  const height = captionBoxHeight(fontSize)
  const layer = createLayer('text', { name: 'Captions', x: Math.round((canvas.width - width) / 2), y: Math.round(canvas.height * 0.93 - height), width, height, fill: '#ffffff' }) as TextLayer
  return { ...layer, text: 'Captions', fontSize, fontStyle: 'bold', align: 'center', strokeWidth: Math.max(2, Math.round(fontSize / 12)), captions, captionStyle }
}

export const CAPTION_MOTION_LABELS: readonly [CaptionMotion, string][] = [
  ['color', 'Changes colour'],
  ['box', 'In a box'],
  ['pop', 'Grows'],
  ['build', 'Words appear'],
  ['single', 'One at a time'],
]
