import { LIMITS } from '../../engine/types'
import type { VideoAsset, VideoLayer } from '../../engine/types'
import { sourceSeconds } from '../../engine/clip-timing'
import { addMedia, mediaBlob } from '../../media/media-library'
import { createId } from '../../utils/id'

/** Reading the part of a video that a layer shows, and saving it again with see-through parts. */

/** Cutting out every picture of a clip takes minutes, so only this much is done at once. */
export const MAX_CUTOUT_SECONDS = 60
export const CUT_FPS = 30
/** Larger videos are made smaller first. */
const MAX_VIDEO_SIDE = 1280

export interface CutContext {
  onProgress: (done: number) => void
  signal: AbortSignal
}

export function sheet(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Image processing is not available in this browser.')
  return { canvas, context }
}

export type CutClip = Awaited<ReturnType<typeof openCutClip>>

/** Times are in seconds from the first moment the layer shows. */
export async function openCutClip(asset: VideoAsset, layer: VideoLayer, range: { fps: number; durationFrames: number }) {
  const blob = mediaBlob(asset.id)
  if (!blob) throw new Error('The video file is missing.')
  const last = Math.min(layer.outFrame ?? range.durationFrames, range.durationFrames)
  const ends = [layer.inFrame, last].map((frame) => Math.min(Math.max(0, sourceSeconds(layer, frame, range.fps)), asset.durationSeconds))
  // Backwards the clip ends where the video begins; a freeze frame needs a single picture.
  const from = layer.still ? Math.min(ends[0], Math.max(0, asset.durationSeconds - 0.1)) : Math.min(...ends)
  const to = layer.still ? Math.min(from + 0.1, asset.durationSeconds) : Math.max(...ends)
  if (to - from > MAX_CUTOUT_SECONDS) throw new Error(`Only ${MAX_CUTOUT_SECONDS} seconds can be done at once. Trim or split the clip first.`)
  const { ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, canEncodeAudio, canEncodeVideo, Input, Output, QUALITY_HIGH, WebMOutputFormat } = await import('mediabunny')
  const scale = Math.min(1, MAX_VIDEO_SIDE / Math.max(asset.width, asset.height))
  const even = (value: number) => Math.max(2, Math.round((value * scale) / 2) * 2)
  const size = { width: even(asset.width), height: even(asset.height) }
  if (!(await canEncodeVideo('vp9', { ...size, bitrate: QUALITY_HIGH }))) throw new Error('This browser can’t save see-through videos. Use Chrome, Edge or the Windows app.')

  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) throw new Error('The video could not be read.')
    const start = (await track.getFirstTimestamp()) + from
    const duration = to - from
    // Only this kind of file can have see-through parts already.
    const alpha = asset.mimeType === 'video/webm'
    const stills = new CanvasSink(track, { ...size, fit: 'fill', poolSize: 1, alpha })

    return {
      ...size,
      /** Where in the video this part begins, in seconds. */
      from,
      duration,
      close: () => input.dispose(),
      /** The picture shown at a moment; valid until the next one is asked for. */
      async pictureAt(time: number): Promise<HTMLCanvasElement | OffscreenCanvas | null> {
        return (await stills.getCanvas(start + Math.min(time, Math.max(0, duration - 0.001))))?.canvas ?? null
      },
      /** The pictures of a stretch one after another, at most 30 a second. Each is valid until the next. */
      async *pictures(begin = 0, end = duration, width = size.width, height = size.height) {
        let last = -1
        for await (const { canvas, timestamp } of new CanvasSink(track, { width, height, fit: 'fill', poolSize: 2, alpha }).canvases(start + begin, start + end)) {
          const time = Math.max(0, timestamp - start)
          if (last >= 0 && time - last < 1 / CUT_FPS - 0.004) continue
          last = time
          yield { canvas, time }
        }
      },
      /** Draw each picture on `stage`, then `add` it. */
      async startSaving() {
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
          for await (const { buffer } of new AudioBufferSink(soundTrack).buffers(start, start + duration)) await sound.add(buffer)
          sound.close()
        }
        let written = -1
        return {
          stage: stage.context,
          async add(time: number) {
            await pictures.add(time, 1 / CUT_FPS)
            written = time
          },
          cancel: () => output.cancel().catch(() => undefined),
          async finish(): Promise<VideoAsset> {
            if (written < 0) throw new Error('The video could not be read.')
            await output.finalize()
            if (!target.buffer) throw new Error('The video could not be saved.')
            const file = new Blob([target.buffer], { type: 'video/webm' })
            const made: VideoAsset = { id: createId(), name: asset.name.slice(0, LIMITS.nameLength), mimeType: 'video/webm', ...size, durationSeconds: Math.max(written + 1 / CUT_FPS, 0.05), hasSound: sound !== null, size: file.size }
            await addMedia(made.id, file)
            return made
          },
        }
      },
    }
  } catch (error) {
    input.dispose()
    throw error
  }
}
