import { openSceneMix } from '../audio/mixer'
import type { Project } from '../engine/types'
import { loadProjectImages, SceneRenderer } from '../render/scene-renderer'
import { openVideoFrames } from '../render/video-frames'
import type { EncoderRequest, EncoderResponse, VideoCodecName, VideoExportSettings } from './export-types'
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

/** Keeps the screen on, because phones stop encoding when it turns off. */
async function keepAwake(): Promise<() => void> {
  try {
    const lock = await navigator.wakeLock.request('screen')
    return () => void lock.release().catch(() => undefined)
  } catch {
    return () => undefined
  }
}

/** Makes the file, at a smaller size if the device can't manage the one asked for. */
export async function exportVideo(project: Project, sceneIndex: number, settings: VideoExportSettings, onProgress: (progress: ExportProgress) => void, signal: AbortSignal): Promise<VideoExportResult> {
  const letSleep = await keepAwake()
  try {
    const longest = Math.max(project.width, project.height)
    const scales = settings.format === 'mp4' ? [settings.scale, ...FALLBACK_PIXELS.map((pixels) => pixels / longest).filter((scale) => scale < settings.scale * 0.95)] : [settings.scale]
    let first: unknown = null
    for (const scale of scales) {
      try {
        const result = await exportAtSize(project, sceneIndex, { ...settings, scale }, onProgress, signal)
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
    letSleep()
  }
}

/**
 * Renders every frame of the active scene on the main thread (Konva needs the
 * DOM) and streams them to the encoder worker, one frame in flight at a time
 * so memory stays flat. Resolves with the encoded file.
 */
async function exportAtSize(
  project: Project,
  sceneIndex: number,
  settings: VideoExportSettings,
  onProgress: (progress: ExportProgress) => void,
  signal: AbortSignal,
): Promise<VideoExportResult> {
  const scene = project.scenes[sceneIndex]
  if (!scene) throw new Error('Scene not found.')
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    throw new Error(`This browser cannot make videos. ${updateHint()}`)
  }
  const speed = settings.speed ?? 1
  // In slow motion fewer of the scene's frames go by each second; pictures between them are drawn, not repeated.
  const sceneFps = project.fps * speed
  const total = outputFrameCount(scene.durationFrames, sceneFps, settings.fps)
  const warnings: string[] = []
  const mix = settings.format === 'mp4' ? openSceneMix(project, scene, undefined, undefined, undefined, speed) : null
  if (signal.aborted) throw new ExportCancelledError()
  const images = await loadProjectImages(project)
  const timeline = Array.from({ length: total }, (_, index) => timelineFrameAt(index, sceneFps, settings.fps))
  const videos = await openVideoFrames(project, scene, timeline, speed)
  if (videos.failed.length > 0) warnings.push(`These videos could not be read and are missing: ${videos.failed.join(', ')}.`)
  const renderer = new SceneRenderer(project, scene, { scale: effectiveScale(project, settings), images, videos: videos.pictures })
  const worker = new Worker(new URL('./encoder.worker.ts', import.meta.url), { type: 'module' })

  let pending: { resolve: (message: EncoderResponse) => void; reject: (error: Error) => void } | null = null
  worker.onmessage = (event: MessageEvent<EncoderResponse>) => {
    const message = event.data
    if (message.type === 'error') pending?.reject(new EncoderError(message.message))
    else pending?.resolve(message)
    pending = null
  }
  worker.onerror = (event) => {
    pending?.reject(new EncoderError(event.message || 'The encoder stopped unexpectedly.'))
    pending = null
  }
  const send = (message: EncoderRequest, transfer: Transferable[] = []) =>
    new Promise<EncoderResponse>((resolve, reject) => {
      if (signal.aborted) return reject(new ExportCancelledError())
      pending = { resolve, reject }
      worker.postMessage(message, transfer)
    })
  const onAbort = () => {
    pending?.reject(new ExportCancelledError())
    pending = null
  }
  signal.addEventListener('abort', onAbort)

  try {
    const ready = await send(
      { type: 'start', format: settings.format, width: renderer.width, height: renderer.height, fps: settings.fps, frames: total, audio: mix && { sampleRate: mix.sampleRate, channelCount: mix.channelCount } },
    )
    if (ready.type !== 'ready') throw new Error('Unexpected encoder response.')
    if (mix && !ready.hasAudio) warnings.push(`This browser cannot add sound, so the video is silent. ${updateHint()}`)
    let mixed = 0
    for (let index = 0; index < total; index += 1) {
      if (mix && ready.hasAudio && index / settings.fps >= mixed && mixed < mix.duration) {
        const end = Math.min(mix.duration, mixed + AUDIO_PIECE_SECONDS)
        const channels = await mix.render(mixed, end)
        await send({ type: 'audio', channels }, channels.map((channel) => channel.buffer))
        mixed = end
      }
      await videos.advance(index)
      const canvas = renderer.renderFrame(timeline[index])
      const bitmap = await createImageBitmap(canvas)
      await send({ type: 'frame', bitmap, index }, [bitmap])
      onProgress({ done: index + 1, total })
    }
    const result = await send({ type: 'finish' })
    if (result.type !== 'done') throw new Error('Unexpected encoder response.')
    if (mix && mix.failed.size > 0) warnings.push(`These sounds could not be read and are missing: ${[...mix.failed].join(', ')}.`)
    return { blob: result.file, codec: ready.codec, warnings }
  } finally {
    signal.removeEventListener('abort', onAbort)
    worker.terminate()
    videos.close()
    renderer.destroy()
  }
}
