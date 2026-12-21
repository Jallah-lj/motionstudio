/// <reference lib="webworker" />
import type { EncoderRequest, EncoderResponse } from './export-types'

/**
 * Encodes rendered frames off the main thread so the page stays responsive.
 * GIF: gifenc with a per-frame 256-colour palette.
 * MP4: H.264 through the browser's WebCodecs encoder, muxed by Mediabunny.
 */
declare const self: DedicatedWorkerGlobalScope

interface Encoder {
  add(bitmap: ImageBitmap, index: number): Promise<void>
  finish(): Promise<{ bytes: ArrayBuffer; mimeType: string }>
}

let encoder: Encoder | null = null

function post(message: EncoderResponse, transfer: Transferable[] = []) {
  self.postMessage(message, transfer)
}

function drawToCanvas(canvas: OffscreenCanvas, bitmap: ImageBitmap) {
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('2D canvas is not available in this browser.')
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return context
}

async function createGifEncoder(width: number, height: number, fps: number): Promise<Encoder> {
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc')
  const gif = GIFEncoder()
  const canvas = new OffscreenCanvas(width, height)
  const delay = Math.round(1000 / fps)
  return {
    async add(bitmap) {
      const context = drawToCanvas(canvas, bitmap)
      const { data } = context.getImageData(0, 0, width, height)
      const palette = quantize(data, 256)
      gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay, repeat: 0 })
    },
    async finish() {
      gif.finish()
      const bytes = gif.bytes()
      return { bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, mimeType: 'image/gif' }
    },
  }
}

async function createMp4Encoder(width: number, height: number, fps: number): Promise<Encoder> {
  const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, QUALITY_HIGH, canEncodeVideo } = await import('mediabunny')
  if (!(await canEncodeVideo('avc', { width, height, bitrate: QUALITY_HIGH }))) {
    throw new Error('This browser cannot encode MP4 (H.264) video. Try Chrome or Edge, or export a GIF.')
  }
  const canvas = new OffscreenCanvas(width, height)
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })
  const source = new CanvasSource(canvas, { codec: 'avc', bitrate: QUALITY_HIGH, keyFrameInterval: 2 })
  output.addVideoTrack(source, { frameRate: fps })
  await output.start()
  return {
    async add(bitmap, index) {
      drawToCanvas(canvas, bitmap)
      await source.add(index / fps, 1 / fps)
    },
    async finish() {
      source.close()
      await output.finalize()
      const buffer = output.target.buffer
      if (!buffer) throw new Error('The video could not be finalised.')
      return { bytes: buffer, mimeType: 'video/mp4' }
    },
  }
}

self.onmessage = async (event: MessageEvent<EncoderRequest>) => {
  const message = event.data
  try {
    if (message.type === 'start') {
      encoder =
        message.format === 'gif'
          ? await createGifEncoder(message.width, message.height, message.fps)
          : await createMp4Encoder(message.width, message.height, message.fps)
      post({ type: 'ready' })
    } else if (message.type === 'frame') {
      if (!encoder) throw new Error('Encoder not started.')
      await encoder.add(message.bitmap, message.index)
      post({ type: 'frame-done', index: message.index })
    } else if (message.type === 'finish') {
      if (!encoder) throw new Error('Encoder not started.')
      const result = await encoder.finish()
      encoder = null
      post({ type: 'done', ...result }, [result.bytes])
    }
  } catch (error) {
    encoder = null
    post({ type: 'error', message: error instanceof Error ? error.message : 'Encoding failed.' })
  }
}
