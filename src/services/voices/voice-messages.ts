export type VoiceRequest = { type: 'load' } | { type: 'speak'; text: string; voice: string; speed: number }

export type VoiceResponse =
  | { type: 'downloading'; loaded: number; total: number }
  | { type: 'ready' }
  | { type: 'spoken'; samples: Float32Array<ArrayBuffer>; rate: number }
  | { type: 'error'; message: string }
