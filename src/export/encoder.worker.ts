/// <reference lib="webworker" />
import { VIDEO_CODECS } from './export-types'
import type { AudioFormat, EncoderRequest, EncoderResponse, VideoCodecName } from './export-types'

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
  addAudio(channels: Float32Array<ArrayBuffer>[]): Promise<void>
  finish(): Promise<Blob>
}

let encoder: Encoder | null = null

function post(message: EncoderResponse) {
  self.postMessage(message)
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
    addAudio: () => Promise.resolve(),
    async finish() {
      gif.finish()
      return new Blob([gif.bytes() as Uint8Array<ArrayBuffer>], { type: 'image/gif' })
    },
  }
}

async function findVideoCodec(width: number, height: number): Promise<VideoCodecName | null> {
  const { canEncodeVideo, QUALITY_HIGH } = await import('mediabunny')
  for (const codec of VIDEO_CODECS) if (await canEncodeVideo(codec, { width, height, bitrate: QUALITY_HIGH })) return codec
  return null
}

const AUDIO_BITRATE = 192_000

/** Up to this length the file is finished in memory, which lets players start before all of it is downloaded. */
const IN_MEMORY_SECONDS = 180

/** Collects a file in pieces the browser can keep on disk, so long videos don't fill up the memory. */
class BlobCollector {
  private file = new Blob([])
  private pending: Uint8Array<ArrayBuffer>[] = []
  private pendingBytes = 0

  write(data: Uint8Array, position: number): void {
    if (position === this.file.size + this.pendingBytes) {
      this.pending.push(data.slice())
      this.pendingBytes += data.length
      if (this.pendingBytes > 32 * 1024 * 1024) this.flush()
      return
    }
    // Sizes near the start are only known at the end and get corrected then.
    this.flush()
    this.file = new Blob([this.file.slice(0, position), data.slice(), this.file.slice(position + data.length)])
  }

  private flush(): void {
    if (this.pendingBytes > 0) this.file = new Blob([this.file, ...this.pending])
    this.pending = []
    this.pendingBytes = 0
  }

  finish(type: string): Blob {
    this.flush()
    return this.file.slice(0, this.file.size, type)
  }
}

async function createMp4Encoder(width: number, height: number, fps: number, frames: number, audio: AudioFormat | null): Promise<Encoder> {
  const { Output, Mp4OutputFormat, BufferTarget, StreamTarget, CanvasSource, QUALITY_HIGH, AudioSample, AudioSampleSource, canEncodeAudio } = await import('mediabunny')
  const codec = await findVideoCodec(width, height)
  if (!codec) throw new Error(`This computer cannot encode ${width} × ${height} video. Choose a smaller size, or try Chrome or Edge.`)
  const canvas = new OffscreenCanvas(width, height)
  const buffer = frames / fps <= IN_MEMORY_SECONDS ? new BufferTarget() : null
  const collector = new BlobCollector()
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: buffer ? 'in-memory' : false }),
    target: buffer ?? new StreamTarget(new WritableStream({ write: ({ data, position }: { data: Uint8Array; position: number }) => collector.write(data, position) }), { chunked: true }),
  })
  const source = new CanvasSource(canvas, { codec, bitrate: QUALITY_HIGH, keyFrameInterval: 2 })
  output.addVideoTrack(source, { frameRate: fps })
  let audioSource: InstanceType<typeof AudioSampleSource> | null = null
  if (audio) {
    const options = { numberOfChannels: audio.channelCount, sampleRate: audio.sampleRate, bitrate: AUDIO_BITRATE }
    const audioCodec = (await canEncodeAudio('aac', options)) ? 'aac' : (await canEncodeAudio('opus', options)) ? 'opus' : null
    if (audioCodec) {
      audioSource = new AudioSampleSource({ codec: audioCodec, bitrate: AUDIO_BITRATE })
      output.addAudioTrack(audioSource)
    }
  }
  await output.start()

  let written = 0

  return {
    codec,
    hasAudio: audioSource !== null,
    async add(bitmap, index) {
      drawToCanvas(canvas, bitmap)
      await source.add(index / fps, 1 / fps)
    },
    async addAudio(channels) {
      if (!audio || !audioSource) return
      const { sampleRate } = audio
      // A second at a time, which is what encoders handle best.
      for (let from = 0; from < channels[0].length; from += sampleRate) {
        const parts = channels.map((channel) => channel.subarray(from, from + sampleRate))
        const count = parts[0].length
        const data = new Float32Array(count * parts.length)
        parts.forEach((part, index) => data.set(part, index * count))
        const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: parts.length, sampleRate, timestamp: written / sampleRate })
        written += count
        await audioSource.add(sample)
        sample.close()
      }
    },
    async finish() {
      source.close()
      audioSource?.close()
      await output.finalize()
      if (!buffer) return collector.finish('video/mp4')
      if (!buffer.buffer) throw new Error('The video could not be finalised.')
      return new Blob([buffer.buffer], { type: 'video/mp4' })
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
          : await createMp4Encoder(message.width, message.height, message.fps, message.frames, message.audio)
      post({ type: 'ready', codec: encoder.codec, hasAudio: encoder.hasAudio })
    } else if (message.type === 'audio') {
      if (!encoder) throw new Error('Encoder not started.')
      await encoder.addAudio(message.channels)
      post({ type: 'audio-done' })
    } else if (message.type === 'frame') {
      if (!encoder) throw new Error('Encoder not started.')
      await encoder.add(message.bitmap, message.index)
      post({ type: 'frame-done', index: message.index })
    } else if (message.type === 'finish') {
      if (!encoder) throw new Error('Encoder not started.')
      const file = await encoder.finish()
      encoder = null
      post({ type: 'done', file })
    }
  } catch (error) {
    encoder = null
    post({ type: 'error', message: error instanceof Error ? error.message : 'Encoding failed.' })
  }
}
