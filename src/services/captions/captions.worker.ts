/// <reference lib="webworker" />
import { env, pipeline } from '@huggingface/transformers'
import type { AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import type { CaptionRequest, CaptionResponse } from './caption-messages'

/**
 * Speech recognition on this computer. The model (OpenAI's Whisper, about
 * 77 MB) is downloaded from Hugging Face the first time and then kept in the
 * browser's cache. The sound itself never leaves this worker.
 */
declare const self: DedicatedWorkerGlobalScope

const MODEL = 'onnx-community/whisper-base_timestamped'
/** A fixed version, so the files can't change underneath the app. */
const EXPECTED_BYTES = 77_000_000
const REVISION = '608c49e61301901684bc36cac8f74b95ff6b5a8e'

env.allowLocalModels = false
// The engine comes with the app; its own caching loads code in a way the security policy forbids.
env.useWasmCache = false
if (env.backends.onnx.wasm) env.backends.onnx.wasm.wasmPaths = { wasm: wasmUrl }

let recognizer: AutomaticSpeechRecognitionPipeline | null = null

const post = (message: CaptionResponse) => self.postMessage(message)

async function load(): Promise<AutomaticSpeechRecognitionPipeline> {
  const files = new Map<string, { loaded: number; total: number }>()
  return pipeline('automatic-speech-recognition', MODEL, {
    revision: REVISION,
    device: 'wasm',
    dtype: 'q8',
    progress_callback: (progress) => {
      if (progress.status !== 'progress') return
      files.set(progress.file, { loaded: progress.loaded, total: progress.total })
      const all = [...files.values()]
      post({
        type: 'downloading',
        loaded: all.reduce((sum, file) => sum + file.loaded, 0),
        // The large files are only announced after the small ones have arrived.
        total: Math.max(EXPECTED_BYTES, all.reduce((sum, file) => sum + file.total, 0)),
      })
    },
  })
}

self.onmessage = async (event: MessageEvent<CaptionRequest>) => {
  const message = event.data
  try {
    recognizer ??= await load()
    if (message.type === 'load') return post({ type: 'ready' })
    const output = await recognizer(message.samples, { return_timestamps: 'word', language: message.language, task: 'transcribe' })
    const { chunks } = (Array.isArray(output) ? output[0] : output) as { chunks?: { text: string; timestamp: [number, number | null] }[] }
    const seconds = message.samples.length / 16_000
    post({ type: 'words', words: (chunks ?? []).map(({ text, timestamp: [start, end] }) => ({ text, start, end: Math.min(seconds, end ?? seconds) })) })
  } catch (error) {
    post({ type: 'error', message: error instanceof Error ? error.message : 'Speech recognition failed.' })
  }
}
