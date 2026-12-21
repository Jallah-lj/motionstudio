import type { Project } from '../engine/types'
import { loadProjectImages, SceneRenderer } from '../render/scene-renderer'
import type { EncoderRequest, EncoderResponse, VideoExportSettings } from './export-types'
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
): Promise<Blob> {
  const scene = project.scenes[sceneIndex]
  if (!scene) throw new Error('Scene not found.')
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    throw new Error('This browser does not support background encoding. Use a recent Chrome, Edge or Firefox.')
  }
  const total = outputFrameCount(scene.durationFrames, project.fps, settings.fps)
  const images = await loadProjectImages(project)
  const renderer = new SceneRenderer(project, scene, { scale: effectiveScale(project, settings), images })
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
    await send({ type: 'start', format: settings.format, width: renderer.width, height: renderer.height, fps: settings.fps })
    for (let index = 0; index < total; index += 1) {
      const canvas = renderer.renderFrame(timelineFrameAt(index, project.fps, settings.fps))
      const bitmap = await createImageBitmap(canvas)
      await send({ type: 'frame', bitmap, index }, [bitmap])
      onProgress({ done: index + 1, total })
    }
    const result = await send({ type: 'finish' })
    if (result.type !== 'done') throw new Error('Unexpected encoder response.')
    return new Blob([result.bytes], { type: result.mimeType })
  } finally {
    signal.removeEventListener('abort', onAbort)
    worker.terminate()
    renderer.destroy()
  }
}
