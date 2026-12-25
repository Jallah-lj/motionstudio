import { openSceneMix } from '../../audio/mixer'
import { captionLength, createCaptionLayer, wordsToCaptions } from '../../engine/captions'
import type { SpokenWord } from '../../engine/captions'
import type { CaptionStyle, Project, Scene, TextLayer } from '../../engine/types'
import { soundClips, videoSoundClips } from '../../engine/video-operations'
import { SPEECH_SAMPLE_RATE } from './caption-messages'
import type { CaptionRequest, CaptionResponse } from './caption-messages'

/** Languages offered, by the code the speech model uses. It knows more, but these are the ones it is good at. */
export const CAPTION_LANGUAGES = [
  ['en', 'English'], ['ar', 'Arabic'], ['zh', 'Chinese'], ['nl', 'Dutch'], ['fr', 'French'], ['de', 'German'], ['hi', 'Hindi'], ['id', 'Indonesian'],
  ['it', 'Italian'], ['ja', 'Japanese'], ['ko', 'Korean'], ['pl', 'Polish'], ['pt', 'Portuguese'], ['ru', 'Russian'], ['es', 'Spanish'], ['sw', 'Swahili'], ['tr', 'Turkish'], ['uk', 'Ukrainian'], ['vi', 'Vietnamese'],
] as const

export type CaptionSource = 'videos' | 'sounds' | 'all'

export interface CaptionProgress {
  stage: 'download' | 'listen'
  /** 0..1 */
  done: number
}

/** The model hears at most 30 seconds at once. */
const MAX_PIECE = 29
const MIN_PIECE = 20
/** Quieter than this is treated as silence, where the model tends to imagine words. */
const SILENCE = 0.003

function loudness(samples: Float32Array, from: number, to: number): number {
  let sum = 0
  for (let i = from; i < to; i += 1) sum += samples[i] * samples[i]
  return Math.sqrt(sum / Math.max(1, to - from))
}

/** Ends a piece at its quietest moment, so words are not cut in half. */
function quietestCut(samples: Float32Array): number {
  const step = SPEECH_SAMPLE_RATE / 5
  let best = samples.length
  let lowest = Infinity
  for (let start = MIN_PIECE * SPEECH_SAMPLE_RATE; start + step <= samples.length; start += step / 2) {
    const level = loudness(samples, start, start + step)
    if (level < lowest) {
      lowest = level
      best = start + step / 2
    }
  }
  return best
}

/** Listens to a scene and returns a layer with its captions, or null when nobody speaks. */
export async function makeCaptions(
  project: Project,
  scene: Scene,
  options: { source: CaptionSource; language: string; short: boolean; style: CaptionStyle | null },
  onProgress: (progress: CaptionProgress) => void,
  signal: AbortSignal,
): Promise<TextLayer | null> {
  const clips = options.source === 'videos' ? videoSoundClips(project, scene) : options.source === 'sounds' ? scene.audio : soundClips(project, scene)
  const mix = openSceneMix(project, scene, clips, SPEECH_SAMPLE_RATE, 1)
  if (!mix) throw new Error('There is no sound to listen to.')
  const worker = new Worker(new URL('./captions.worker.ts', import.meta.url), { type: 'module' })
  const stop = () => worker.terminate()
  signal.addEventListener('abort', stop)
  const ask = (request: CaptionRequest, transfer: Transferable[] = []) =>
    new Promise<CaptionResponse>((resolve, reject) => {
      const cancel = () => reject(new DOMException('Cancelled', 'AbortError'))
      if (signal.aborted) return cancel()
      signal.addEventListener('abort', cancel, { once: true })
      worker.onerror = (event) => reject(new Error(event.message || 'Speech recognition stopped unexpectedly.'))
      worker.onmessage = (event: MessageEvent<CaptionResponse>) => {
        const message = event.data
        if (message.type === 'downloading') return onProgress({ stage: 'download', done: message.total > 0 ? message.loaded / message.total : 0 })
        signal.removeEventListener('abort', cancel)
        if (message.type === 'error') reject(new Error(message.message))
        else resolve(message)
      }
      worker.postMessage(request, transfer)
    })

  try {
    onProgress({ stage: 'download', done: 0 })
    await ask({ type: 'load' })
    const words: SpokenWord[] = []
    let from = 0
    while (from < mix.duration - 0.1) {
      onProgress({ stage: 'listen', done: from / mix.duration })
      const to = Math.min(mix.duration, from + MAX_PIECE)
      const [heard] = await mix.render(from, to)
      const samples = heard.slice(0, to < mix.duration ? quietestCut(heard) : heard.length)
      const seconds = samples.length / SPEECH_SAMPLE_RATE
      if (loudness(samples, 0, samples.length) > SILENCE) {
        const reply = await ask({ type: 'transcribe', samples, language: options.language }, [samples.buffer])
        if (reply.type === 'words') words.push(...reply.words.map((word) => ({ ...word, start: word.start + from, end: word.end + from })))
      }
      from += seconds
    }
    if (mix.failed.size > 0 && words.length === 0) throw new Error(`These sounds could not be read: ${[...mix.failed].join(', ')}.`)
    const captions = wordsToCaptions(words, project.fps, captionLength(project, options.short))
    return captions.length > 0 ? createCaptionLayer(project, captions, options.style) : null
  } finally {
    signal.removeEventListener('abort', stop)
    worker.terminate()
  }
}
