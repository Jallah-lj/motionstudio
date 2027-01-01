/// <reference lib="webworker" />
// Imported up front, so the build puts everything in this one file. As separate files they
// import this one back, and Safari then runs it a second time.
import { GIFEncoder, applyPalette, quantize } from 'gifenc'
import { AudioSample, AudioSampleSource, BlobSource, BufferTarget, canEncodeAudio, canEncodeVideo, CanvasSource, EncodedPacketSink, EncodedVideoPacketSource, Input, MP4, Mp4OutputFormat, Output, QUALITY_HIGH, StreamTarget } from 'mediabunny'
import { masterBitrate, VIDEO_CODECS } from './export-types'
import type { AudioFormat, EncoderChoice, EncoderRequest, EncoderResponse, VideoCodecName } from './export-types'

/**
 * Encodes rendered frames off the main thread so the page stays responsive.
 * GIF: gifenc with a per-frame 256-colour palette.
 * MP4: H.264 through the browser's WebCodecs encoder, muxed by Mediabunny. Made in
 * parts, so a phone that stops the encoder only costs the part it was working on.
 * Sizes H.264 can't reach (8K, usually) fall back to newer codecs in the same MP4 file.
 */
declare const self: DedicatedWorkerGlobalScope & { encoderReady?: boolean }

interface Encoder {
  add(bitmap: ImageBitmap, index: number): Promise<void>
  finish(): Promise<Blob>
}

let encoder: Encoder | null = null
let joiner: Joiner | null = null
/** Why the encoder stopped, so later messages report the cause and not just that it is gone. */
let failure: string | null = null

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

function createGifEncoder(width: number, height: number, fps: number): Encoder {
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
      return new Blob([gif.bytes() as Uint8Array<ArrayBuffer>], { type: 'image/gif' })
    },
  }
}

async function findVideoCodec(width: number, height: number): Promise<VideoCodecName | null> {
  for (const codec of VIDEO_CODECS) if (await canEncodeVideo(codec, { width, height, bitrate: QUALITY_HIGH })) return codec
  return null
}

const AUDIO_BITRATE = 192_000

/** Some phones never answer when their encoder can't start. */
const TRIAL_MS = 8000
const ACCELERATION = ['no-preference', 'prefer-software', 'prefer-hardware'] as const

async function works(trial: () => Promise<void>): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('No answer from the encoder.')), TRIAL_MS)
    })
    await Promise.race([trial(), late])
    return true
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error)
    return false
  } finally {
    clearTimeout(timer)
  }
}

/** Browsers may promise a format and then fail to encode it, so a few real frames are encoded first. */
async function findWorkingVideo(canvas: OffscreenCanvas, fps: number, bitrate: number | typeof QUALITY_HIGH = QUALITY_HIGH) {
  const { width, height } = canvas
  for (const codec of VIDEO_CODECS) {
    for (const hardwareAcceleration of ACCELERATION) {
      if (!(await canEncodeVideo(codec, { width, height, bitrate, hardwareAcceleration }))) continue
      const ok = await works(async () => {
        const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() })
        const source = new CanvasSource(canvas, { codec, bitrate, hardwareAcceleration })
        output.addVideoTrack(source, { frameRate: fps })
        await output.start()
        for (let index = 0; index < 3; index += 1) await source.add(index / fps, 1 / fps)
        await output.finalize()
      })
      if (ok) return { codec, hardwareAcceleration }
    }
  }
  return null
}

async function findWorkingAudio({ channelCount, sampleRate }: AudioFormat) {
  for (const codec of ['aac', 'opus'] as const) {
    if (!(await canEncodeAudio(codec, { numberOfChannels: channelCount, sampleRate, bitrate: AUDIO_BITRATE }))) continue
    const ok = await works(async () => {
      const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() })
      const source = new AudioSampleSource({ codec, bitrate: AUDIO_BITRATE })
      output.addAudioTrack(source)
      await output.start()
      const sample = new AudioSample({ data: new Float32Array((sampleRate / 2) * channelCount), format: 'f32-planar', numberOfChannels: channelCount, sampleRate, timestamp: 0 })
      await source.add(sample)
      sample.close()
      await output.finalize()
    })
    if (ok) return codec
  }
  return null
}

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

async function chooseEncoder(width: number, height: number, fps: number, audio: AudioFormat | null, master = false): Promise<EncoderChoice> {
  const canvas = new OffscreenCanvas(width, height)
  // Without a context a canvas has no picture to try the encoder with.
  if (!canvas.getContext('2d', { willReadFrequently: true })) throw new Error('2D canvas is not available in this browser.')
  const videoBitrate = masterBitrate(width, height, fps)
  const rich = master ? await findWorkingVideo(canvas, fps, videoBitrate) : null
  // A device that cannot manage a master still makes the usual file.
  const video = rich ? { ...rich, videoBitrate } : await findWorkingVideo(canvas, fps)
  if (!video) throw new Error(`This device could not make a ${width} × ${height} video${failure ? ` (${failure})` : ''}.`)
  const audioCodec = audio && (await findWorkingAudio(audio))
  failure = null
  return { ...video, audioCodec }
}

/** Encodes the pictures into short MP4s without sound, each of which can be played on its own. */
function createPartEncoder(width: number, height: number, fps: number, { codec, hardwareAcceleration, videoBitrate }: EncoderChoice): Encoder {
  const canvas = new OffscreenCanvas(width, height)
  if (!canvas.getContext('2d', { willReadFrequently: true })) throw new Error('2D canvas is not available in this browser.')
  let part: { output: Output; target: BufferTarget; source: CanvasSource; from: number } | null = null
  return {
    async add(bitmap, index) {
      drawToCanvas(canvas, bitmap)
      if (!part) {
        const target = new BufferTarget()
        const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
        const source = new CanvasSource(canvas, { codec, bitrate: videoBitrate ?? QUALITY_HIGH, keyFrameInterval: 2, hardwareAcceleration })
        output.addVideoTrack(source, { frameRate: fps })
        part = { output, target, source, from: index }
        await output.start()
      }
      await part.source.add((index - part.from) / fps, 1 / fps)
    },
    async finish() {
      if (!part) throw new Error('This part of the video is empty.')
      const { output, target } = part
      part = null
      await output.finalize()
      if (!target.buffer) throw new Error('The video could not be finalised.')
      return new Blob([target.buffer], { type: 'video/mp4' })
    },
  }
}

interface Joiner {
  addPart(file: Blob, from: number): Promise<void>
  addAudio(channels: Float32Array<ArrayBuffer>[]): Promise<void>
  finish(): Promise<Blob>
}

const sameBytes = (a: AllowSharedBufferSource | undefined, b: AllowSharedBufferSource | undefined) => {
  if (!a || !b) return a === b
  const bytes = (source: AllowSharedBufferSource) => (ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source))
  const [first, second] = [bytes(a), bytes(b)]
  return first.length === second.length && first.every((value, index) => value === second[index])
}

/** Puts the parts one after another without encoding them again, and adds the sound. */
async function createJoiner({ codec, audioCodec }: EncoderChoice, fps: number, frames: number, audio: AudioFormat | null): Promise<Joiner> {
  const buffer = frames / fps <= IN_MEMORY_SECONDS ? new BufferTarget() : null
  const collector = new BlobCollector()
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: buffer ? 'in-memory' : false }),
    target: buffer ?? new StreamTarget(new WritableStream({ write: ({ data, position }: { data: Uint8Array; position: number }) => collector.write(data, position) }), { chunked: true }),
  })
  const video = new EncodedVideoPacketSource(codec)
  output.addVideoTrack(video, { frameRate: fps })
  let audioSource: AudioSampleSource | null = null
  if (audioCodec && audio) {
    audioSource = new AudioSampleSource({ codec: audioCodec, bitrate: AUDIO_BITRATE })
    output.addAudioTrack(audioSource)
  }
  await output.start()

  let written = 0
  let config: VideoDecoderConfig | null = null

  return {
    async addPart(file, from) {
      const input = new Input({ source: new BlobSource(file), formats: [MP4] })
      try {
        const track = await input.getPrimaryVideoTrack()
        const own = await track?.getDecoderConfig()
        if (!track || !own) throw new Error('A part of the video could not be read.')
        // One file has one description of its pictures, so every part must have been made alike.
        if (config && !sameBytes(config.description, own.description)) throw new Error('The encoder changed during the export.')
        config ??= own
        for await (const packet of new EncodedPacketSink(track).packets()) await video.add(packet.clone({ timestamp: packet.timestamp + from / fps }), { decoderConfig: config })
      } finally {
        input.dispose()
      }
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
      video.close()
      audioSource?.close()
      await output.finalize()
      if (!buffer) return collector.finish('video/mp4')
      if (!buffer.buffer) throw new Error('The video could not be finalised.')
      return new Blob([buffer.buffer], { type: 'video/mp4' })
    },
  }
}

const stopped = () => new Error(failure ?? 'The video encoder stopped.')

async function handle(event: MessageEvent<EncoderRequest>): Promise<void> {
  const message = event.data
  try {
    if (message.type === 'probe') {
      post({ type: 'probed', codec: await findVideoCodec(message.width, message.height) })
    } else if (message.type === 'start') {
      const { width, height, fps } = message
      if (message.format === 'gif') {
        encoder = createGifEncoder(width, height, fps)
        post({ type: 'ready', choice: null })
      } else {
        const choice = message.choice ?? (await chooseEncoder(width, height, fps, message.audio, message.master))
        encoder = createPartEncoder(width, height, fps, choice)
        post({ type: 'ready', choice })
      }
    } else if (message.type === 'frame') {
      if (!encoder) throw stopped()
      await encoder.add(message.bitmap, message.index)
      post({ type: 'frame-done', index: message.index })
    } else if (message.type === 'end-part') {
      if (!encoder) throw stopped()
      post({ type: 'part', file: await encoder.finish() })
    } else if (message.type === 'join') {
      joiner = await createJoiner(message.choice, message.fps, message.frames, message.audio)
      post({ type: 'joining' })
    } else if (message.type === 'audio') {
      if (!joiner) throw stopped()
      await joiner.addAudio(message.channels)
      post({ type: 'audio-done' })
    } else if (message.type === 'add-part') {
      if (!joiner) throw stopped()
      await joiner.addPart(message.file, message.from)
      post({ type: 'part-added' })
    } else if (message.type === 'finish') {
      const maker = joiner ?? encoder
      if (!maker) throw stopped()
      const file = await maker.finish()
      encoder = joiner = null
      post({ type: 'done', file })
    }
  } catch (error) {
    encoder = joiner = null
    failure = error instanceof Error && error.message ? error.message : 'Encoding failed.'
    post({ type: 'error', message: failure })
  }
}

// A second copy of this file would take over the messages without knowing the encoder that was started.
if (!self.encoderReady) {
  self.encoderReady = true
  self.onmessage = (event: MessageEvent<EncoderRequest>) => void handle(event)
}
