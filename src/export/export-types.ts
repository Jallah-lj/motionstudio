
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
  /** Below 1 the scene plays in slow motion. */
  speed?: number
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
/** Standard qualities. A video fits inside `long` by `short`, whichever way it is turned. */
export const QUALITIES = [
  { id: 'quick', name: 'Quick share', label: 'HD', long: 1280, short: 720 },
  { id: 'high', name: 'High', label: 'Full HD', long: 1920, short: 1080 },
  { id: '4k', name: '4K', label: '4K', long: 3840, short: 2160 },
  { id: '8k', name: '8K', label: '8K', long: 7680, short: 4320 },
] as const
export type Quality = (typeof QUALITIES)[number]

/** Output scale that gives a project this quality. */
export function qualityScale({ width, height }: { width: number; height: number }, { long, short }: Pick<Quality, 'long' | 'short'>): number {
  const scale = Math.min(long / Math.max(width, height), short / Math.min(width, height))
  // Rounding must not make 100% a size of its own.
  return Math.abs(scale - 1) < 0.002 ? 1 : scale
}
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
