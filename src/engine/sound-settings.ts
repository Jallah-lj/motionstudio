import { clamp } from '../utils/math'
import { LIMITS } from './types'
import type { SoundEnhance, VolumePoint } from './types'

/** Settings that improve a sound, and volume that changes along the way. Nothing here touches Web Audio. */

export const NO_ENHANCE: SoundEnhance = { clean: 0, voice: false, bass: 0, mid: 0, treble: 0, pitch: 0, level: 0 }

/** Undefined when it changes nothing, so an untouched sound is never processed. */
export function sanitizeEnhance(enhance: SoundEnhance): SoundEnhance | undefined {
  const number = (value: number, limit: number, step = 10) => Math.round(clamp(Number.isFinite(value) ? value : 0, -limit, limit) * step) / step
  const next: SoundEnhance = {
    clean: Math.round(clamp(Number.isFinite(enhance.clean) ? enhance.clean : 0, 0, 100)),
    voice: enhance.voice,
    bass: number(enhance.bass, LIMITS.maxEqGain),
    mid: number(enhance.mid, LIMITS.maxEqGain),
    treble: number(enhance.treble, LIMITS.maxEqGain),
    pitch: number(enhance.pitch, LIMITS.maxPitch),
    level: number(enhance.level, LIMITS.maxLevelGain),
    ...(enhance.effect ? { effect: enhance.effect, effectAmount: Math.round(clamp(Number.isFinite(enhance.effectAmount) ? enhance.effectAmount! : 60, 1, 100)) } : {}),
  }
  return next.effect || (Object.keys(NO_ENHANCE) as (keyof SoundEnhance)[]).some((key) => next[key] !== NO_ENHANCE[key]) ? next : undefined
}

/** Whether the samples themselves change. A different level is only a different volume. */
export function changesSamples(enhance: SoundEnhance | undefined): enhance is SoundEnhance {
  return enhance !== undefined && (enhance.clean > 0 || enhance.voice || enhance.bass !== 0 || enhance.mid !== 0 || enhance.treble !== 0 || enhance.pitch !== 0 || enhance.effect !== undefined)
}

/** In order, one for each moment, or undefined when there are none. */
export function sanitizeLevels(levels: readonly VolumePoint[]): VolumePoint[] | undefined {
  const byTime = new Map(
    levels
      .filter(({ at, volume }) => Number.isFinite(at) && Number.isFinite(volume))
      .map(({ at, volume }) => [Math.round(clamp(at, 0, LIMITS.maxAudioSeconds) * 1000) / 1000, Math.round(clamp(volume, 0, LIMITS.maxVolume) * 1000) / 1000]),
  )
  if (byTime.size === 0) return undefined
  return [...byTime].map(([at, volume]) => ({ at, volume })).sort((a, b) => a.at - b.at).slice(0, LIMITS.volumePointsPerClip)
}

/** The volume at a moment of the sound: a straight line between points, held before the first and after the last. */
export function volumeAt(levels: readonly VolumePoint[], at: number): number {
  if (levels.length === 0) return 1
  if (at <= levels[0].at) return levels[0].volume
  for (let index = 1; index < levels.length; index += 1) {
    const [a, b] = [levels[index - 1], levels[index]]
    if (at <= b.at) return a.volume + ((b.volume - a.volume) * (at - a.at)) / (b.at - a.at)
  }
  return levels[levels.length - 1].volume
}

export interface Stretch {
  from: number
  to: number
}

/** The stretches in which something can be heard, in seconds. Short pauses belong to them. */
export function findSound(samples: Float32Array, sampleRate: number, { threshold = 0.02, pause = 0.35, shortest = 0.08, margin = 0.08 } = {}): Stretch[] {
  const slice = Math.max(1, Math.round(sampleRate * 0.02))
  const found: Stretch[] = []
  for (let start = 0; start < samples.length; start += slice) {
    const end = Math.min(samples.length, start + slice)
    let sum = 0
    for (let i = start; i < end; i += 1) sum += samples[i] * samples[i]
    if (Math.sqrt(sum / (end - start)) < threshold) continue
    const [from, to] = [start / sampleRate, end / sampleRate]
    const last = found[found.length - 1]
    if (last && from - last.to <= pause) last.to = to
    else found.push({ from, to })
  }
  const length = samples.length / sampleRate
  return found.filter(({ from, to }) => to - from >= shortest).map(({ from, to }) => ({ from: Math.max(0, from - margin), to: Math.min(length, to + margin) }))
}

/** A level between the quiet and the loud parts of a recording, so a noisy room doesn't count as speech. */
export function silenceThreshold(samples: Float32Array, sampleRate: number): number {
  const slice = Math.max(1, Math.round(sampleRate * 0.05))
  const levels: number[] = []
  for (let start = 0; start + slice <= samples.length; start += slice) {
    let sum = 0
    for (let i = start; i < start + slice; i += 1) sum += samples[i] * samples[i]
    levels.push(Math.sqrt(sum / slice))
  }
  if (levels.length === 0) return 0.02
  levels.sort((a, b) => a - b)
  const quiet = levels[Math.floor(levels.length * 0.1)]
  const loud = levels[Math.floor(levels.length * 0.95)]
  return clamp(Math.max(quiet * 2.5, loud * 0.12), 0.003, Math.max(0.003, loud * 0.5))
}

/** The pauses between the sounds, long enough to be worth cutting. */
export function pausesBetween(sounds: readonly Stretch[], length: number, shortest = 0.3): Stretch[] {
  const pauses: Stretch[] = []
  let at = 0
  for (const { from, to } of sounds) {
    pauses.push({ from: at, to: from })
    at = to
  }
  pauses.push({ from: at, to: length })
  return pauses.filter(({ from, to }) => to - from >= shortest)
}

/** How loud a sound seems, in decibels: its louder parts count, its pauses don't. */
export function loudnessOf(samples: Float32Array, sampleRate: number): number | null {
  const slice = Math.max(1, Math.round(sampleRate * 0.4))
  const powers: number[] = []
  for (let start = 0; start < samples.length; start += slice) {
    const end = Math.min(samples.length, start + slice)
    let sum = 0
    for (let i = start; i < end; i += 1) sum += samples[i] * samples[i]
    powers.push(sum / (end - start))
  }
  const heard = powers.filter((power) => power > 1e-7)
  if (heard.length === 0) return null
  const average = heard.reduce((sum, power) => sum + power, 0) / heard.length
  // A pause between sentences must not make a voice count as quiet.
  const loud = heard.filter((power) => power > average / 10)
  return 10 * Math.log10(loud.reduce((sum, power) => sum + power, 0) / loud.length)
}

export const TARGET_LOUDNESS = -17

/** Decibels that bring a sound to the usual loudness without its peaks being cut off. */
export function levelFor(samples: Float32Array, sampleRate: number): number | null {
  const loudness = loudnessOf(samples, sampleRate)
  if (loudness === null) return null
  let peak = 0
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
  return clamp(Math.min(TARGET_LOUDNESS - loudness, -1 - 20 * Math.log10(peak)), -LIMITS.maxLevelGain, LIMITS.maxLevelGain)
}

/** Volume points that lower a sound while someone speaks. `speech` is in seconds of the sound itself, in order. */
export function duckUnder(speech: readonly Stretch[], { from, to }: Stretch, low = 0.25, fade = 0.3): VolumePoint[] {
  const merged: Stretch[] = []
  for (const stretch of speech) {
    if (stretch.to <= from || stretch.from >= to) continue
    const last = merged[merged.length - 1]
    // Coming up for less than a second between two sentences only sounds restless.
    if (last && stretch.from - last.to < fade * 2 + 0.6) last.to = Math.max(last.to, stretch.to)
    else merged.push({ ...stretch })
  }
  return merged.flatMap((stretch) => [
    ...(stretch.from - fade > from ? [{ at: stretch.from - fade, volume: 1 }] : []),
    { at: Math.max(from, stretch.from), volume: low },
    { at: Math.min(to, stretch.to), volume: low },
    ...(stretch.to + fade < to ? [{ at: stretch.to + fade, volume: 1 }] : []),
  ])
}
