import type { GenreId } from './genres'

export interface SongRequest {
  id: number
  genre: GenreId
  seed: number
  seconds: number
}
export type SongResponse = { id: number; channels: Float32Array<ArrayBuffer>[] } | { id: number; error: string }

let worker: Worker | null = null
let count = 0
const waiting = new Map<number, { resolve: (channels: Float32Array<ArrayBuffer>[]) => void; reject: (error: Error) => void }>()

/** Plays a song in the background, as it takes a few seconds during which the page must stay smooth. */
export function playOffThread(genre: GenreId, seed: number, seconds: number): Promise<Float32Array<ArrayBuffer>[]> {
  if (!worker) {
    worker = new Worker(new URL('./song.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<SongResponse>) => {
      const request = waiting.get(data.id)
      waiting.delete(data.id)
      if ('error' in data) request?.reject(new Error(data.error))
      else request?.resolve(data.channels)
    }
    worker.onerror = (event) => {
      for (const { reject } of waiting.values()) reject(new Error(event.message || 'The song could not be made.'))
      waiting.clear()
      worker?.terminate()
      worker = null
    }
  }
  const id = (count += 1)
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker!.postMessage({ id, genre, seed, seconds } satisfies SongRequest)
  })
}
