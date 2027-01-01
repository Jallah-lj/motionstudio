import type { ExportAudio } from './tiktok-audio'
import { openSceneMix } from '../audio/mixer'
import type { Project } from '../engine/types'
import { loadProjectImages, SceneRenderer } from '../render/scene-renderer'
import { openVideoFrames } from '../render/video-frames'
import type { VideoFrameFeed } from '../render/video-frames'
import { watchInterruptions } from './interruptions'
import type { InterruptionWatch } from './interruptions'
import type { EncoderChoice, EncoderRequest, EncoderResponse, VideoCodecName, VideoExportSettings } from './export-types'
import { isApplePhone } from '../utils/download'
import { GIF_MAX_DIMENSION, outputFrameCount, timelineFrameAt } from './export-types'

export interface ExportProgress {
  done: number
  total: number
}

export class ExportCancelledError extends Error {
  constructor() {
    super('Export cancelled.')
    this.name = 'ExportCancelledError'
  }
}

/** The device's encoder failed, so a smaller video may still work. */
class EncoderError extends Error {}

export interface VideoExportResult {
  blob: Blob
  audio: ExportAudio
  codec: VideoCodecName | null
  /** Things that are missing from the file, in words for the user. */
  warnings: string[]
}

/** The codec this computer would use for a video of this size, or null when it can't make one. */
export function probeVideoCodec(width: number, height: number): Promise<VideoCodecName | null> {
  if (typeof Worker === 'undefined') return Promise.resolve(null)
  const worker = new Worker(new URL('./encoder.worker.ts', import.meta.url), { type: 'module' })
  return new Promise<VideoCodecName | null>((resolve) => {
    worker.onmessage = (event: MessageEvent<EncoderResponse>) => resolve(event.data.type === 'probed' ? event.data.codec : null)
    worker.onerror = () => resolve(null)
    worker.postMessage({ type: 'probe', width, height } satisfies EncoderRequest)
  }).finally(() => worker.terminate())
}

/** Sound is mixed this far ahead of the pictures. Whole seconds, so the pieces join up exactly. */
const AUDIO_PIECE_SECONDS = 20

/** Output size in pixels. Video encoders need even numbers. */
export function outputSize(project: Pick<Project, 'width' | 'height'>, scale: number): { width: number; height: number } {
  const even = (value: number) => Math.max(2, Math.round((value * scale) / 2) * 2)
  return { width: even(project.width), height: even(project.height) }
}

/** Effective scale after format limits (GIFs are capped so files stay reasonable). */
export function effectiveScale(project: Pick<Project, 'width' | 'height'>, settings: VideoExportSettings): number {
  if (settings.format !== 'gif') return settings.scale
  const longest = Math.max(project.width, project.height) * settings.scale
  return longest > GIF_MAX_DIMENSION ? (settings.scale * GIF_MAX_DIMENSION) / longest : settings.scale
}

/** Every browser on iPhone uses the one built into iOS, so another browser wouldn't help there. */
export const updateHint = () => (isApplePhone() ? 'Updating iOS may help.' : 'Try a recent Chrome or Edge.')

/** Longest sides to fall back to when a phone can't make the size asked for. */
const FALLBACK_PIXELS = [1280, 854]

/** Makes the file, at a smaller size if the device can't manage the one asked for. */
export async function exportVideo(project: Project, sceneIndex: number, settings: VideoExportSettings, onProgress: (progress: ExportProgress) => void, signal: AbortSignal): Promise<VideoExportResult> {
  const watch = watchInterruptions()
  try {
    const longest = Math.max(project.width, project.height)
    const scales = settings.format === 'mp4' ? [settings.scale, ...FALLBACK_PIXELS.map((pixels) => pixels / longest).filter((scale) => scale < settings.scale * 0.95)] : [settings.scale]
    let first: unknown = null
    for (const scale of scales) {
      try {
        const result = await exportAtSize(project, sceneIndex, { ...settings, scale }, onProgress, signal, watch)
        if (scale === settings.scale) return result
        const { width, height } = outputSize(project, scale)
        return { ...result, warnings: [`This device could not make the full size, so the video is ${width} × ${height}.`, ...result.warnings] }
      } catch (error) {
        if (!(error instanceof EncoderError)) throw error
        console.error(`Export at ${Math.round(scale * longest)} px failed`, error)
        first ??= error
      }
    }
    throw first
  } finally {
    watch.close()
  }
}

/** Pictures in one part of an MP4, in seconds. What a phone interrupts is made again from the start of its part. */
const PART_SECONDS = 5
/** How often a part is tried again each time the page was hidden. */
const TRIES_PER_DEPARTURE = 2

/** A worker that answers each message before it gets the next one, so only one frame is on its way and memory stays flat. */
function openEncoder(signal: AbortSignal) {
  const worker = new Worker(new URL('./encoder.worker.ts', import.meta.url), { type: 'module' })
  let pending: { resolve: (message: EncoderResponse) => void; reject: (error: Error) => void } | null = null
  const fail = (error: Error) => {
    pending?.reject(error)
    pending = null
  }
  worker.onmessage = (event: MessageEvent<EncoderResponse>) => {
    const message = event.data
    if (message.type === 'error') return fail(new EncoderError(message.message))
    pending?.resolve(message)
    pending = null
  }
  worker.onerror = (event) => fail(new EncoderError(event.message || 'The encoder stopped unexpectedly.'))
  const handleAbort = () => fail(new ExportCancelledError())
  signal.addEventListener('abort', handleAbort)
  return {
    async send<Type extends EncoderResponse['type']>(message: EncoderRequest, answer: Type, transfer: Transferable[] = []): Promise<Extract<EncoderResponse, { type: Type }>> {
      const response = await new Promise<EncoderResponse>((resolve, reject) => {
        if (signal.aborted) return reject(new ExportCancelledError())
        pending = { resolve, reject }
        worker.postMessage(message, transfer)
      })
      if (response.type !== answer) throw new Error('Unexpected encoder response.')
      return response as Extract<EncoderResponse, { type: Type }>
    },
    close() {
      signal.removeEventListener('abort', handleAbort)
      worker.terminate()
    },
  }
}

/**
 * Renders every frame of the active scene on the main thread (Konva needs the
 * DOM) and streams them to the encoder worker. Resolves with the encoded file.
 */
async function exportAtSize(
  project: Project,
  sceneIndex: number,
  settings: VideoExportSettings,
  onProgress: (progress: ExportProgress) => void,
  signal: AbortSignal,
  watch: InterruptionWatch,
): Promise<VideoExportResult> {
  const scene = project.scenes[sceneIndex]
  if (!scene) throw new Error('Scene not found.')
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    throw new Error(`This browser cannot make videos. ${updateHint()}`)
  }
  const { format, fps } = settings
  const speed = settings.speed ?? 1
  // In slow motion fewer of the scene's frames go by each second; pictures between them are drawn, not repeated.
  const sceneFps = project.fps * speed
  const total = outputFrameCount(scene.durationFrames, sceneFps, fps)
  const openMix = () => (format === 'mp4' ? openSceneMix(project, scene, undefined, undefined, undefined, speed) : null)
  const sound = openMix()
  const audio = sound && { sampleRate: sound.sampleRate, channelCount: sound.channelCount }
  if (signal.aborted) throw new ExportCancelledError()
  const images = await loadProjectImages(project)
  const timeline = Array.from({ length: total }, (_, index) => timelineFrameAt(index, sceneFps, fps))
  const partFrames = format === 'mp4' ? Math.max(1, Math.round(PART_SECONDS * fps)) : total
  const unreadable = new Set<string>()
  const parts: Blob[] = []
  let choice: EncoderChoice | null = null
  let tries = 0

  /** Runs a stage again when the phone, and not the video, was the reason it failed. */
  const keepTrying = async <T>(stage: () => Promise<T>): Promise<T> => {
    for (;;) {
      try {
        return await stage()
      } catch (error) {
        if (signal.aborted || error instanceof ExportCancelledError) throw new ExportCancelledError()
        if (tries >= watch.departures * TRIES_PER_DEPARTURE) throw error
        tries += 1
        console.warn('The export was interrupted and goes on from its last finished part.', error)
        await watch.whenVisible(signal)
      }
    }
  }

  /** Makes everything that is still missing. */
  const makePictures = async (): Promise<Blob | null> => {
    const first = parts.length * partFrames
    if (first >= total) return null
    const encoder = openEncoder(signal)
    let videos: VideoFrameFeed | null = null
    let renderer: SceneRenderer | null = null
    try {
      const frames = timeline.slice(first)
      videos = await watch.guard(openVideoFrames(project, scene, frames, speed))
      for (const name of videos.failed) unreadable.add(name)
      renderer = new SceneRenderer(project, scene, { scale: effectiveScale(project, settings), images, videos: videos.pictures })
      const { width, height } = renderer
      choice = (await watch.guard(encoder.send({ type: 'start', format, width, height, fps, audio, choice, master: settings.master }, 'ready'))).choice
      for (let index = first; index < total; index += 1) {
        await watch.guard(videos.advance(index - first))
        const bitmap = await watch.guard(createImageBitmap(renderer.renderFrame(frames[index - first])))
        await watch.guard(encoder.send({ type: 'frame', bitmap, index }, 'frame-done', [bitmap]))
        onProgress({ done: index + 1, total })
        if (format === 'mp4' && ((index + 1) % partFrames === 0 || index + 1 === total)) parts.push((await watch.guard(encoder.send({ type: 'end-part' }, 'part'))).file)
      }
      return format === 'gif' ? (await watch.guard(encoder.send({ type: 'finish' }, 'done'))).file : null
    } finally {
      encoder.close()
      videos?.close()
      renderer?.destroy()
    }
  }

  /** Joins the parts and adds the sound, which takes a fraction of the time. */
  const join = async (made: EncoderChoice): Promise<{ file: Blob; silent: string[] }> => {
    const encoder = openEncoder(signal)
    const mix = made.audioCodec ? openMix() : null
    try {
      await watch.guard(encoder.send({ type: 'join', choice: made, fps, frames: total, audio: mix && audio }, 'joining'))
      let mixed = 0
      for (const [index, file] of parts.entries()) {
        const from = index * partFrames
        while (mix && mixed < mix.duration && mixed <= from / fps) {
          const end = Math.min(mix.duration, mixed + AUDIO_PIECE_SECONDS)
          const channels = await watch.guard(mix.render(mixed, end))
          await watch.guard(encoder.send({ type: 'audio', channels }, 'audio-done', channels.map((channel) => channel.buffer)))
          mixed = end
        }
        await watch.guard(encoder.send({ type: 'add-part', file, from }, 'part-added'))
      }
      const { file } = await watch.guard(encoder.send({ type: 'finish' }, 'done'))
      return { file, silent: mix ? [...mix.failed] : [] }
    } finally {
      encoder.close()
    }
  }

  const gif = await keepTrying(makePictures)
  // Set by makePictures, which TypeScript can't see.
  const made = choice as EncoderChoice | null
  const { file, silent } = gif || !made ? { file: gif, silent: [] } : await keepTrying(() => join(made))
  if (!file) throw new Error('Unexpected encoder response.')
  const warnings: string[] = []
  if (unreadable.size > 0) warnings.push(`These videos could not be read and are missing: ${[...unreadable].join(', ')}.`)
  const problem = audio && !made?.audioCodec
    ? `This browser cannot add sound, so the video is silent. ${updateHint()}`
    : silent.length ? `These sounds could not be read and are missing: ${silent.join(', ')}.` : undefined
  if (problem) warnings.push(problem)
  return { blob: file, codec: made?.codec ?? null, warnings, audio: { duration: sound?.duration ?? 0, problem } }
}
