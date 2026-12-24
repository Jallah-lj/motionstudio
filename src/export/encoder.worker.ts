/// <reference lib="webworker" />
import type { MixedAudio } from '../audio/mixer'
import { VIDEO_CODECS } from './export-types'
import type { EncoderRequest, EncoderResponse, VideoCodecName } from './export-types'

/**
 * Encodes rendered frames off the main thread so the page stays responsive.
 * GIF: gifenc with a per-frame 256-colour palette.
 * MP4: H.264 through the browser's WebCodecs encoder, muxed by Mediabunny.
 * Sizes H.264 can't reach (8K, usually) fall back to newer codecs in the same MP4 file.
 */
declare const self: DedicatedWorkerGlobalScope

interface Encoder {
  codec: VideoCodecName | null
  hasAudio: boolean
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
    codec: null,
    hasAudio: false,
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

async function findVideoCodec(width: number, height: number): Promise<VideoCodecName | null> {
  const { canEncodeVideo, QUALITY_HIGH } = await import('mediabunny')
  for (const codec of VIDEO_CODECS) if (await canEncodeVideo(codec, { width, height, bitrate: QUALITY_HIGH })) return codec
  return null
}

const AUDIO_BITRATE = 192_000

async function createMp4Encoder(width: number, height: number, fps: number, audio: MixedAudio | null): Promise<Encoder> {
  const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, QUALITY_HIGH, AudioSample, AudioSampleSource, canEncodeAudio } = await import('mediabunny')
  const codec = await findVideoCodec(width, height)
  if (!codec) throw new Error(`This computer cannot encode ${width} × ${height} video. Choose a smaller size, or try Chrome or Edge.`)
  const canvas = new OffscreenCanvas(width, height)
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })
  const source = new CanvasSource(canvas, { codec, bitrate: QUALITY_HIGH, keyFrameInterval: 2 })
  output.addVideoTrack(source, { frameRate: fps })
  let audioSource: InstanceType<typeof AudioSampleSource> | null = null
  if (audio) {
    const options = { numberOfChannels: audio.channels.length, sampleRate: audio.sampleRate, bitrate: AUDIO_BITRATE }
    const audioCodec = (await canEncodeAudio('aac', options)) ? 'aac' : (await canEncodeAudio('opus', options)) ? 'opus' : null
    if (audioCodec) {
      audioSource = new AudioSampleSource({ codec: audioCodec, bitrate: AUDIO_BITRATE })
      output.addAudioTrack(audioSource)
    }
  }
  await output.start()

  let written = 0
  /** Feeds sound alongside the pictures, so neither track piles up in memory. */
  const addAudioUntil = async (seconds: number) => {
    if (!audio || !audioSource) return
    const length = audio.channels[0].length
    const end = Math.min(length, Math.round(seconds * audio.sampleRate))
    if (end <= written) return
    const count = end - written
    const data = new Float32Array(count * audio.channels.length)
    audio.channels.forEach((channel, index) => data.set(channel.subarray(written, end), index * count))
    const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: audio.channels.length, sampleRate: audio.sampleRate, timestamp: written / audio.sampleRate })
    written = end
    await audioSource.add(sample)
    sample.close()
  }

  return {
    codec,
    hasAudio: audioSource !== null,
    async add(bitmap, index) {
      drawToCanvas(canvas, bitmap)
      await source.add(index / fps, 1 / fps)
      await addAudioUntil((index + 1) / fps)
    },
    async finish() {
      source.close()
      await addAudioUntil(Infinity)
      audioSource?.close()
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
    if (message.type === 'probe') {
      post({ type: 'probed', codec: await findVideoCodec(message.width, message.height) })
    } else if (message.type === 'start') {
      encoder =
        message.format === 'gif'
          ? await createGifEncoder(message.width, message.height, message.fps)
          : await createMp4Encoder(message.width, message.height, message.fps, message.audio)
      post({ type: 'ready', codec: encoder.codec, hasAudio: encoder.hasAudio })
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
