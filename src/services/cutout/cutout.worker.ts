/// <reference lib="webworker" />
import { AutoModel, env, Tensor } from '@huggingface/transformers'
import type { PreTrainedModel } from '@huggingface/transformers'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import type { CutoutModel, CutoutRequest, CutoutResponse } from './cutout-messages'

/**
 * Finds the people in a picture, on this computer. The model is downloaded from
 * Hugging Face the first time and then kept in the browser's cache. The pictures
 * never leave this worker.
 */
declare const self: DedicatedWorkerGlobalScope

/** Both are Apache 2.0. Fixed versions, so the files can't change underneath the app. */
const MODELS: Record<CutoutModel, { name: string; revision: string; bytes: number; normalize: (value: number) => number }> = {
  detailed: { name: 'onnx-community/ormbg-ONNX', revision: '034e2d884afbab897e10e78fc5bb566b29533fd6', bytes: 44_300_000, normalize: (value) => value / 255 },
  quick: { name: 'Xenova/modnet', revision: 'fa2fa546052fba4c08921230a26cc69a333fca12', bytes: 6_600_000, normalize: (value) => value / 127.5 - 1 },
}

env.allowLocalModels = false
// The engine comes with the app; its own caching loads code in a way the security policy forbids.
env.useWasmCache = false
if (env.backends.onnx.wasm) env.backends.onnx.wasm.wasmPaths = { wasm: wasmUrl }

let loaded: { model: PreTrainedModel; kind: CutoutModel } | null = null

const post = (message: CutoutResponse, transfer: Transferable[] = []) => self.postMessage(message, transfer)

async function load(kind: CutoutModel) {
  const { name, revision, bytes } = MODELS[kind]
  const model = await AutoModel.from_pretrained(name, {
    revision,
    device: 'wasm',
    dtype: 'q8',
    progress_callback: (progress) => {
      if (progress.status === 'progress') post({ type: 'downloading', loaded: Math.min(progress.loaded, bytes), total: Math.max(bytes, progress.total) })
    },
  })
  loaded = { model, kind }
}

async function find(pixels: Uint8ClampedArray, width: number, height: number): Promise<Uint8ClampedArray<ArrayBuffer>> {
  if (!loaded) throw new Error('The model is not loaded.')
  const { normalize } = MODELS[loaded.kind]
  const table = Float32Array.from({ length: 256 }, (_, value) => normalize(value))
  const size = width * height
  const input = new Float32Array(size * 3)
  for (let i = 0; i < size; i += 1) {
    input[i] = table[pixels[i * 4]]
    input[size + i] = table[pixels[i * 4 + 1]]
    input[size * 2 + i] = table[pixels[i * 4 + 2]]
  }
  const session = Object.values(loaded.model.sessions as Record<string, { inputNames: string[]; outputNames: string[] }>)[0]
  const output = (await loaded.model({ [session.inputNames[0]]: new Tensor('float32', input, [1, 3, height, width]) })) as Record<string, Tensor>
  const found = output[session.outputNames[0]].data as Float32Array
  const mask = new Uint8ClampedArray(size)
  for (let i = 0; i < size; i += 1) mask[i] = found[i] * 255
  return mask
}

self.onmessage = async ({ data }: MessageEvent<CutoutRequest>) => {
  try {
    if (data.type === 'load') {
      await load(data.model)
      return post({ type: 'ready' })
    }
    const mask = await find(data.pixels, data.width, data.height)
    post({ type: 'mask', mask, width: data.width, height: data.height }, [mask.buffer])
  } catch (error) {
    post({ type: 'error', message: error instanceof Error ? error.message : 'The background could not be found.' })
  }
}
