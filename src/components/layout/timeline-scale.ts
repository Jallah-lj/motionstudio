import { clipEndFrame } from '../../engine/audio-operations'
import { useEditorStore } from '../../stores/editor-store'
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

/** Where other clips and sounds begin and end, and the playhead. */
export function clipEdges(exceptId: string): number[] {
  const state = useProjectStore.getState()
  const { layers, audio, durationFrames } = selectActiveScene(state)
  return [
    0,
    useEditorStore.getState().currentFrame,
    ...layers.flatMap((layer) => (layer.id === exceptId ? [] : [layer.inFrame, Math.min(layer.outFrame ?? durationFrames, durationFrames)])),
    ...audio.flatMap((clip) => (clip.id === exceptId ? [] : [clip.startFrame, Math.round(clipEndFrame(clip, state.project.fps))])),
  ]
}

/** Changes a drag so that one of the moving `edges` lands on a marker or on one of `places`, when one is close. */
export function snapToMarkers(delta: number, edges: readonly number[], scale: number, places: readonly number[] = []): number {
  const markers = [...selectActiveScene(useProjectStore.getState()).markers, ...places]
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
