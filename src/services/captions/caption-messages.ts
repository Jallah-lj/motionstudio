export type CaptionRequest = { type: 'load' } | { type: 'transcribe'; samples: Float32Array<ArrayBuffer>; language: string }

export type CaptionResponse =
  | { type: 'downloading'; loaded: number; total: number }
  | { type: 'ready' }
  | { type: 'words'; words: { text: string; start: number; end: number }[] }
  | { type: 'error'; message: string }

/** What speech recognition expects. */
export const SPEECH_SAMPLE_RATE = 16_000
