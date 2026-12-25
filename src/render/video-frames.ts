import type { Input, WrappedCanvas } from 'mediabunny'
import { isOnScreen } from '../engine/animation'
import type { Project, Scene, VideoLayer } from '../engine/types'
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

/**
 * Exact video pictures for export. All timestamps are known up front and only
 * move forward, so each video is decoded once, straight through.
 */
export async function openVideoFrames(project: Project, scene: Scene, frames: readonly number[]): Promise<VideoFrameFeed> {
  const pictures: VideoPictures = new Map()
  const failed: string[] = []
  const inputs: Input[] = []
  const readers = new Map<VideoLayer, AsyncGenerator<WrappedCanvas | null, void, unknown>>()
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
        readers.set(layer, new CanvasSink(track, { poolSize: 3, alpha: asset.mimeType === 'video/webm' }).canvasesAtTimestamps(times.map((time) => first + time + halfFrame)))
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
          const { value } = await reader.next()
          if (value) pictures.set(layer.id, value.canvas)
        }),
      )
    },
    close() {
      for (const reader of readers.values()) void reader.return()
      for (const input of inputs) input.dispose()
    },
  }
}
