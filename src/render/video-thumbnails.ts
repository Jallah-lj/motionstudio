import type { CanvasSink, Input } from 'mediabunny'
import type { VideoAsset } from '../engine/types'
import { mediaBlob } from '../media/media-library'

/** Small pictures from videos for the timeline, made one at a time in the background. */

const HEIGHT = 64
const MAX_KEPT = 800

interface Reader {
  sink: Promise<CanvasSink | null>
  /** Decoding is done in turns; two at once on one video only slow each other down. */
  queue: Promise<unknown>
}

const readers = new WeakMap<Blob, Reader>()
const kept = new Map<string, ImageBitmap | null>()

async function openSink(blob: Blob): Promise<CanvasSink | null> {
  const { ALL_FORMATS, BlobSource, CanvasSink, Input } = await import('mediabunny')
  const input: Input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
  const track = await input.getPrimaryVideoTrack()
  if (!track || !(await track.canDecode())) return null
  return new CanvasSink(track, { height: HEIGHT, poolSize: 1 })
}

const keyOf = (asset: VideoAsset, seconds: number) => `${asset.id}:${seconds}`

/** The picture if it was made before; null when it can't be made. */
export function keptThumbnail(asset: VideoAsset, seconds: number): ImageBitmap | null | undefined {
  return kept.get(keyOf(asset, seconds))
}

export async function makeThumbnail(asset: VideoAsset, seconds: number, stillWanted: () => boolean): Promise<void> {
  const blob = mediaBlob(asset.id)
  if (!blob) return
  let reader = readers.get(blob)
  if (!reader) {
    reader = { sink: openSink(blob).catch(() => null), queue: Promise.resolve() }
    readers.set(blob, reader)
  }
  const { sink } = reader
  const turn = reader.queue.then(async () => {
    const key = keyOf(asset, seconds)
    if (kept.has(key) || !stillWanted()) return
    const frame = await (await sink)?.getCanvas(seconds).catch(() => null)
    kept.set(key, frame ? await createImageBitmap(frame.canvas) : null)
    if (kept.size > MAX_KEPT) {
      const oldest = kept.keys().next().value!
      kept.get(oldest)?.close()
      kept.delete(oldest)
    }
  })
  reader.queue = turn.catch(() => undefined)
  await reader.queue
}

/** A larger picture from near the beginning, or null when the video can't be read. */
export async function firstPicture(asset: VideoAsset, height: number): Promise<HTMLCanvasElement | OffscreenCanvas | null> {
  const blob = mediaBlob(asset.id)
  if (!blob) return null
  const { ALL_FORMATS, BlobSource, CanvasSink, Input } = await import('mediabunny')
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
  const track = await input.getPrimaryVideoTrack()
  if (!track || !(await track.canDecode())) return null
  const picture = await new CanvasSink(track, { height }).getCanvas(Math.min(1, asset.durationSeconds / 2))
  return picture?.canvas ?? null
}
