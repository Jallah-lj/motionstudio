import { clamp } from '../utils/math'
import { LIMITS } from './types'
import type { SpeedPoint, VideoLayer } from './types'

/**
 * Which moment of a video is seen at which frame. Everything that shows or
 * plays a video asks here: the canvas, the timeline's pictures, the sound and
 * the export. That is what keeps backwards, ramped and frozen clips the same
 * everywhere.
 */
export type VideoTiming = Pick<VideoLayer, 'inFrame' | 'startFrame' | 'speed'> & Partial<Pick<VideoLayer, 'from' | 'reversed' | 'still' | 'ramp'>>

/** Whether the clip needs more than a start and one speed. */
export function isRetimed(layer: VideoTiming): boolean {
  return layer.from !== undefined || layer.reversed === true || layer.still === true || layer.ramp !== undefined
}

// ---- Speed curves ----

type Curve = { readonly points: readonly SpeedPoint[] }

/** Between two points the speed eases, so it never changes with a jolt. */
const ease = (t: number) => t * t * (3 - 2 * t)
/** Area under `ease` from 0 to t. */
const eased = (t: number) => t * t * t - (t * t * t * t) / 2

/** The curve's speed at a place along it; its ends hold beyond them. */
export function rampSpeedAt({ points }: Curve, at: number): number {
  if (at <= 0) return points[0].speed
  for (let index = 1; index < points.length; index += 1) {
    const [a, b] = [points[index - 1], points[index]]
    if (at <= b.at) return a.speed + (b.speed - a.speed) * ease((at - a.at) / (b.at - a.at))
  }
  return points[points.length - 1].speed
}

/** How far the video gets by a place along the curve, as a share of the curve's length at normal speed. */
export function rampProgress({ points }: Curve, at: number): number {
  if (at <= 0) return at * points[0].speed
  let total = 0
  for (let index = 1; index < points.length; index += 1) {
    const [a, b] = [points[index - 1], points[index]]
    const width = b.at - a.at
    const t = Math.min(1, (at - a.at) / width)
    total += width * (a.speed * t + (b.speed - a.speed) * eased(t))
    if (at <= b.at) return total
  }
  return total + (at - 1) * points[points.length - 1].speed
}

export function sanitizeRampPoints(points: readonly SpeedPoint[]): SpeedPoint[] {
  const speed = (value: number) => Math.round(clamp(Number.isFinite(value) ? value : 1, LIMITS.minRampSpeed, LIMITS.maxRampSpeed) * 100) / 100
  const sorted = points
    .filter(({ at }) => Number.isFinite(at))
    .map((point) => ({ at: Math.round(clamp(point.at, 0, 1) * 1000) / 1000, speed: speed(point.speed) }))
    .sort((a, b) => a.at - b.at)
    .filter((point, index, all) => index === 0 || point.at > all[index - 1].at)
    .slice(0, LIMITS.rampPoints)
  if (sorted.length === 0) return [{ at: 0, speed: 1 }, { at: 1, speed: 1 }]
  if (sorted.length === 1) return [{ at: 0, speed: sorted[0].speed }, { at: 1, speed: sorted[0].speed }]
  sorted[0] = { ...sorted[0], at: 0 }
  sorted[sorted.length - 1] = { ...sorted[sorted.length - 1], at: 1 }
  return sorted
}

/** Ready-made curves. Saved projects hold the points, so these can change. */
export const RAMP_PRESETS: readonly { id: string; label: string; hint: string; points: SpeedPoint[] }[] = [
  { id: 'hero', label: 'Hero', hint: 'Fast, slow for the moment, fast again', points: [{ at: 0, speed: 3 }, { at: 0.32, speed: 3 }, { at: 0.45, speed: 0.4 }, { at: 0.68, speed: 0.4 }, { at: 0.82, speed: 3 }, { at: 1, speed: 3 }] },
  { id: 'bullet', label: 'Bullet', hint: 'Normal, then nearly still', points: [{ at: 0, speed: 2.5 }, { at: 0.28, speed: 2.5 }, { at: 0.4, speed: 0.2 }, { at: 0.75, speed: 0.2 }, { at: 1, speed: 2 }] },
  { id: 'montage', label: 'Montage', hint: 'Bursts between calm parts', points: [{ at: 0, speed: 0.6 }, { at: 0.25, speed: 3.2 }, { at: 0.5, speed: 0.6 }, { at: 0.75, speed: 3.2 }, { at: 1, speed: 0.6 }] },
  { id: 'rush-in', label: 'Rush in', hint: 'Starts fast and settles', points: [{ at: 0, speed: 5 }, { at: 0.45, speed: 1 }, { at: 1, speed: 1 }] },
  { id: 'rush-out', label: 'Rush out', hint: 'Settled, then speeds away', points: [{ at: 0, speed: 1 }, { at: 0.55, speed: 1 }, { at: 1, speed: 5 }] },
  { id: 'pulse', label: 'Pulse', hint: 'Slows down in the middle', points: [{ at: 0, speed: 1.6 }, { at: 0.5, speed: 0.4 }, { at: 1, speed: 1.6 }] },
]

// ---- From frames to seconds and back ----

/** Seconds of video that go by between `startFrame` and `frame`. */
function elapsed(layer: VideoTiming, frame: number, fps: number): number {
  const frames = frame - layer.startFrame
  if (!layer.ramp) return (frames / fps) * layer.speed
  return ((layer.ramp.frames * layer.speed) / fps) * rampProgress(layer.ramp, frames / layer.ramp.frames)
}

/** The moment of the video at a scene position, which can lie before its beginning or after its end. */
export function sourceSeconds(layer: VideoTiming, frame: number, fps: number): number {
  const from = layer.from ?? 0
  if (layer.still) return from
  return layer.reversed ? from - elapsed(layer, frame, fps) : from + elapsed(layer, frame, fps)
}

/** Seconds of video per second of the scene, at a frame. Always positive; 0 for a still. */
export function rateAt(layer: VideoTiming, frame: number): number {
  if (layer.still) return 0
  return layer.speed * (layer.ramp ? rampSpeedAt(layer.ramp, (frame - layer.startFrame) / layer.ramp.frames) : 1)
}

/** Position inside the video, in seconds, at a scene frame. Holds the first frame shown before the layer appears. */
export function videoTimeAt(layer: VideoTiming, frame: number, fps: number): number {
  const shown = Math.max(frame, layer.inFrame)
  // Backwards, a frame begins with the end of its stretch of video.
  return Math.max(0, sourceSeconds(layer, layer.reversed ? shown + 1 : shown, fps))
}

/** The scene position at which the video reaches `seconds`. */
export function frameAtSource(layer: VideoTiming, seconds: number, fps: number): number {
  if (layer.still) return layer.startFrame
  const wanted = (layer.reversed ? -1 : 1) * (seconds - (layer.from ?? 0))
  if (!layer.ramp) return layer.startFrame + (wanted * fps) / layer.speed
  let low = layer.startFrame
  let high = layer.startFrame
  let step = Math.max(1, layer.ramp.frames)
  while (elapsed(layer, low, fps) > wanted) low -= step *= 2
  while (elapsed(layer, high, fps) < wanted) high += step *= 2
  for (let i = 0; i < 60; i += 1) {
    const middle = (low + high) / 2
    if (elapsed(layer, middle, fps) < wanted) low = middle
    else high = middle
  }
  return (low + high) / 2
}

/** The frames between which the video has pictures. A still lasts as long as wanted. */
export function framesWithPictures(layer: VideoTiming, assetSeconds: number, fps: number): { start: number; end: number } {
  if (layer.still) return { start: -Infinity, end: Infinity }
  const ends = [frameAtSource(layer, 0, fps), frameAtSource(layer, assetSeconds, fps)]
  return { start: Math.floor(Math.min(...ends) + 1e-6), end: Math.ceil(Math.max(...ends) - 1e-6) }
}

// ---- Changing a clip ----

/** Without fields that say nothing, so an undone setting leaves no trace. */
function tidy(layer: VideoLayer): VideoLayer {
  const next = { ...layer }
  if (!next.reversed) delete next.reversed
  if (!next.still) delete next.still
  if (!next.ramp) delete next.ramp
  if (!next.reversed && !next.still && Math.abs(next.from ?? 0) < 1e-9) delete next.from
  return next
}

/** Plays the same part of the video the other way round. Twice gives back exactly the clip there was. */
export function reverseClip(layer: VideoLayer, fps: number, durationFrames: number): VideoLayer {
  if (layer.still) return layer
  const end = Math.min(layer.outFrame ?? durationFrames, durationFrames)
  const length = layer.ramp?.frames ?? 0
  return tidy({
    ...layer,
    reversed: !layer.reversed,
    from: sourceSeconds(layer, layer.startFrame + length, fps),
    startFrame: layer.inFrame + end - layer.startFrame - length,
    ...(layer.ramp ? { ramp: { ...layer.ramp, points: layer.ramp.points.map(({ at, speed }) => ({ at: Math.round((1 - at) * 1000) / 1000, speed })).reverse() } } : {}),
  })
}

/** Gives the clip a speed curve, or with null one even speed. It still shows the same part of the video, so it gets longer or shorter. */
export function rampClip(layer: VideoLayer, points: readonly SpeedPoint[] | null, fps: number, durationFrames: number): VideoLayer {
  if (layer.still) return layer
  const shownTo = Math.min(layer.outFrame ?? durationFrames, durationFrames)
  // The curve knows the length exactly, the clip only in whole frames; trying one curve after another must not add that up.
  const exact = layer.startFrame + (layer.ramp?.frames ?? 0)
  const end = layer.ramp && layer.startFrame === layer.inFrame && Math.abs(exact - shownTo) < 1 ? exact : shownTo
  const from = sourceSeconds(layer, layer.inFrame, fps)
  const seconds = Math.abs(sourceSeconds(layer, end, fps) - from)
  // The points say how fast it is; an even speed set before would only confuse that.
  const rate = points ? 1 : layer.speed
  const shape = points && { points: sanitizeRampPoints(points) }
  const frames = (seconds * fps) / (rate * (shape ? rampProgress(shape, 1) : 1))
  if (!(frames > 0)) return layer
  const outFrame = Math.round(clamp(layer.inFrame + frames, layer.inFrame + 1, LIMITS.maxDurationFrames))
  // An even clip goes back to being described by where the video begins, like one that never had a curve.
  if (!shape && !layer.reversed) return tidy({ ...layer, ramp: undefined, from: undefined, startFrame: layer.inFrame - (from * fps) / rate, outFrame })
  return tidy({ ...layer, speed: rate, ramp: shape ? { frames, ...shape } : undefined, from, startFrame: layer.inFrame, outFrame })
}

/** Lets go of `seconds` at the beginning of the file, for when a copy without them takes its place. */
export function skipSeconds(layer: VideoLayer, seconds: number, fps: number): VideoLayer {
  if (!isRetimed(layer)) return { ...layer, startFrame: layer.startFrame + (seconds * fps) / layer.speed }
  return { ...layer, from: (layer.from ?? 0) - seconds }
}
