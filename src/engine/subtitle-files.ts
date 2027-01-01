import { LIMITS } from './types'
import type { CaptionCue } from './types'

/** Subtitles as the files that YouTube, TV stations and other editors read. */

const two = (value: number, digits = 2) => String(value).padStart(digits, '0')

function stamp(frame: number, fps: number, mark: ',' | '.'): string {
  const ms = Math.round((frame / fps) * 1000)
  return `${two(Math.floor(ms / 3_600_000))}:${two(Math.floor(ms / 60_000) % 60)}:${two(Math.floor(ms / 1000) % 60)}${mark}${two(ms % 1000, 3)}`
}

export function toSrt(cues: readonly CaptionCue[], fps: number): string {
  return cues.map(({ start, end, text }, index) => `${index + 1}\r\n${stamp(start, fps, ',')} --> ${stamp(end, fps, ',')}\r\n${text}\r\n`).join('\r\n')
}

export function toVtt(cues: readonly CaptionCue[], fps: number): string {
  return `WEBVTT\n\n${cues.map(({ start, end, text }) => `${stamp(start, fps, '.')} --> ${stamp(end, fps, '.')}\n${text}\n`).join('\n')}`
}

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})/
const TIMES = new RegExp(`${TIME.source}\\s*-->\\s*${TIME.source}`)

/** Reads SRT and WebVTT. Lines it cannot make sense of are left out. */
export function readSubtitles(source: string, fps: number): CaptionCue[] {
  const cues: CaptionCue[] = []
  for (const block of source.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const lines = block.split('\n')
    const at = lines.findIndex((line) => TIMES.test(line))
    if (at < 0) continue
    const [, ...parts] = TIMES.exec(lines[at])!
    const moment = ([h = '0', m, s, ms]: string[]) => Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(ms.padEnd(3, '0')) / 1000
    const [start, end] = [moment(parts.slice(0, 4)), moment(parts.slice(4))].map((seconds) => Math.round(seconds * fps))
    const text = lines.slice(at + 1).join('\n').replace(/<[^>]*>|\{\\[^}]*\}/g, '').trim().slice(0, LIMITS.captionLength)
    if (text && end > start && end <= LIMITS.maxDurationFrames) cues.push({ start, end, text })
  }
  return cues.sort((a, b) => a.start - b.start).slice(0, LIMITS.captionsPerLayer)
}
