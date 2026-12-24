
export type VideoFormat = 'gif' | 'mp4'
/** Tried in this order: H.264 plays everywhere but usually stops at 4K. */
export const VIDEO_CODECS = ['avc', 'hevc', 'vp9', 'av1'] as const
export type VideoCodecName = (typeof VIDEO_CODECS)[number]
export const CODEC_LABELS: Record<VideoCodecName, string> = { avc: 'H.264', hevc: 'H.265', vp9: 'VP9', av1: 'AV1' }

export interface VideoExportSettings {
  format: VideoFormat
  /** Output frames per second (frames are sampled from the timeline, so any rate works). */
  fps: number
  /** Output size relative to the project resolution. */
  scale: number
}

export interface AudioFormat {
  sampleRate: number
  channelCount: number
}

/** Messages from the page to the encoder worker. */
export type EncoderRequest =
  | { type: 'start'; format: VideoFormat; width: number; height: number; fps: number; frames: number; audio: AudioFormat | null }
  /** The next piece of sound, sent ahead of the pictures it belongs to. */
  | { type: 'audio'; channels: Float32Array<ArrayBuffer>[] }
  /** Asks which codec, if any, can encode this size. */
  | { type: 'probe'; width: number; height: number }
  | { type: 'frame'; bitmap: ImageBitmap; index: number }
  | { type: 'finish' }

/** Messages from the encoder worker to the page. */
export type EncoderResponse =
  | { type: 'ready'; codec: VideoCodecName | null; hasAudio: boolean }
  | { type: 'probed'; codec: VideoCodecName | null }
  | { type: 'audio-done' }
  | { type: 'frame-done'; index: number }
  | { type: 'done'; file: Blob }
  | { type: 'error'; message: string }

export const GIF_FPS_OPTIONS = [10, 15, 20, 25, 30] as const
export const SCALE_OPTIONS = [0.25, 0.5, 0.75, 1] as const
/** Standard sizes, by longest side. */
export const VIDEO_SIZES = [
  { label: 'Full HD', pixels: 1920 },
  { label: '4K', pixels: 3840 },
  { label: '8K', pixels: 7680 },
] as const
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
