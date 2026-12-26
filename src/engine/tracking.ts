import { createId } from '../utils/id'
import { roundTo } from '../utils/math'
import type { Keyframe } from './types'

/** Finds one thing again and again in the pictures of a video. Works on brightness only, so colours changing with the light do no harm. */

export interface Gray {
  width: number
  height: number
  data: Uint8ClampedArray
}
export interface TrackBox {
  /** Middle of the box, in pixels of the picture. */
  x: number
  y: number
  width: number
  height: number
}
export interface TrackStep {
  x: number
  y: number
  /** Size against the first box. */
  scale: number
  /** 1 is a perfect match, 0 none at all. */
  score: number
}

/** Samples along the longer side of a box. */
const DETAIL = 22
/** Below this the thing is taken to be gone. */
export const LOST = 0.45

export function grayOf(rgba: Uint8ClampedArray, width: number, height: number): Gray {
  const data = new Uint8ClampedArray(width * height)
  for (let index = 0, at = 0; index < data.length; index += 1, at += 4) data[index] = rgba[at] * 0.299 + rgba[at + 1] * 0.587 + rgba[at + 2] * 0.114
  return { width, height, data }
}

function pixel({ width, height, data }: Gray, x: number, y: number): number {
  const cx = Math.min(width - 1.001, Math.max(0, x))
  const cy = Math.min(height - 1.001, Math.max(0, y))
  const [left, top] = [Math.floor(cx), Math.floor(cy)]
  const [fx, fy] = [cx - left, cy - top]
  const at = top * width + left
  return (data[at] * (1 - fx) + data[at + 1] * fx) * (1 - fy) + (data[at + width] * (1 - fx) + data[at + width + 1] * fx) * fy
}

/** Brightness without its average and strength, so that brighter or darker frames still match. */
function level(patch: Float32Array): Float32Array {
  let sum = 0
  for (const value of patch) sum += value
  const mean = sum / patch.length
  let power = 0
  for (let index = 0; index < patch.length; index += 1) {
    patch[index] -= mean
    power += patch[index] * patch[index]
  }
  // Without any detail nothing can be recognised.
  const strength = Math.sqrt(power)
  if (strength < patch.length ** 0.5 * 1.5) return patch.fill(0)
  for (let index = 0; index < patch.length; index += 1) patch[index] /= strength
  return patch
}

const likeness = (a: Float32Array, b: Float32Array) => {
  let sum = 0
  for (let index = 0; index < a.length; index += 1) sum += a[index] * b[index]
  return sum
}

export class BoxTracker {
  private readonly columns: number
  private readonly rows: number
  private readonly first: Float32Array
  private recent: Float32Array
  private now: TrackStep
  private speed = { x: 0, y: 0 }
  /** Pictures in a row in which it was not seen. */
  private missed = 0
  private readonly box: TrackBox
  private readonly scratch: Float32Array

  constructor(picture: Gray, box: TrackBox) {
    const longest = Math.max(box.width, box.height)
    this.box = box
    this.columns = Math.max(8, Math.min(DETAIL, Math.round((box.width / longest) * DETAIL)))
    this.rows = Math.max(8, Math.min(DETAIL, Math.round((box.height / longest) * DETAIL)))
    this.scratch = new Float32Array(this.columns * this.rows)
    this.now = { x: box.x, y: box.y, scale: 1, score: 1 }
    this.first = this.patch(picture, box.x, box.y, 1).slice()
    this.recent = this.first
  }

  /** Whether there is anything to hold on to: a plain wall can't be followed. */
  get hasDetail(): boolean {
    return this.first.some((value) => value !== 0)
  }

  private patch(picture: Gray, x: number, y: number, scale: number): Float32Array {
    const [stepX, stepY] = [(this.box.width * scale) / this.columns, (this.box.height * scale) / this.rows]
    const [left, top] = [x - ((this.columns - 1) / 2) * stepX, y - ((this.rows - 1) / 2) * stepY]
    let index = 0
    for (let row = 0; row < this.rows; row += 1) for (let column = 0; column < this.columns; column += 1) this.scratch[index++] = pixel(picture, left + column * stepX, top + row * stepY)
    return level(this.scratch)
  }

  private rate(picture: Gray, x: number, y: number, scale: number, against: Float32Array): number {
    // Mostly outside the picture there is only the edge, repeated.
    if (x < 0 || y < 0 || x > picture.width || y > picture.height) return -1
    return likeness(this.patch(picture, x, y, scale), against)
  }

  /** The best place around a point, looking every `step` pixels as far as `reach`. */
  private search(picture: Gray, around: TrackStep, reach: number, step: number, against: Float32Array): TrackStep {
    let best: TrackStep = { ...around, score: -1 }
    for (let dy = -reach; dy <= reach + 1e-6; dy += step)
      for (let dx = -reach; dx <= reach + 1e-6; dx += step) {
        // Between equally good places, the nearest one.
        const score = this.rate(picture, around.x + dx, around.y + dy, around.scale, against) - (Math.hypot(dx, dy) / (reach + 1)) * 0.02
        if (score > best.score) best = { x: around.x + dx, y: around.y + dy, scale: around.scale, score }
      }
    return best
  }

  step(picture: Gray): TrackStep {
    const size = Math.max(this.box.width, this.box.height) * this.now.scale
    // After a cut, a stutter or something in front of it, it may be anywhere, so the search widens.
    const reach = Math.min(Math.max(12, size * 0.6), Math.max(picture.width, picture.height) * 0.2) * (1 + this.missed)
    const coarse = Math.max(1, Math.min(4, Math.min(this.box.width, this.box.height) / 10))
    const guess = { ...this.now, x: this.now.x + this.speed.x, y: this.now.y + this.speed.y }
    let best = this.search(picture, guess, reach, coarse, this.recent)
    // Not there: once more at once, further out.
    if (best.score < LOST) best = this.search(picture, guess, reach * 2.5, coarse, this.missed > 0 ? this.first : this.recent)
    best = this.search(picture, best, coarse, coarse / 3, this.recent)
    for (const factor of [0.96, 0.98, 1.02, 1.04]) {
      const scale = Math.min(6, Math.max(0.15, this.now.scale * factor))
      const tried = this.search(picture, { ...best, scale }, coarse / 2, coarse / 2, this.recent)
      // A clear gain only, as sizes otherwise drift.
      if (tried.score > best.score + 0.004) best = tried
    }
    // Small mistakes add up when only ever comparing with the last picture, so it is held against the first one too.
    const anchored = this.search(picture, best, 1.5, 0.5, this.first)
    if (anchored.score > 0.75) best = { ...anchored, score: Math.max(anchored.score, best.score) }
    best = this.refine(picture, best, anchored.score > 0.75 ? this.first : this.recent)
    const lost = best.score < LOST
    // A jump says nothing about where it goes next.
    const jumped = this.missed > 0 || Math.hypot(best.x - guess.x, best.y - guess.y) > size * 0.6
    this.missed = lost ? this.missed + 1 : 0
    if (!lost) {
      this.speed = jumped ? { x: 0, y: 0 } : { x: (best.x - this.now.x) * 0.7, y: (best.y - this.now.y) * 0.7 }
      this.now = best
      if (best.score > 0.6) {
        const seen = this.patch(picture, best.x, best.y, best.scale)
        const mixed = new Float32Array(seen.length)
        for (let index = 0; index < seen.length; index += 1) mixed[index] = this.recent[index] * 0.8 + seen[index] * 0.2
        this.recent = level(mixed)
      }
    }
    return best
  }

  /** Between the pixels: the top of a parabola through the neighbours. */
  private refine(picture: Gray, at: TrackStep, against: Float32Array): TrackStep {
    const rate = (dx: number, dy: number) => this.rate(picture, at.x + dx, at.y + dy, at.scale, against)
    const middle = rate(0, 0)
    const top = (before: number, after: number) => {
      const bend = before - 2 * middle + after
      return bend < -1e-6 ? Math.max(-0.5, Math.min(0.5, (0.5 * (before - after)) / bend)) : 0
    }
    return { ...at, x: at.x + top(rate(-0.5, 0), rate(0.5, 0)) * 0.5, y: at.y + top(rate(0, -0.5), rate(0, 0.5)) * 0.5, score: Math.max(at.score, middle) }
  }
}

/** Takes the trembling out of measured values, without shifting them in time. */
export function calm(values: readonly number[]): number[] {
  const at = (index: number) => values[Math.min(values.length - 1, Math.max(0, index))]
  return values.map((value, index) => (index === 0 || index === values.length - 1 ? value : (at(index - 2) + at(index - 1) * 3 + value * 4 + at(index + 1) * 3 + at(index + 2)) / 12))
}

export interface Series {
  frame: number
  values: number[]
}

/** Leaves out frames that lie on the line between their neighbours, within a tolerance for each value. */
export function thinOut(series: readonly Series[], tolerances: readonly number[]): Series[] {
  if (series.length < 3) return [...series]
  const [first, last] = [series[0], series[series.length - 1]]
  let [far, most] = [0, 1]
  for (let index = 1; index < series.length - 1; index += 1) {
    const share = (series[index].frame - first.frame) / (last.frame - first.frame)
    for (let value = 0; value < tolerances.length; value += 1) {
      const off = Math.abs(series[index].values[value] - (first.values[value] + (last.values[value] - first.values[value]) * share)) / tolerances[value]
      if (off > most) [far, most] = [index, off]
    }
  }
  if (far === 0) return [first, last]
  return [...thinOut(series.slice(0, far + 1), tolerances).slice(0, -1), ...thinOut(series.slice(far), tolerances)]
}

export const trackKeys = (series: readonly Series[], value: number, decimals = 2): Keyframe[] => series.map(({ frame, values }) => ({ id: createId(), frame, value: roundTo(values[value], decimals), easing: 'linear' }))
