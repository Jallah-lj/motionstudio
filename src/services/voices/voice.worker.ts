/// <reference lib="webworker" />
import { env, pipeline } from '@huggingface/transformers'
import type { TextToAudioPipeline } from '@huggingface/transformers'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import type { VoiceRequest, VoiceResponse } from './voice-messages'

/**
 * Reads text aloud on this computer. The voices (Supertonic, OpenRAIL-M licence)
 * are downloaded from Hugging Face the first time and then kept in the
 * browser's cache. The text itself never leaves this worker.
 */
declare const self: DedicatedWorkerGlobalScope

const MODEL = 'onnx-community/Supertonic-TTS-ONNX'
/** A fixed version, so the files can't change underneath the app. */
const REVISION = 'cff123c84b0655d9d647641f1b532c3cbb8f7faa'
const EXPECTED_BYTES = 263_000_000
/** More steps sound cleaner and take longer. */
const STEPS = 8

env.allowLocalModels = false
// The engine comes with the app; its own caching loads code in a way the security policy forbids.
env.useWasmCache = false
if (env.backends.onnx.wasm) env.backends.onnx.wasm.wasmPaths = { wasm: wasmUrl }

const post = (message: VoiceResponse, transfer: Transferable[] = []) => self.postMessage(message, transfer)
let speaker: Promise<TextToAudioPipeline> | null = null
const styles = new Map<string, Float32Array>()

function load(): Promise<TextToAudioPipeline> {
  const files = new Map<string, { loaded: number; total: number }>()
  return pipeline('text-to-speech', MODEL, {
    revision: REVISION,
    device: 'wasm',
    dtype: 'fp32',
    progress_callback: (progress) => {
      if (progress.status !== 'progress') return
      files.set(progress.file, { loaded: progress.loaded, total: progress.total })
      const all = [...files.values()]
      post({ type: 'downloading', loaded: all.reduce((sum, file) => sum + file.loaded, 0), total: Math.max(EXPECTED_BYTES, all.reduce((sum, file) => sum + file.total, 0)) })
    },
  })
}

async function styleOf(voice: string): Promise<Float32Array> {
  const known = styles.get(voice)
  if (known) return known
  const response = await fetch(`https://huggingface.co/${MODEL}/resolve/${REVISION}/voices/${voice}.bin`)
  if (!response.ok) throw new Error(`The voice could not be downloaded (${response.status}).`)
  const style = new Float32Array(await response.arrayBuffer())
  styles.set(voice, style)
  return style
}

self.onmessage = async (event: MessageEvent<VoiceRequest>) => {
  const message = event.data
  try {
    speaker ??= load()
    const speak = await speaker.catch((error: unknown) => {
      speaker = null
      throw error
    })
    if (message.type === 'load') return post({ type: 'ready' })
    const output = await speak(message.text, { speaker_embeddings: await styleOf(message.voice), num_inference_steps: STEPS, speed: message.speed })
    const samples = new Float32Array((Array.isArray(output) ? output[0] : output).audio as Float32Array)
    post({ type: 'spoken', samples, rate: output.sampling_rate }, [samples.buffer])
  } catch (error) {
    post({ type: 'error', message: error instanceof Error ? error.message : 'The voice stopped unexpectedly.' })
  }
}
