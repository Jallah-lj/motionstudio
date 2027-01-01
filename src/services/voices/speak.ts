import type { VoiceRequest, VoiceResponse } from './voice-messages'

/** Ready-made voices. All of them speak English. */
export const VOICES = [1, 2, 3, 4, 5].flatMap((number) => [
  { id: `F${number}`, name: `Woman ${number}` },
  { id: `M${number}`, name: `Man ${number}` },
]).sort((a, b) => a.id.localeCompare(b.id))

export interface SpeakProgress {
  stage: 'download' | 'speak'
  /** 0..1 */
  done: number
}

export interface Speech {
  samples: Float32Array<ArrayBuffer>
  rate: number
}

let worker: Worker | null = null
let resting: ReturnType<typeof setTimeout> | undefined
/** The voices fill a lot of memory, so they go when nobody has asked for a while. */
const REST_MS = 120_000

function stop(): void {
  worker?.terminate()
  worker = null
}

/** One after the other: the worker can only do one thing at a time. */
let queue: Promise<unknown> = Promise.resolve()

/** Reads texts aloud, one result for each. */
export function speak(texts: readonly string[], { voice, speed }: { voice: string; speed: number }, onProgress: (progress: SpeakProgress) => void, signal: AbortSignal): Promise<Speech[]> {
  const job = queue.then(async () => {
    signal.throwIfAborted()
    clearTimeout(resting)
    const current = (worker ??= new Worker(new URL('./voice.worker.ts', import.meta.url), { type: 'module' }))
    const ask = (request: VoiceRequest) =>
      new Promise<VoiceResponse>((resolve, reject) => {
        const cancel = () => {
          // What it is working on can't be stopped any other way.
          stop()
          reject(new DOMException('Cancelled', 'AbortError'))
        }
        if (signal.aborted) return cancel()
        signal.addEventListener('abort', cancel, { once: true })
        const done = () => signal.removeEventListener('abort', cancel)
        current.onerror = (event) => {
          done()
          stop()
          reject(new Error(event.message || 'The voice stopped unexpectedly.'))
        }
        current.onmessage = ({ data }: MessageEvent<VoiceResponse>) => {
          if (data.type === 'downloading') return onProgress({ stage: 'download', done: data.total > 0 ? Math.min(1, data.loaded / data.total) : 0 })
          done()
          if (data.type === 'error') reject(new Error(data.message))
          else resolve(data)
        }
        current.postMessage(request)
      })
    try {
      onProgress({ stage: 'download', done: 0 })
      await ask({ type: 'load' })
      const result: Speech[] = []
      for (const [index, text] of texts.entries()) {
        onProgress({ stage: 'speak', done: index / texts.length })
        const reply = await ask({ type: 'speak', text, voice, speed })
        if (reply.type === 'spoken') result.push(trimmed(reply))
      }
      return result
    } finally {
      clearTimeout(resting)
      resting = setTimeout(stop, REST_MS)
    }
  })
  queue = job.catch(() => undefined)
  return job
}

/** Without the silence before and after, and never louder than a sound can be. */
export function trimmed({ samples, rate }: Speech): Speech {
  let [from, to, loudest] = [0, samples.length, 0]
  for (const sample of samples) loudest = Math.max(loudest, Math.abs(sample))
  const edge = loudest * 0.02
  while (from < to && Math.abs(samples[from]) <= edge) from += 1
  while (to > from && Math.abs(samples[to - 1]) <= edge) to -= 1
  const room = Math.round(rate * 0.04)
  const part = samples.slice(Math.max(0, from - room), Math.min(samples.length, to + room))
  const gain = loudest > 0 ? 0.89 / loudest : 1
  return { samples: part.map((sample) => sample * gain), rate }
}
