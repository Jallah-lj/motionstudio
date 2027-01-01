/** What the built-in sounds are put together from. */

export const RATE = 44_100
export const LOOP_RATE = 22_050
export const TAU = Math.PI * 2

/** Repeatable noise, so a built-in sound is identical on every device. */
export function noise(seed = 1): () => number {
  let state = seed
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) | 0
    return state / 2 ** 31
  }
}

export type Voice = (t: number) => number

export function render(seconds: number, voice: Voice, rate = RATE): Float32Array {
  const samples = new Float32Array(Math.round(seconds * rate))
  const edge = Math.round(rate * 0.004)
  for (let i = 0; i < samples.length; i += 1) {
    // Short ramps at both ends avoid clicks.
    samples[i] = voice(i / rate) * Math.min(1, i / edge, (samples.length - i) / edge)
  }
  return samples
}

/** Scales to a common loudness peak. */
export function level(samples: Float32Array, peak = 0.8): Float32Array {
  const loudest = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0)
  return loudest === 0 ? samples : samples.map((sample) => (sample * peak) / loudest)
}

/** Sine whose pitch follows `frequency(t)`. */
export function sweep(frequency: Voice, rate = RATE): Voice {
  let phase = 0
  return (t) => {
    phase += (TAU * frequency(t)) / rate
    return Math.sin(phase)
  }
}

/** Noise through a moving two-pole band-pass filter. */
export function windNoise(center: Voice, width: number, seed: number, rate = RATE): Voice {
  const next = noise(seed)
  let low = 0
  let band = 0
  return (t) => {
    const f = 2 * Math.sin((Math.PI * Math.min(center(t), rate / 6)) / rate)
    low += f * band
    band += f * (next() - low - width * band)
    return band
  }
}

export const decay = (t: number, time: number) => Math.exp(-t / time)
export const hump = (t: number, length: number, peakAt: number) =>
  t < peakAt * length ? (t / (peakAt * length)) ** 2 : ((length - t) / ((1 - peakAt) * length)) ** 2
export const bell = (t: number, frequency: number, time: number) =>
  t < 0 ? 0 : Math.sin(TAU * frequency * t) * decay(t, time) + 0.35 * Math.sin(TAU * frequency * 2.76 * t) * decay(t, time * 0.4)
