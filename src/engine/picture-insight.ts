import { clamp } from '../utils/math'

/** Judges pictures for the automatic edit: what is blurred, what is nearly the same, where the subject is, and which part of a clip is best. */

export interface Insight {
  /** Strength of fine edges. Only useful in comparison with other pictures. */
  sharpness: number
  /** Average brightness, 0..1. */
  light: number
  /** Middle of what draws the eye, in shares of the picture. */
  focus: { x: number; y: number }
  /** A tiny picture, to compare with others. */
  print: number[]
}
export interface Moment {
  /** Seconds from the start of the clip. */
  at: number
  score: number
}

const PRINT = 8

export function insightOf(rgba: Uint8ClampedArray, width: number, height: number): Insight {
  const gray = new Float32Array(width * height)
  const print = new Array<number>(PRINT * PRINT * 3).fill(0)
  const counts = new Array<number>(PRINT * PRINT).fill(0)
  let light = 0
  for (let y = 0, index = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1, index += 1) {
      const at = index * 4
      gray[index] = rgba[at] * 0.299 + rgba[at + 1] * 0.587 + rgba[at + 2] * 0.114
      light += gray[index]
      const cell = Math.floor((y * PRINT) / height) * PRINT + Math.floor((x * PRINT) / width)
      counts[cell] += 1
      for (let channel = 0; channel < 3; channel += 1) print[cell * 3 + channel] += rgba[at + channel]
    }
  let sum = 0
  let squares = 0
  let samples = 0
  let [weight, fx, fy] = [0, 0, 0]
  for (let y = 1; y < height - 1; y += 1)
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x
      const bend = 4 * gray[index] - gray[index - 1] - gray[index + 1] - gray[index - width] - gray[index + width]
      sum += bend
      squares += bend * bend
      samples += 1
      const edge = Math.abs(gray[index + 1] - gray[index - 1]) + Math.abs(gray[index + width] - gray[index - width])
      const [red, green, blue] = [rgba[index * 4], rgba[index * 4 + 1], rgba[index * 4 + 2]]
      // Skin of any tone is redder than it is blue, within narrow limits.
      const total = red + green + blue + 1
      const skin = red > 50 && red / total > 0.36 && red / total < 0.5 && green / total > 0.27 && green / total < 0.36 ? 1 : 0
      const vivid = (Math.max(red, green, blue) - Math.min(red, green, blue)) / 255
      // People put their subject near the middle more often than not.
      const away = Math.hypot(x / width - 0.5, y / height - 0.46)
      const pull = (edge / 160 + skin * 0.5 + vivid * 0.25) ** 2 * Math.exp(-away * away * 5)
      weight += pull
      fx += (pull * x) / width
      fy += (pull * y) / height
    }
  const mean = samples > 0 ? sum / samples : 0
  return {
    sharpness: samples > 0 ? squares / samples - mean * mean : 0,
    light: light / Math.max(1, gray.length) / 255,
    focus: weight > samples * 1e-4 ? { x: fx / weight, y: fy / weight } : { x: 0.5, y: 0.5 },
    print: print.map((value, index) => value / Math.max(1, counts[Math.floor(index / 3)])),
  }
}

/** 0 for the same picture; pictures taken right after each other stay below about 12. */
export function difference(a: Insight, b: Insight): number {
  return a.print.reduce((sum, value, index) => sum + Math.abs(value - b.print[index]), 0) / a.print.length
}

const ALIKE = 9
export type LeftOut = 'blurred' | 'dark' | 'copy'

/** Which pictures to leave out, and why. At least half of them, and three, always stay. */
export function judge(pictures: readonly (Insight | null)[]): (LeftOut | null)[] {
  const known = pictures.filter((picture) => picture !== null)
  const middle = [...known].sort((a, b) => a.sharpness - b.sharpness)[Math.floor(known.length / 2)]?.sharpness ?? 0
  const verdicts = pictures.map((picture, index): { reason: LeftOut; badness: number } | null => {
    if (!picture) return null
    // Of pictures that are nearly the same, the sharpest one stays.
    const twin = pictures.findIndex((other, at) => at !== index && other !== null && difference(picture, other) < ALIKE && (other.sharpness > picture.sharpness || (other.sharpness === picture.sharpness && at < index)))
    if (twin >= 0) return { reason: 'copy', badness: 3 }
    if (picture.light < 0.045) return { reason: 'dark', badness: 2 }
    if (picture.sharpness < middle * 0.12 && picture.sharpness < 60) return { reason: 'blurred', badness: 1 + (1 - picture.sharpness / Math.max(1, middle)) }
    return null
  })
  const most = Math.max(0, pictures.length - Math.max(3, Math.ceil(pictures.length / 2)))
  const out = new Set(verdicts.flatMap((verdict, index) => (verdict ? [{ index, badness: verdict.badness }] : [])).sort((a, b) => b.badness - a.badness).slice(0, most).map(({ index }) => index))
  return verdicts.map((verdict, index) => (verdict && out.has(index) ? verdict.reason : null))
}

/** How good each sampled moment of a clip is: sharp, bright enough, and with something going on, but no wild shaking. */
export function rateMoments(samples: readonly { at: number; insight: Insight }[]): Moment[] {
  const sharpest = Math.max(1e-6, ...samples.map(({ insight }) => insight.sharpness))
  return samples.map(({ at, insight }, index) => {
    const before = samples[index - 1]
    const change = before ? difference(insight, before.insight) : samples[1] ? difference(insight, samples[1].insight) : 0
    const lively = change < 25 ? change / 25 : Math.max(0, 1 - (change - 25) / 40)
    const bright = clamp(insight.light / 0.18, 0, 1) * clamp((1 - insight.light) / 0.08, 0, 1)
    return { at, score: (0.55 * Math.sqrt(insight.sharpness / sharpest) + 0.45 * lively) * bright }
  })
}

/** Starts of the `count` best parts of a clip, in the order they were filmed. They only overlap when the clip is too short. */
export function bestParts(moments: readonly Moment[], total: number, length: number, count: number): number[] {
  const last = Math.max(0, total - length)
  const steps = Math.max(1, Math.min(200, Math.round(last / 0.1)))
  const starts = Array.from({ length: steps + 1 }, (_, index) => (last * index) / steps).map((start) => {
    const inside = moments.filter(({ at }) => at >= start && at <= start + length)
    const near = inside.length > 0 ? inside : [moments.reduce((best, moment) => (Math.abs(moment.at - start - length / 2) < Math.abs(best.at - start - length / 2) ? moment : best), moments[0])]
    // The first and last instants of a clip are mostly the hand on the button.
    const edge = last > 0.6 && (start < 0.25 || start > last - 0.25) ? 0.06 : 0
    return { start, score: near.reduce((sum, { score }) => sum + score, 0) / near.length - edge }
  })
  const chosen: number[] = []
  const apart = Math.min(length, last / Math.max(1, count))
  while (chosen.length < count) {
    const free = starts.filter(({ start }) => chosen.every((other) => Math.abs(other - start) >= apart * 0.98))
    const from = free.length > 0 ? free : starts
    chosen.push(from.reduce((best, candidate) => (candidate.score > best.score + 1e-9 ? candidate : best), from[0]).start)
  }
  return chosen.sort((a, b) => a - b)
}
