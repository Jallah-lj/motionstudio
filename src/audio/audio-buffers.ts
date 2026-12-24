import type { AudioAsset, Project, Scene } from '../engine/types'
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

/** Decodes every sound a scene uses. Sounds that can't be decoded are left out and reported by name. */
export async function loadSceneAudio(project: Project, scene: Scene): Promise<{ buffers: Map<string, AudioBuffer>; failed: string[] }> {
  const used = new Set(scene.audio.map((clip) => clip.assetId))
  const buffers = new Map<string, AudioBuffer>()
  const failed: string[] = []
  await Promise.all(
    project.audioAssets
      .filter((asset) => used.has(asset.id))
      .map(async (asset) => {
        try {
          buffers.set(asset.id, await decodeAsset(asset))
        } catch {
          failed.push(asset.name)
        }
      }),
  )
  return { buffers, failed }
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
