import type { ImageAsset, VideoAsset, VideoLayer } from '../../engine/types'
import { encodePicture } from '../image-import'
import type { ImageImportResult } from '../image-import'
import { loadPicture } from '../load-picture'
import { openCutClip, sheet } from './cut-clip'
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

/** The size video pictures are looked at. Larger is much slower and hardly better. */
const VIDEO_FIND_SIDE = 320
/** With less than this share of the picture found, there was nobody to cut out. */
const LEAST_FOUND = 0.004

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
  const clip = await openCutClip(asset, layer, range)
  const finders: Awaited<ReturnType<typeof openFinder>>[] = []
  try {
    context.onProgress({ stage: 'download', done: 0 })
    // The first one downloads the model, the others take it from the cache.
    finders.push(await openFinder('quick', context))
    const helpers = Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2))
    finders.push(...(await Promise.all(Array.from({ length: Math.max(0, helpers - 1) }, () => openFinder('quick', { ...context, onProgress: () => undefined })))))
    const saving = await clip.startSaving()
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
        drawCutout(saving.stage, picture, mask)
        await saving.add(time)
      }
      picture.close()
      context.onProgress({ stage: 'cut', done: Math.min(1, time / Math.max(0.1, clip.duration)) })
    }
    let count = 0
    context.onProgress({ stage: 'cut', done: 0 })
    for await (const { canvas, time } of clip.pictures()) {
      const mask = count % 2 === 0 ? finders[(count / 2) % finders.length].find(canvas, clip.width, clip.height, VIDEO_FIND_SIDE) : null
      // It is awaited later; until then a failure must not count as unhandled.
      mask?.catch(() => undefined)
      waiting.push({ time, picture: await createImageBitmap(canvas), mask })
      count += 1
      if (waiting.length > finders.length * 4) await writeNext()
    }
    while (waiting.length > 0) await writeNext()
    if (count > 0 && most < LEAST_FOUND) throw new Error(NOBODY)
    return { asset: await saving.finish(), offset: clip.from }
  } finally {
    for (const finder of finders) finder.close()
    clip.close()
  }
}
