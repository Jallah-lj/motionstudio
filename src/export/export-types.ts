export type VideoFormat = 'gif' | 'mp4'

export interface VideoExportSettings {
  format: VideoFormat
  /** Output frames per second (frames are sampled from the timeline, so any rate works). */
  fps: number
  /** Output size relative to the project resolution. */
  scale: number
}

/** Messages from the page to the encoder worker. */
export type EncoderRequest =
  | { type: 'start'; format: VideoFormat; width: number; height: number; fps: number }
  | { type: 'frame'; bitmap: ImageBitmap; index: number }
  | { type: 'finish' }

/** Messages from the encoder worker to the page. */
export type EncoderResponse =
  | { type: 'ready' }
  | { type: 'frame-done'; index: number }
  | { type: 'done'; bytes: ArrayBuffer; mimeType: string }
  | { type: 'error'; message: string }

export const GIF_FPS_OPTIONS = [10, 15, 20, 25, 30] as const
export const SCALE_OPTIONS = [0.25, 0.5, 0.75, 1] as const
/** GIFs get huge quickly; keep them at most this wide/high. */
export const GIF_MAX_DIMENSION = 1280

/** Number of output frames for a scene duration at the given output rate. */
export function outputFrameCount(durationFrames: number, projectFps: number, outputFps: number): number {
  return Math.max(1, Math.round((durationFrames / projectFps) * outputFps))
}

/** Timeline frame (possibly fractional) shown at output frame `index`. */
export function timelineFrameAt(index: number, projectFps: number, outputFps: number): number {
  return (index * projectFps) / outputFps
}
