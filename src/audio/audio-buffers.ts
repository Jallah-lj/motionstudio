import { planClip } from '../engine/audio-operations'
import type { SoundClip } from '../engine/audio-operations'
import { sourceSeconds } from '../engine/clip-timing'
import { changesSamples } from '../engine/sound-settings'
import type { AudioAsset, Project, SoundEnhance, VideoAsset } from '../engine/types'
import { resampleAt } from './sound-processing'
import { mediaBlob } from '../media/media-library'
import { dataUrlToBytes } from './audio-data'

export const MIX_SAMPLE_RATE = 48_000

/** Assets are immutable, so each one is decoded once and forgotten along with the project. */
const decoded = new WeakMap<AudioAsset, Promise<AudioBuffer>>()

/** An offline context decodes without needing a click first, unlike a playing one. */
export function decodeAudioBytes(bytes: ArrayBuffer): Promise<AudioBuffer> {
  return new OfflineAudioContext(1, 1, MIX_SAMPLE_RATE).decodeAudioData(bytes)
}

export function decodeAsset(asset: AudioAsset): Promise<AudioBuffer> {
  let buffer = decoded.get(asset)
  if (!buffer) {
    buffer = decodeAudioBytes(dataUrlToBytes(asset.dataUrl).buffer)
    decoded.set(asset, buffer)
  }
  return buffer
}

/** Decoded sound, or a piece of it beginning `start` seconds into the file. */
export interface LoadedSound {
  buffer: AudioBuffer
  start: number
}

/** Recently used pieces of video sound. A whole film's sound would not fit in memory. */
const pieces = new Map<string, Promise<LoadedSound>>()
const MAX_PIECES = 16

async function decodeVideoPiece(asset: VideoAsset, from: number, to: number): Promise<LoadedSound> {
  const blob = mediaBlob(asset.id)
  if (!blob) throw new Error('The video file is missing.')
  const { ALL_FORMATS, AudioBufferSink, BlobSource, Input } = await import('mediabunny')
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
  try {
    const track = await input.getPrimaryAudioTrack()
    if (!track || !(await track.canDecode())) throw new Error('No decodable sound.')
    let result: AudioBuffer | null = null
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(from, to)) {
      const { sampleRate, numberOfChannels } = buffer
      result ??= new AudioBuffer({ length: Math.max(1, Math.ceil((to - from) * sampleRate)), sampleRate, numberOfChannels })
      const position = Math.round((timestamp - from) * sampleRate)
      const skip = Math.max(0, -position)
      for (let channel = 0; channel < Math.min(numberOfChannels, result.numberOfChannels); channel += 1) {
        const samples = buffer.getChannelData(channel).subarray(skip)
        if (position + skip < result.length) result.copyToChannel(samples.subarray(0, result.length - position - skip), channel, position + skip)
      }
    }
    // The sound can end before the picture does.
    return { buffer: result ?? new AudioBuffer({ length: 1, sampleRate: MIX_SAMPLE_RATE, numberOfChannels: 1 }), start: from }
  } finally {
    input.dispose()
  }
}

function videoPiece(asset: VideoAsset, from: number, to: number): Promise<LoadedSound> {
  // Whole seconds, so playing the same part again finds the same piece.
  const start = Math.floor(from)
  const end = Math.ceil(to)
  const key = `${asset.id}:${start}:${end}`
  const piece = pieces.get(key) ?? decodeVideoPiece(asset, start, end)
  pieces.delete(key)
  pieces.set(key, piece)
  piece.catch(() => pieces.delete(key))
  if (pieces.size > MAX_PIECES) pieces.delete(pieces.keys().next().value!)
  return piece
}

const sourceOf = (project: Project, id: string) => project.audioAssets.find((asset) => asset.id === id) ?? project.videoAssets.find((asset) => asset.id === id)

/** Part of a file's sound, by seconds in the file. The piece can be larger than asked for. */
export async function loadPiece(asset: AudioAsset | VideoAsset, from: number, to: number): Promise<LoadedSound> {
  return 'dataUrl' in asset ? { buffer: await decodeAsset(asset), start: 0 } : videoPiece(asset, Math.max(0, from), Math.max(0.05, to))
}

/** Seconds of sound before a piece that filters need to settle, so that pieces join without a click. */
const SETTLE_SECONDS = 1
const enhanced = new Map<string, Promise<LoadedSound>>()

/** A piece with the clip's improvements made, off the main thread. */
function enhancedPiece(asset: AudioAsset | VideoAsset, enhance: SoundEnhance, from: number, to: number): Promise<LoadedSound> {
  const start = Math.max(0, Math.floor(from) - SETTLE_SECONDS)
  const end = Math.ceil(to) + SETTLE_SECONDS
  // The level is only a volume and needs no new piece.
  const key = `${asset.id}:${start}:${end}:${JSON.stringify({ ...enhance, level: 0 })}`
  const make = async (): Promise<LoadedSound> => {
    const { buffer, start: begins } = await loadPiece(asset, start, end)
    const { sampleRate, numberOfChannels } = buffer
    const first = Math.min(buffer.length - 1, Math.max(0, Math.round((start - begins) * sampleRate)))
    const last = Math.min(buffer.length, first + Math.round((end - start) * sampleRate))
    const samples = Array.from({ length: numberOfChannels }, (_, channel) => buffer.getChannelData(channel).slice(first, last))
    const { enhanceOffThread } = await import('./enhance-client')
    const result = await enhanceOffThread(samples, sampleRate, enhance)
    const made = new AudioBuffer({ length: result[0].length, sampleRate, numberOfChannels })
    result.forEach((channel, index) => made.copyToChannel(channel, index))
    return { buffer: made, start: begins + first / sampleRate }
  }
  const piece = enhanced.get(key) ?? make()
  enhanced.delete(key)
  enhanced.set(key, piece)
  piece.catch(() => enhanced.delete(key))
  if (enhanced.size > MAX_PIECES) enhanced.delete(enhanced.keys().next().value!)
  return piece
}

function pieceFor(asset: AudioAsset | VideoAsset, enhance: SoundEnhance | undefined, from: number, to: number): Promise<LoadedSound> {
  return changesSamples(enhance) ? enhancedPiece(asset, enhance, from, to) : loadPiece(asset, from, to)
}

/** The sound of a clip that runs backwards or changes speed, from `from` to `to` seconds after it begins. */
async function retimedPiece(asset: AudioAsset | VideoAsset, clip: SoundClip, from: number, to: number): Promise<LoadedSound> {
  const timing = clip.timing!
  const secondsAt = (seconds: number) => sourceSeconds(timing, timing.begins + seconds * timing.fps, timing.fps)
  const ends = [secondsAt(from), secondsAt(to)]
  const { buffer, start } = await pieceFor(asset, clip.enhance, Math.max(0, Math.min(...ends)), Math.max(0.05, Math.max(...ends)))
  const length = Math.max(1, Math.ceil((to - from) * MIX_SAMPLE_RATE))
  const made = new AudioBuffer({ length, sampleRate: MIX_SAMPLE_RATE, numberOfChannels: buffer.numberOfChannels })
  // The position is worked out now and then and in a straight line between; that can't be heard.
  const STEP = 128
  const places = new Float64Array(Math.ceil(length / STEP) + 1).map((_, index) => (secondsAt(from + (index * STEP) / MIX_SAMPLE_RATE) - start) * buffer.sampleRate)
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) made.copyToChannel(resampleAt(buffer.getChannelData(channel), places, STEP, length), channel)
  return { buffer: made, start: from }
}

/** Decodes what is heard between two moments of a scene, by clip id. Sounds that can't be decoded are left out and reported by name. */
export async function loadSounds(project: Project, clips: readonly SoundClip[], from: number, to: number): Promise<{ sounds: Map<string, LoadedSound>; failed: string[] }> {
  const sounds = new Map<string, LoadedSound>()
  const failed = new Set<string>()
  await Promise.all(
    clips.map(async (clip) => {
      const plan = planClip(clip, project.fps, from, to)
      if (!plan) return
      const asset = sourceOf(project, clip.assetId)
      if (!asset) return
      const end = plan.offset + plan.length * plan.speed
      try {
        sounds.set(clip.id, await (clip.timing ? retimedPiece(asset, clip, plan.offset, end) : pieceFor(asset, clip.enhance, plan.offset, end)))
      } catch (error) {
        console.warn('A sound could not be read', error)
        failed.add(asset.name)
      }
    }),
  )
  return { sounds, failed: [...failed] }
}

export const PEAKS_PER_SECOND = 50
const peakCache = new WeakMap<AudioBuffer, Float32Array>()

/** Loudest sample in each slice, for drawing waveforms. */
export function waveformPeaks(buffer: AudioBuffer): Float32Array {
  const cached = peakCache.get(buffer)
  if (cached) return cached
  const samples = buffer.getChannelData(0)
  const slice = Math.floor(buffer.sampleRate / PEAKS_PER_SECOND)
  const peaks = new Float32Array(Math.ceil(samples.length / slice))
  for (let i = 0; i < samples.length; i += 1) {
    const index = Math.floor(i / slice)
    const level = Math.abs(samples[i])
    if (level > peaks[index]) peaks[index] = level
  }
  peakCache.set(buffer, peaks)
  return peaks
}
