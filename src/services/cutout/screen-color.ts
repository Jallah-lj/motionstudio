import { edgeColor } from '../../engine/chroma'
import type { ImageAsset, VideoAsset } from '../../engine/types'
import { mediaBlob } from '../../media/media-library'
import { loadPicture } from '../load-picture'

const SIZE = 96

/** The colour of the screen behind someone, read from the edges of a photo or a moment of a video. */
export async function findScreenColor(asset: ImageAsset | VideoAsset, seconds: number): Promise<string> {
  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Image processing is not available in this browser.')
  if ('dataUrl' in asset) context.drawImage(await loadPicture(asset), 0, 0, SIZE, SIZE)
  else {
    const blob = mediaBlob(asset.id)
    if (!blob) throw new Error('The video file is missing.')
    const { ALL_FORMATS, BlobSource, CanvasSink, Input } = await import('mediabunny')
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
    try {
      const track = await input.getPrimaryVideoTrack()
      const frame = track && (await new CanvasSink(track, { width: SIZE, height: SIZE, fit: 'fill' }).getCanvas((await track.getFirstTimestamp()) + seconds))
      if (!frame) throw new Error('The video could not be read.')
      context.drawImage(frame.canvas, 0, 0)
    } finally {
      input.dispose()
    }
  }
  return edgeColor(context.getImageData(0, 0, SIZE, SIZE).data, SIZE, SIZE)
}
