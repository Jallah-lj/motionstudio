import type { AudioAsset } from '../engine/types'
import { bytesToBase64, encodeWav } from './audio-data'

/**
 * Built-in sounds, computed from formulas when first used. Nothing is
 * downloaded and there is no recording to license.
 */

const RATE = 44_100
const MUSIC_RATE = 22_050
const TAU = Math.PI * 2

/** Repeatable noise, so a built-in sound is identical on every device. */
function noise(seed = 1): () => number {
  let state = seed
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) | 0
    return state / 2 ** 31
  }
}

type Voice = (t: number) => number

function render(seconds: number, voice: Voice, rate = RATE): Float32Array {
  const samples = new Float32Array(Math.round(seconds * rate))
  const edge = Math.round(rate * 0.004)
  for (let i = 0; i < samples.length; i += 1) {
    // Short ramps at both ends avoid clicks.
    samples[i] = voice(i / rate) * Math.min(1, i / edge, (samples.length - i) / edge)
  }
  return samples
}

/** Scales to a common loudness peak. */
function level(samples: Float32Array, peak = 0.8): Float32Array {
  const loudest = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0)
  return loudest === 0 ? samples : samples.map((sample) => (sample * peak) / loudest)
}

/** Sine whose pitch follows `frequency(t)`. */
function sweep(frequency: Voice, rate = RATE): Voice {
  let phase = 0
  return (t) => {
    phase += (TAU * frequency(t)) / rate
    return Math.sin(phase)
  }
}

/** Noise through a moving two-pole band-pass filter. */
function windNoise(center: Voice, width: number, seed: number, rate = RATE): Voice {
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

const decay = (t: number, time: number) => Math.exp(-t / time)
const hump = (t: number, length: number, peakAt: number) =>
  t < peakAt * length ? (t / (peakAt * length)) ** 2 : ((length - t) / ((1 - peakAt) * length)) ** 2
const bell = (t: number, frequency: number, time: number) =>
  t < 0 ? 0 : Math.sin(TAU * frequency * t) * decay(t, time) + 0.35 * Math.sin(TAU * frequency * 2.76 * t) * decay(t, time * 0.4)

const NOTE = (semitonesFromA4: number) => 440 * 2 ** (semitonesFromA4 / 12)

interface MusicPattern {
  beatsPerMinute: number
  /** One chord per bar, in semitones from A4. */
  chords: number[][]
  bass: number[]
  /** Steps of an eighth note within a bar. */
  kick: number[]
  snare: number[]
  hat: number[]
  pluck: boolean
}

/** A four-bar loop. Notes are added into one buffer, wrapping at the end so it repeats seamlessly. */
function music({ beatsPerMinute, chords, bass, kick, snare, hat, pluck }: MusicPattern): Float32Array {
  const step = 30 / beatsPerMinute
  const bar = step * 8
  const out = new Float32Array(Math.round(bar * chords.length * MUSIC_RATE))
  const add = (at: number, seconds: number, voice: Voice, gain: number) => {
    const start = Math.round(at * MUSIC_RATE)
    const length = Math.round(seconds * MUSIC_RATE)
    for (let i = 0; i < length; i += 1) {
      const edge = Math.min(1, i / 60, (length - i) / 60)
      out[(start + i) % out.length] += voice(i / MUSIC_RATE) * gain * edge
    }
  }
  chords.forEach((chord, index) => {
    const at = index * bar
    for (const note of chord) {
      const f = NOTE(note)
      add(at, bar, (t) => (Math.sin(TAU * f * t) + 0.4 * Math.sin(TAU * f * 1.004 * t)) * Math.min(1, t * 4) * decay(t, bar), 0.1)
    }
    const root = NOTE(bass[index])
    for (const beat of [0, 3, 4, 6]) add(at + beat * step, step * 1.6, (t) => (Math.sin(TAU * root * t) + 0.25 * Math.sin(TAU * root * 2 * t)) * decay(t, 0.25), 0.3)
    if (pluck) {
      for (let i = 0; i < 8; i += 1) {
        const f = NOTE(chord[(i * 2) % chord.length] + (i % 4 === 3 ? 12 : 0))
        add(at + i * step, 0.4, (t) => (Math.sin(TAU * f * 2 * t) + 0.3 * Math.sin(TAU * f * 4 * t)) * decay(t, 0.12), 0.12)
      }
    }
    for (const i of kick) add(at + i * step, 0.3, bindSweep((t) => 45 + 110 * decay(t, 0.03), 0.11), 0.55)
    for (const i of snare) {
      const next = noise(7 + i)
      add(at + i * step, 0.2, (t) => (next() * 0.8 + Math.sin(TAU * 190 * t) * 0.5) * decay(t, 0.06), 0.3)
    }
    for (const i of hat) {
      const next = noise(31 + i)
      let last = 0
      add(at + i * step, 0.06, (t) => {
        const value = next()
        const high = value - last
        last = value
        return high * decay(t, 0.015)
      }, 0.12)
    }
  })
  return out
}

function bindSweep(frequency: Voice, time: number): Voice {
  const tone = sweep(frequency, MUSIC_RATE)
  return (t) => tone(t) * decay(t, time)
}

export type SoundCategory = 'music' | 'effects'

interface SoundDefinition {
  id: string
  label: string
  category: SoundCategory
  rate?: number
  make: () => Float32Array
}

const SOUNDS: readonly SoundDefinition[] = [
  {
    id: 'chill',
    label: 'Chill',
    category: 'music',
    rate: MUSIC_RATE,
    make: () => music({ beatsPerMinute: 84, chords: [[-12, -8, -5, -1], [-15, -12, -8, -5], [-19, -15, -12, -8], [-14, -10, -7, -3]], bass: [-36, -39, -43, -38], kick: [0, 5], snare: [2, 6], hat: [1, 3, 5, 7], pluck: false }),
  },
  {
    id: 'upbeat',
    label: 'Upbeat',
    category: 'music',
    rate: MUSIC_RATE,
    make: () => music({ beatsPerMinute: 124, chords: [[-9, -5, -2], [-14, -10, -7], [-12, -9, -5], [-16, -12, -9]], bass: [-33, -38, -36, -40], kick: [0, 2, 4, 6], snare: [2, 6], hat: [1, 3, 5, 7], pluck: true }),
  },
  {
    id: 'dreamy',
    label: 'Dreamy',
    category: 'music',
    rate: MUSIC_RATE,
    make: () => music({ beatsPerMinute: 90, chords: [[-9, -5, -2, 2], [-12, -9, -5, -2], [-16, -12, -9, -5], [-14, -10, -7, -2]], bass: [-33, -36, -40, -38], kick: [], snare: [], hat: [], pluck: true }),
  },
  {
    id: 'driving',
    label: 'Driving',
    category: 'music',
    rate: MUSIC_RATE,
    make: () => music({ beatsPerMinute: 140, chords: [[-12, -9, -5], [-12, -9, -5], [-16, -12, -9], [-14, -10, -7]], bass: [-36, -36, -40, -38], kick: [0, 3, 4, 7], snare: [2, 6], hat: [0, 1, 2, 3, 4, 5, 6, 7], pluck: false }),
  },
  {
    id: 'whoosh',
    label: 'Whoosh',
    category: 'effects',
    make: () => {
      const wind = windNoise((t) => 300 + 2600 * hump(t, 0.7, 0.55), 0.5, 3)
      return render(0.7, (t) => wind(t) * hump(t, 0.7, 0.55))
    },
  },
  {
    id: 'swipe',
    label: 'Swipe',
    category: 'effects',
    make: () => {
      const wind = windNoise((t) => 1200 + 12_000 * t, 0.7, 11)
      return render(0.28, (t) => wind(t) * hump(t, 0.28, 0.4))
    },
  },
  {
    id: 'pop',
    label: 'Pop',
    category: 'effects',
    make: () => {
      const tone = sweep((t) => 380 + 900 * Math.min(1, t / 0.05))
      return render(0.14, (t) => tone(t) * decay(t, 0.035))
    },
  },
  {
    id: 'click',
    label: 'Click',
    category: 'effects',
    make: () => {
      const next = noise(5)
      return render(0.06, (t) => (Math.sin(TAU * 1900 * t) + next() * 0.5) * decay(t, 0.007))
    },
  },
  {
    id: 'typing',
    label: 'Typing',
    category: 'effects',
    make: () => {
      const next = noise(17)
      const taps = [0, 0.11, 0.21, 0.35, 0.44, 0.56, 0.69, 0.78, 0.9, 1.03]
      return render(1.15, (t) => {
        const value = next()
        return taps.reduce((sum, tap, i) => (t < tap ? sum : sum + (value * 0.8 + Math.sin(TAU * (900 + (i % 3) * 180) * t)) * decay(t - tap, 0.009)), 0)
      })
    },
  },
  { id: 'ding', label: 'Ding', category: 'effects', make: () => render(1.3, (t) => bell(t, 1318, 0.35)) },
  {
    id: 'sparkle',
    label: 'Sparkle',
    category: 'effects',
    make: () => render(1.5, (t) => [1568, 1976, 2349, 3136, 3951].reduce((sum, f, i) => sum + bell(t - i * 0.08, f, 0.25), 0)),
  },
  {
    id: 'success',
    label: 'Success',
    category: 'effects',
    make: () => render(1.2, (t) => [523, 659, 784, 1047].reduce((sum, f, i) => sum + bell(t - i * 0.1, f, 0.3), 0)),
  },
  {
    id: 'error',
    label: 'Error',
    category: 'effects',
    make: () => render(0.5, (t) => (t % 0.25 < 0.18 ? Math.tanh(3 * Math.sin(TAU * (t < 0.25 ? 196 : 147) * t)) : 0)),
  },
  {
    id: 'coin',
    label: 'Coin',
    category: 'effects',
    make: () => render(0.7, (t) => Math.tanh(2 * Math.sin(TAU * (t < 0.08 ? 988 : 1319) * t)) * (t < 0.08 ? 1 : decay(t - 0.08, 0.2))),
  },
  {
    id: 'laser',
    label: 'Laser',
    category: 'effects',
    make: () => {
      const tone = sweep((t) => 180 + 2400 * decay(t, 0.09))
      return render(0.45, (t) => Math.tanh(2 * tone(t)) * decay(t, 0.16))
    },
  },
  {
    id: 'shutter',
    label: 'Camera',
    category: 'effects',
    make: () => {
      const next = noise(23)
      return render(0.26, (t) => next() * (decay(t, 0.012) + (t > 0.12 ? 0.8 * decay(t - 0.12, 0.02) : 0)))
    },
  },
  {
    id: 'impact',
    label: 'Impact',
    category: 'effects',
    make: () => {
      const tone = sweep((t) => 38 + 120 * decay(t, 0.06))
      const rumble = windNoise(() => 220, 0.8, 9)
      return render(1.6, (t) => tone(t) * decay(t, 0.4) + rumble(t) * 1.4 * decay(t, 0.12))
    },
  },
  {
    id: 'riser',
    label: 'Riser',
    category: 'effects',
    make: () => {
      const tone = sweep((t) => 120 * 2 ** (t * 1.6))
      const wind = windNoise((t) => 300 + 2200 * (t / 2), 0.6, 13)
      return render(2, (t) => (tone(t) * 0.35 + wind(t)) * (t / 2) ** 2)
    },
  },
]

export const SOUND_LIBRARY: readonly { id: string; label: string; category: SoundCategory }[] = SOUNDS

export const isBuiltInSound = (asset: AudioAsset) => asset.id.startsWith('builtin-')

const made = new Map<string, AudioAsset>()

/** The built-in sound as a project asset. Its fixed id lets repeated uses share one copy. */
export function builtInSound(id: string): AudioAsset {
  const existing = made.get(id)
  if (existing) return existing
  const sound = SOUNDS.find((candidate) => candidate.id === id)
  if (!sound) throw new Error(`Unknown sound "${id}".`)
  const samples = level(sound.make())
  const rate = sound.rate ?? RATE
  const asset: AudioAsset = {
    id: `builtin-${id}`,
    name: sound.label,
    mimeType: 'audio/wav',
    durationSeconds: samples.length / rate,
    dataUrl: `data:audio/wav;base64,${bytesToBase64(encodeWav(samples, rate))}`,
  }
  made.set(id, asset)
  return asset
}
