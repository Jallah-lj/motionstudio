import type { SoundEnhance } from '../engine/types'
import type { Samples } from './sound-processing'

export interface EnhanceRequest {
  id: number
  channels: Samples[]
  sampleRate: number
  enhance: SoundEnhance
}
export type EnhanceResponse = { id: number; channels: Samples[] } | { id: number; error: string }

let worker: Worker | null = null
let count = 0
const waiting = new Map<number, { resolve: (channels: Samples[]) => void; reject: (error: Error) => void }>()

/** Improving a sound takes a moment, during which the editor must stay smooth. */
export function enhanceOffThread(channels: Samples[], sampleRate: number, enhance: SoundEnhance): Promise<Samples[]> {
  if (!worker) {
    worker = new Worker(new URL('./enhance.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<EnhanceResponse>) => {
      const request = waiting.get(data.id)
      waiting.delete(data.id)
      if ('error' in data) request?.reject(new Error(data.error))
      else request?.resolve(data.channels)
    }
    worker.onerror = (event) => {
      for (const { reject } of waiting.values()) reject(new Error(event.message || 'The sound could not be improved.'))
      waiting.clear()
      worker?.terminate()
      worker = null
    }
  }
  const id = (count += 1)
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker!.postMessage({ id, channels, sampleRate, enhance } satisfies EnhanceRequest, channels.map(({ buffer }) => buffer))
  })
}
