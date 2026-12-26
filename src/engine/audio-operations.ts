import { createId } from '../utils/id'
import { clamp } from '../utils/math'
import { LIMITS } from './types'
import type { VideoTiming } from './clip-timing'
import { sanitizeEnhance, sanitizeLevels, volumeAt } from './sound-settings'
import type { AudioAsset, AudioClip, AudioClipPatch, VideoAsset } from './types'

/** Pure editing and timing rules for sounds on the timeline. Nothing here touches Web Audio. */

export function createAudioClip(asset: AudioAsset | VideoAsset, startFrame: number): AudioClip {
  return {
    id: createId(),
    name: asset.name,
    assetId: asset.id,
    startFrame: Math.max(0, Math.round(startFrame)),
    offset: 0,
    duration: asset.durationSeconds,
    volume: 1,
    fadeIn: 0,
    fadeOut: 0,
    muted: false,
  }
}

/** Applies an edit, keeping the clip inside its sound and the fades inside the clip. */
export function applyClipPatch(clip: AudioClip, patch: AudioClipPatch, assetSeconds: number): AudioClip {
  const merged = { ...clip, ...patch }
  for (const key of ['startFrame', 'offset', 'duration', 'volume', 'fadeIn', 'fadeOut'] as const) {
    if (!Number.isFinite(merged[key])) merged[key] = clip[key]
  }
  const shortest = Math.min(LIMITS.minClipSeconds, assetSeconds)
  const offset = clamp(merged.offset, 0, Math.max(0, assetSeconds - shortest))
  const duration = clamp(merged.duration, shortest, Math.max(shortest, assetSeconds - offset))
  const fadeIn = clamp(merged.fadeIn, 0, duration)
  const next: AudioClip = {
    ...merged,
    name: merged.name.trim().slice(0, LIMITS.nameLength) || clip.name,
    startFrame: Math.round(clamp(merged.startFrame, 0, LIMITS.maxDurationFrames)),
    offset,
    duration,
    volume: clamp(merged.volume, 0, LIMITS.maxVolume),
    fadeIn,
    fadeOut: clamp(merged.fadeOut, 0, duration - fadeIn),
  }
  if (patch.enhance !== undefined) next.enhance = sanitizeEnhance(patch.enhance)
  if (patch.levels !== undefined) next.levels = sanitizeLevels(patch.levels)
  const changed = (Object.keys(next) as (keyof AudioClip)[]).some((key) => next[key] !== clip[key])
  return changed ? next : clip
}

/** Moves the clip's left edge; the rest of the sound stays where it is in time. */
export function trimClipStart(clip: AudioClip, deltaFrames: number, fps: number): AudioClipPatch {
  const earliest = -Math.min(clip.startFrame, Math.floor(clip.offset * fps + 1e-6))
  const latest = Math.max(0, Math.floor((clip.duration - LIMITS.minClipSeconds) * fps))
  const delta = clamp(Math.round(deltaFrames), earliest, latest)
  return { startFrame: clip.startFrame + delta, offset: clip.offset + delta / fps, duration: clip.duration - delta / fps }
}

export function clipEndFrame(clip: AudioClip, fps: number): number {
  return clip.startFrame + clip.duration * fps
}

/** Cuts a clip in two at `frame`, or returns null when the frame is not inside it. */
export function splitClip(clip: AudioClip, frame: number, fps: number): [AudioClip, AudioClip] | null {
  const at = (frame - clip.startFrame) / fps
  if (at < LIMITS.minClipSeconds || clip.duration - at < LIMITS.minClipSeconds) return null
  const rest = clip.duration - at
  return [
    { ...clip, duration: at, fadeIn: Math.min(clip.fadeIn, at), fadeOut: 0 },
    { ...clip, id: createId(), startFrame: frame, offset: clip.offset + at, duration: rest, fadeIn: 0, fadeOut: Math.min(clip.fadeOut, rest) },
  ]
}

/**
 * A sound as it is played. The sound of a video follows the video's speed; when
 * that changes along the way or runs backwards, `timing` says how. The offset
 * then counts from scene frame `begins` instead of the start of the file.
 */
export type SoundClip = AudioClip & { speed?: number; timing?: VideoTiming & { fps: number; begins: number } }

export interface ClipPlan {
  /** Seconds from now until the sound starts. */
  delay: number
  /** Position inside the asset. */
  offset: number
  /** How long it is heard. At other speeds, more or less of the asset is used up. */
  length: number
  speed: number
  /** Volume envelope: straight lines between these points, timed like `delay`. */
  gain: { at: number; value: number }[]
}

/** Works out what to play for a clip between `from` and `sceneSeconds`, or null for nothing. */
export function planClip(clip: SoundClip, fps: number, from: number, sceneSeconds: number): ClipPlan | null {
  if (clip.muted || clip.volume === 0) return null
  const start = clip.startFrame / fps
  const end = Math.min(start + clip.duration, sceneSeconds)
  const begin = Math.max(start, from)
  if (end - begin <= 0.001) return null
  const first = begin - start
  const last = end - start
  const speed = clip.speed ?? 1
  const loudness = clip.volume * 10 ** ((clip.enhance?.level ?? 0) / 20)
  const envelope = (t: number) => {
    const rise = clip.fadeIn > 0 ? Math.min(1, t / clip.fadeIn) : 1
    const fall = clip.fadeOut > 0 ? Math.min(1, (clip.duration - t) / clip.fadeOut) : 1
    return loudness * Math.max(0, Math.min(rise, fall)) * (clip.levels ? volumeAt(clip.levels, clip.offset + t * speed) : 1)
  }
  const corners = [clip.fadeIn, clip.duration - clip.fadeOut, ...(clip.levels ?? []).map(({ at }) => (at - clip.offset) / speed)].filter((t) => t > first && t < last)
  const times = [...new Set([first, ...corners, last])].sort((a, b) => a - b)
  const delay = begin - from
  return {
    delay,
    offset: clip.offset + first * speed,
    length: last - first,
    speed,
    gain: times.map((t) => ({ at: delay + t - first, value: envelope(t) })),
  }
}
