import { openSceneMix } from '../audio/mixer'
import type { Project } from '../engine/types'
import { loadProjectImages, SceneRenderer } from '../render/scene-renderer'
import { openVideoFrames } from '../render/video-frames'
import type { EncoderRequest, EncoderResponse, VideoCodecName, VideoExportSettings } from './export-types'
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

/**
 * Renders every frame of the active scene on the main thread (Konva needs the
 * DOM) and streams them to the encoder worker, one frame in flight at a time
 * so memory stays flat. Resolves with the encoded file.
 */
export async function exportVideo(
  project: Project,
  sceneIndex: number,
  settings: VideoExportSettings,
  onProgress: (progress: ExportProgress) => void,
  signal: AbortSignal,
): Promise<VideoExportResult> {
  const scene = project.scenes[sceneIndex]
  if (!scene) throw new Error('Scene not found.')
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    throw new Error('This browser does not support background encoding. Use a recent Chrome, Edge or Firefox.')
  }
  const total = outputFrameCount(scene.durationFrames, project.fps, settings.fps)
  const warnings: string[] = []
  const mix = settings.format === 'mp4' ? openSceneMix(project, scene) : null
  if (signal.aborted) throw new ExportCancelledError()
  const images = await loadProjectImages(project)
  const timeline = Array.from({ length: total }, (_, index) => timelineFrameAt(index, project.fps, settings.fps))
  const videos = await openVideoFrames(project, scene, timeline)
  if (videos.failed.length > 0) warnings.push(`These videos could not be read and are missing: ${videos.failed.join(', ')}.`)
  const renderer = new SceneRenderer(project, scene, { scale: effectiveScale(project, settings), images, videos: videos.pictures })
  const worker = new Worker(new URL('./encoder.worker.ts', import.meta.url), { type: 'module' })

  let pending: { resolve: (message: EncoderResponse) => void; reject: (error: Error) => void } | null = null
  worker.onmessage = (event: MessageEvent<EncoderResponse>) => {
    const message = event.data
    if (message.type === 'error') pending?.reject(new Error(message.message))
    else pending?.resolve(message)
    pending = null
  }
  worker.onerror = (event) => {
    pending?.reject(new Error(event.message || 'The encoder stopped unexpectedly.'))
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
    if (mix && !ready.hasAudio) warnings.push('This browser cannot encode sound, so the video is silent. Try Chrome or Edge.')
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
