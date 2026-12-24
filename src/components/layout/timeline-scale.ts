import { selectActiveScene, useProjectStore } from '../../stores/project-store'

/** Longest timeline in pixels; browsers can't lay out much more. */
const MAX_TRACK_WIDTH = 10_000_000
const MIN_SCALE = 0.0002
const MAX_SCALE = 48

/** Pixels per frame, kept within what can be shown. */
export function clampScale(scale: number, durationFrames: number): number {
  return Math.min(MAX_SCALE, MAX_TRACK_WIDTH / durationFrames, Math.max(MIN_SCALE, scale))
}

/** The part of the timeline that is on screen, in pixels from frame 0. */
export interface TimelineView {
  left: number
  width: number
}

/** Frames between ruler labels, so that they stay readable at any zoom. */
export function labelStep(scale: number, fps: number): number {
  const frames = [1, 2, 5, 10].filter((step) => step < fps)
  const seconds = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600, 7200].map((step) => step * fps)
  return [...frames, ...seconds].find((step) => step * scale >= 64) ?? 14_400 * fps
}

const SNAP_PIXELS = 8

/** Changes a drag so that one of the moving `edges` lands on a marker, when one is close. */
export function snapToMarkers(delta: number, edges: readonly number[], scale: number): number {
  const { markers } = selectActiveScene(useProjectStore.getState())
  const reach = Math.max(1, SNAP_PIXELS / scale)
  let best = delta
  let nearest = Infinity
  for (const edge of edges) {
    for (const marker of markers) {
      const distance = Math.abs(edge + delta - marker)
      if (distance <= reach && distance < nearest) {
        nearest = distance
        best = marker - edge
      }
    }
  }
  return best
}
