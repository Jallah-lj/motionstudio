import { planClip } from '../engine/audio-operations'
import type { SoundClip } from '../engine/audio-operations'
import type { AudioAsset, Project, VideoAsset } from '../engine/types'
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

/** Decodes what is heard between two moments of a scene, by clip id. Sounds that can't be decoded are left out and reported by name. */
export async function loadSounds(project: Project, clips: readonly SoundClip[], from: number, to: number): Promise<{ sounds: Map<string, LoadedSound>; failed: string[] }> {
  const sounds = new Map<string, LoadedSound>()
  const failed = new Set<string>()
  const assets = new Map(project.audioAssets.map((asset) => [asset.id, asset]))
  const videos = new Map(project.videoAssets.map((asset) => [asset.id, asset]))
  await Promise.all(
    clips.map(async (clip) => {
      const plan = planClip(clip, project.fps, from, to)
      if (!plan) return
      const asset = assets.get(clip.assetId)
      const video = videos.get(clip.assetId)
      try {
        if (asset) sounds.set(clip.id, { buffer: await decodeAsset(asset), start: 0 })
        else if (video) sounds.set(clip.id, await videoPiece(video, plan.offset, plan.offset + plan.length * plan.speed))
      } catch {
        failed.add(asset?.name ?? video?.name ?? clip.name)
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
