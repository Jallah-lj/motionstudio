import type { ImageAsset, VideoAsset, VideoLayer } from '../../engine/types'
import { LIMITS } from '../../engine/types'
import { videoTimeAt } from '../../engine/video-operations'
import { addMedia, mediaBlob } from '../../media/media-library'
import { createId } from '../../utils/id'
import { encodePicture } from '../image-import'
import type { ImageImportResult } from '../image-import'
import { loadPicture } from '../load-picture'
import type { CutoutModel, CutoutRequest, CutoutResponse } from './cutout-messages'
import { modelSize } from './cutout-messages'

/** Takes people out of their background, on this computer. */

export interface CutoutProgress {
  stage: 'download' | 'cut'
  /** 0..1, or null while that can't be known. */
  done: number | null
}

export interface CutoutContext {
  onProgress: (progress: CutoutProgress) => void
  signal: AbortSignal
}

/** Cutting out every picture of a clip takes minutes, so only this much is done at once. */
export const MAX_CUTOUT_SECONDS = 60
const MAX_FPS = 30
/** Larger videos are made smaller first; the edge of the mask isn't finer than this anyway. */
const MAX_VIDEO_SIDE = 1280
/** The size video pictures are looked at. Larger is much slower and hardly better. */
const VIDEO_FIND_SIDE = 320
/** With less than this share of the picture found, there was nobody to cut out. */
const LEAST_FOUND = 0.004

function sheet(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Image processing is not available in this browser.')
  return { canvas, context }
}

/** Makes nearly-there pixels fully there or gone, which takes the haze off the edges. */
const FIRMER = Uint8ClampedArray.from({ length: 256 }, (_, value) => {
  const t = Math.min(1, Math.max(0, (value / 255 - 0.1) / 0.8))
  return t * t * (3 - 2 * t) * 255
})

interface Mask {
  width: number
  height: number
  /** 0..255 per pixel */
  values: Uint8ClampedArray
}

/** Starts one helper with the model loaded. */
async function openFinder(model: CutoutModel, { onProgress, signal }: CutoutContext) {
  const worker = new Worker(new URL('./cutout.worker.ts', import.meta.url), { type: 'module' })
  const ask = (request: CutoutRequest, transfer: Transferable[] = []) =>
    new Promise<CutoutResponse>((resolve, reject) => {
      const cancel = () => reject(new DOMException('Cancelled', 'AbortError'))
      if (signal.aborted) return cancel()
      signal.addEventListener('abort', cancel, { once: true })
      worker.onerror = (event) => reject(new Error(event.message || 'The background finder stopped unexpectedly.'))
      worker.onmessage = ({ data }: MessageEvent<CutoutResponse>) => {
        if (data.type === 'downloading') return onProgress({ stage: 'download', done: data.loaded / data.total })
        signal.removeEventListener('abort', cancel)
        if (data.type === 'error') reject(new Error(data.message))
        else resolve(data)
      }
      worker.postMessage(request, transfer)
    })
  try {
    await ask({ type: 'load', model })
  } catch (error) {
    worker.terminate()
    throw error
  }
  /** One picture at a time; more wait their turn. */
  let turn: Promise<unknown> = Promise.resolve()
  return {
    close: () => worker.terminate(),
    find(source: CanvasImageSource, width: number, height: number, side?: number): Promise<Mask> {
      const size = modelSize(model, width, height, side)
      const { context } = sheet(size.width, size.height)
      context.drawImage(source, 0, 0, size.width, size.height)
      const pixels = context.getImageData(0, 0, size.width, size.height).data
      const found = turn.then(async () => {
        const reply = await ask({ type: 'find', pixels, ...size }, [pixels.buffer])
        if (reply.type !== 'mask') throw new Error('Unexpected answer from the background finder.')
        return { ...size, values: reply.mask }
      })
      turn = found.catch(() => undefined)
      return found
    },
  }
}

const share = ({ values }: Mask) => values.reduce((sum, value) => sum + value, 0) / values.length / 255

function between(a: Mask, b: Mask): Mask {
  return { ...a, values: a.values.map((value, index) => (value + b.values[index]) / 2) }
}

/** Draws the picture onto a canvas of its size, keeping only what the mask covers. */
function drawCutout(context: CanvasRenderingContext2D, source: CanvasImageSource, { width, height, values }: Mask): void {
  const small = sheet(width, height)
  const pixels = small.context.createImageData(width, height)
  for (let i = 0; i < values.length; i += 1) pixels.data[i * 4 + 3] = FIRMER[values[i]]
  small.context.putImageData(pixels, 0, 0)
  const { canvas } = context
  context.save()
  context.globalCompositeOperation = 'copy'
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  context.globalCompositeOperation = 'destination-in'
  context.imageSmoothingQuality = 'high'
  context.drawImage(small.canvas, 0, 0, canvas.width, canvas.height)
  context.restore()
}

const NOBODY = 'No person was found in it. This works on people; for a plain coloured background, use Green screen.'

export async function cutOutPhoto(asset: ImageAsset, model: CutoutModel, context: CutoutContext): Promise<ImageAsset> {
  const image = await loadPicture(asset)
  context.onProgress({ stage: 'download', done: 0 })
  const finder = await openFinder(model, context)
  try {
    context.onProgress({ stage: 'cut', done: null })
    const mask = await finder.find(image, asset.width, asset.height)
    if (share(mask) < LEAST_FOUND) throw new Error(NOBODY)
    const result = sheet(asset.width, asset.height)
    drawCutout(result.context, image, mask)
    return keep(encodePicture(result.canvas, asset.name, true))
  } finally {
    finder.close()
  }
}

function keep(result: ImageImportResult): ImageAsset {
  if (!result.ok) throw new Error(result.error)
  return result.asset
}

/** Cuts out the part of the video its layer shows. `offset`: where in the original that part begins, in seconds. */
export async function cutOutVideo(asset: VideoAsset, layer: VideoLayer, range: { fps: number; durationFrames: number }, context: CutoutContext): Promise<{ asset: VideoAsset; offset: number }> {
  const blob = mediaBlob(asset.id)
  if (!blob) throw new Error('The video file is missing.')
  const from = Math.min(videoTimeAt(layer, layer.inFrame, range.fps), asset.durationSeconds)
  const to = Math.min(videoTimeAt(layer, Math.min(layer.outFrame ?? range.durationFrames, range.durationFrames), range.fps), asset.durationSeconds)
  if (to - from > MAX_CUTOUT_SECONDS) throw new Error(`Only ${MAX_CUTOUT_SECONDS} seconds can be done at once. Trim or split the clip first.`)
  const { ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, canEncodeAudio, canEncodeVideo, Input, Output, QUALITY_HIGH, WebMOutputFormat } = await import('mediabunny')
  const scale = Math.min(1, MAX_VIDEO_SIDE / Math.max(asset.width, asset.height))
  const even = (value: number) => Math.max(2, Math.round((value * scale) / 2) * 2)
  const size = { width: even(asset.width), height: even(asset.height) }
  if (!(await canEncodeVideo('vp9', { ...size, bitrate: QUALITY_HIGH }))) throw new Error('This browser can’t save see-through videos. Use Chrome, Edge or the Windows app.')

  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
  const finders: Awaited<ReturnType<typeof openFinder>>[] = []
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) throw new Error('The video could not be read.')
    context.onProgress({ stage: 'download', done: 0 })
    // The first one downloads the model, the others take it from the cache.
    finders.push(await openFinder('quick', context))
    const helpers = Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2))
    finders.push(...(await Promise.all(Array.from({ length: Math.max(0, helpers - 1) }, () => openFinder('quick', { ...context, onProgress: () => undefined })))))
    const first = await track.getFirstTimestamp()
    const target = new BufferTarget()
    const output = new Output({ format: new WebMOutputFormat(), target })
    const stage = sheet(size.width, size.height)
    const pictures = new CanvasSource(stage.canvas, { codec: 'vp9', bitrate: QUALITY_HIGH, alpha: 'keep' })
    output.addVideoTrack(pictures)
    const soundTrack = asset.hasSound ? await input.getPrimaryAudioTrack() : null
    const sound = soundTrack && (await canEncodeAudio('opus')) ? new AudioBufferSource({ codec: 'opus', bitrate: QUALITY_HIGH }) : null
    if (sound) output.addAudioTrack(sound)
    await output.start()

    if (sound && soundTrack) {
      for await (const { buffer } of new AudioBufferSink(soundTrack).buffers(first + from, first + to)) await sound.add(buffer)
      sound.close()
    }
    let most = 0
    let last: Mask | null = null
    /** Pictures waiting for their mask. Every second one gets none of its own and uses its neighbours'. */
    const waiting: { time: number; picture: ImageBitmap; mask: Promise<Mask> | null }[] = []
    const writeNext = async () => {
      const next = waiting.shift()
      if (!next) return
      const { time, picture } = next
      const after: Mask | null = await (next.mask ?? waiting[0]?.mask ?? null)
      const mask: Mask | null = next.mask || !last ? after : after ? between(last, after) : last
      if (next.mask) last = after
      if (mask) {
        most = Math.max(most, share(mask))
        drawCutout(stage.context, picture, mask)
        await pictures.add(time, 1 / MAX_FPS)
      }
      picture.close()
      context.onProgress({ stage: 'cut', done: Math.min(1, time / Math.max(0.1, to - from)) })
    }
    let written = -1
    let count = 0
    context.onProgress({ stage: 'cut', done: 0 })
    for await (const { canvas, timestamp } of new CanvasSink(track, { ...size, fit: 'fill', poolSize: 2 }).canvases(first + from, first + to)) {
      const time = Math.max(0, timestamp - first - from)
      if (written >= 0 && time - written < 1 / MAX_FPS - 0.004) continue
      const mask = count % 2 === 0 ? finders[(count / 2) % finders.length].find(canvas, size.width, size.height, VIDEO_FIND_SIDE) : null
      // It is awaited later; until then a failure must not count as unhandled.
      mask?.catch(() => undefined)
      waiting.push({ time, picture: await createImageBitmap(canvas), mask })
      written = time
      count += 1
      if (waiting.length > finders.length * 4) await writeNext()
    }
    while (waiting.length > 0) await writeNext()
    if (written < 0) throw new Error('The video could not be read.')
    if (most < LEAST_FOUND) throw new Error(NOBODY)
    await output.finalize()
    if (!target.buffer) throw new Error('The video could not be saved.')
    const file = new Blob([target.buffer], { type: 'video/webm' })
    const made: VideoAsset = { id: createId(), name: asset.name.slice(0, LIMITS.nameLength), mimeType: 'video/webm', ...size, durationSeconds: Math.max(written + 1 / MAX_FPS, 0.05), hasSound: sound !== null, size: file.size }
    await addMedia(made.id, file)
    return { asset: made, offset: from }
  } finally {
    for (const finder of finders) finder.close()
    input.dispose()
  }
}
