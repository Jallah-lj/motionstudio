import { clamp } from '../utils/math'
import type { SoundClip } from './audio-operations'

/**
 * Slow motion changes how fast the scene's frames go by, never the frames
 * themselves: keyframes, clips and the project stay as they are. At half speed
 * a scene takes twice as long, and each picture is taken half a frame further
 * along than the last, so movement stays smooth instead of repeating pictures.
 */

export const PLAYBACK_SPEEDS = [1, 0.5, 0.25] as const
export const SLOWEST = 0.1

export function sanitizePlaybackSpeed(speed: number): number {
  return Number.isFinite(speed) ? clamp(Math.round(speed * 100) / 100, SLOWEST, 1) : 1
}

/**
 * The scene position of the picture on show. Playback stops at the same
 * positions that an export takes its pictures from, so both show the same.
 */
export function pictureAt(position: number, speed: number): number {
  return speed === 1 ? Math.floor(position) : Math.floor(position / speed + 1e-6) * speed
}

/**
 * The sounds of a scene played at `speed`. Scene frames then last longer, so use
 * these with `fps * speed`; lengths in seconds stretch and pitch drops with them.
 */
export function slowSounds(clips: readonly SoundClip[], speed: number): SoundClip[] {
  if (speed === 1) return [...clips]
  return clips.map((clip) => ({ ...clip, speed: (clip.speed ?? 1) * speed, duration: clip.duration / speed, fadeIn: clip.fadeIn / speed, fadeOut: clip.fadeOut / speed }))
}
