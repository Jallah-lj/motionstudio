import type { Input, WrappedCanvas } from 'mediabunny'
import { isOnScreen } from '../engine/animation'
import type { Project, Scene, VideoLayer } from '../engine/types'
import { rateAt } from '../engine/clip-timing'
import { videoAssetOf, videoTimeAt } from '../engine/video-operations'
import { mediaBlob } from '../media/media-library'

/** Current picture of each video layer, by layer id. */
export type VideoPictures = Map<string, CanvasImageSource>

export interface VideoFrameFeed {
  /** Updated by `advance`; hand it to the renderer. */
  pictures: VideoPictures
  /** Decodes the pictures for output frame `index`. Call once per frame, in order. */
  advance(index: number): Promise<void>
  /** Names of layers whose video could not be decoded. */
  failed: string[]
  close(): void
}

/** A picture between two others: `share` 0 is the first, 1 the second. */
function mix(canvas: HTMLCanvasElement, first: WrappedCanvas, second: WrappedCanvas, share: number): CanvasImageSource {
  const amount = Math.min(1, Math.max(0, share))
  const context = canvas.getContext('2d')
  if (!context || amount < 0.02) return first.canvas
  // Setting the size also clears it.
  canvas.width = first.canvas.width
  canvas.height = first.canvas.height
  context.globalAlpha = 1 - amount
  context.drawImage(first.canvas, 0, 0)
  // Adding the two gives the exact mixture, also where the video is see-through.
  context.globalCompositeOperation = 'lighter'
  context.globalAlpha = amount
  context.drawImage(second.canvas, 0, 0)
  return canvas
}

/** Pictures of a reversed clip that are kept at once. More would be faster to decode, but large videos would fill the memory. */
const BACKWARDS_BATCH = 12

/**
 * Videos can only be decoded forwards. So a clip that runs backwards is read in
 * short stretches, each forwards, and handed on from its end to its beginning.
 */
async function* backwards(read: (at: number[]) => AsyncGenerator<WrappedCanvas | null, void, unknown>, wanted: readonly number[]): AsyncGenerator<WrappedCanvas | null, void, unknown> {
  for (let start = 0; start < wanted.length; start += BACKWARDS_BATCH) {
    const batch: (WrappedCanvas | null)[] = []
    for await (const picture of read(wanted.slice(start, start + BACKWARDS_BATCH).reverse())) batch.push(picture)
    yield* batch.reverse()
  }
}

/**
 * Exact video pictures for export. All timestamps are known up front, so each
 * video is decoded straight through, or in stretches when it runs backwards.
 */
export async function openVideoFrames(project: Project, scene: Scene, frames: readonly number[], speed = 1): Promise<VideoFrameFeed> {
  const pictures: VideoPictures = new Map()
  const failed: string[] = []
  const inputs: Input[] = []
  type Reader = AsyncGenerator<WrappedCanvas | null, void, unknown>
  const readers = new Map<VideoLayer, Reader>()
  /** The picture after the current one, for smooth slow motion. */
  const following = new Map<VideoLayer, { reader: Reader; times: number[]; done: number; mixed: HTMLCanvasElement }>()
  const layers = scene.layers.filter((layer): layer is VideoLayer => layer.type === 'video' && layer.visible)
  if (layers.length > 0) {
    const { ALL_FORMATS, BlobSource, CanvasSink, Input } = await import('mediabunny')
    for (const layer of layers) {
      const asset = videoAssetOf(project, layer)
      const times = frames.filter((frame) => isOnScreen(layer, frame)).map((frame) => videoTimeAt(layer, frame, project.fps))
      if (!asset || times.length === 0) continue
      const blob = mediaBlob(asset.id)
      if (!blob) {
        failed.push(layer.name)
        continue
      }
      const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
      inputs.push(input)
      try {
        const track = await input.getPrimaryVideoTrack()
        if (!track || !(await track.canDecode())) throw new Error('No decodable video.')
        const first = await track.getFirstTimestamp()
        // Clips with a removed background are WebM, the only format here that can be see-through.
        // Half a frame in, so rounding never picks the picture before.
        const halfFrame = 0.5 / project.fps
        const wanted = times.map((time) => first + time + halfFrame)
        const read = (at: number[], poolSize = 3) => new CanvasSink(track, { poolSize, alpha: asset.mimeType === 'video/webm' }).canvasesAtTimestamps(at)
        if (layer.reversed) {
          readers.set(layer, backwards((at) => read(at, BACKWARDS_BATCH), wanted))
          continue
        }
        readers.set(layer, read(wanted))
        const slow = layer.ramp ? frames.some((frame) => isOnScreen(layer, frame) && rateAt(layer, frame) * speed < 1) : layer.speed * speed < 1
        if (slow && layer.smooth && !layer.still) {
          const { averagePacketRate } = await track.computePacketStats(60)
          if (averagePacketRate > 0) following.set(layer, { reader: read(wanted.map((time) => time + 1 / averagePacketRate)), times: wanted, done: 0, mixed: document.createElement('canvas') })
        }
      } catch {
        failed.push(layer.name)
      }
    }
  }
  return {
    pictures,
    failed,
    async advance(index) {
      await Promise.all(
        [...readers].map(async ([layer, reader]) => {
          if (!isOnScreen(layer, frames[index])) return
          const next = following.get(layer)
          const [{ value }, after] = await Promise.all([reader.next(), next?.reader.next()])
          if (!value) return
          const later = after?.value
          const time = next ? next.times[next.done++] : 0
          pictures.set(layer.id, next && later && later.timestamp > value.timestamp ? mix(next.mixed, value, later, (time - value.timestamp) / (later.timestamp - value.timestamp)) : value.canvas)
        }),
      )
    },
    close() {
      for (const reader of [...readers.values(), ...[...following.values()].map((next) => next.reader)]) void reader.return()
      for (const input of inputs) input.dispose()
    },
  }
}
