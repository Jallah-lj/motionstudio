/** `quick` finds people; `detailed` is a larger download and much slower, but also keeps what they wear and hold. */
export type CutoutModel = 'quick' | 'detailed'

/** `pixels` is RGBA, already sized with `modelSize`. */
export type CutoutRequest = { type: 'load'; model: CutoutModel } | { type: 'find'; pixels: Uint8ClampedArray<ArrayBuffer>; width: number; height: number }

export type CutoutResponse =
  | { type: 'downloading'; loaded: number; total: number }
  | { type: 'ready' }
  /** How much each pixel belongs to the subject, 0..255. */
  | { type: 'mask'; mask: Uint8ClampedArray<ArrayBuffer>; width: number; height: number }
  | { type: 'error'; message: string }

/** The picture size a model works on. The mask is scaled back up afterwards. `side` is the shorter one, for the quick model. */
export function modelSize(model: CutoutModel, width: number, height: number, side = 512): { width: number; height: number } {
  if (model === 'detailed') return { width: 1024, height: 1024 }
  const scale = side / Math.min(width, height)
  // The model needs multiples of 32.
  const fit = (value: number) => Math.min(1024, Math.max(32, Math.round((value * scale) / 32) * 32))
  return { width: fit(width), height: fit(height) }
}
