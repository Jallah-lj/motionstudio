import type { AudioAsset } from '../engine/types'
import { bytesToBase64, encodeWav } from './audio-data'
import { MORE_EFFECTS } from './sound-effects'
import { bell, decay, hump, level, LOOP_RATE, noise, RATE, render, sweep, TAU, windNoise } from './sound-parts'
import type { Voice } from './sound-parts'

/**
 * Built-in sounds, computed from formulas when first used. Nothing is
 * downloaded and there is no recording to license.
 */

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
  const out = new Float32Array(Math.round(bar * chords.length * LOOP_RATE))
  const add = (at: number, seconds: number, voice: Voice, gain: number) => {
    const start = Math.round(at * LOOP_RATE)
    const length = Math.round(seconds * LOOP_RATE)
    for (let i = 0; i < length; i += 1) {
      const edge = Math.min(1, i / 60, (length - i) / 60)
      out[(start + i) % out.length] += voice(i / LOOP_RATE) * gain * edge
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
  const tone = sweep(frequency, LOOP_RATE)
  return (t) => tone(t) * decay(t, time)
}

export type SoundCategory = 'music' | 'effects'

/** What a sound effect is for. */
export const EFFECT_GROUPS = [
  { id: 'move', name: 'Moves' },
  { id: 'hit', name: 'Hits' },
  { id: 'film', name: 'Film' },
  { id: 'tap', name: 'Taps' },
  { id: 'magic', name: 'Magic' },
  { id: 'fun', name: 'Fun' },
  { id: 'nature', name: 'Nature' },
] as const
export type EffectGroup = (typeof EFFECT_GROUPS)[number]['id']

export interface SoundDefinition {
  id: string
  label: string
  category: SoundCategory
  group?: EffectGroup
  rate?: number
  make: () => Float32Array
}

const SOUNDS: readonly SoundDefinition[] = [
  {
    id: 'chill',
    label: 'Chill',
    category: 'music',
    rate: LOOP_RATE,
    make: () => music({ beatsPerMinute: 84, chords: [[-12, -8, -5, -1], [-15, -12, -8, -5], [-19, -15, -12, -8], [-14, -10, -7, -3]], bass: [-36, -39, -43, -38], kick: [0, 5], snare: [2, 6], hat: [1, 3, 5, 7], pluck: false }),
  },
  {
    id: 'upbeat',
    label: 'Upbeat',
    category: 'music',
    rate: LOOP_RATE,
    make: () => music({ beatsPerMinute: 124, chords: [[-9, -5, -2], [-14, -10, -7], [-12, -9, -5], [-16, -12, -9]], bass: [-33, -38, -36, -40], kick: [0, 2, 4, 6], snare: [2, 6], hat: [1, 3, 5, 7], pluck: true }),
  },
  {
    id: 'dreamy',
    label: 'Dreamy',
    category: 'music',
    rate: LOOP_RATE,
    make: () => music({ beatsPerMinute: 90, chords: [[-9, -5, -2, 2], [-12, -9, -5, -2], [-16, -12, -9, -5], [-14, -10, -7, -2]], bass: [-33, -36, -40, -38], kick: [], snare: [], hat: [], pluck: true }),
  },
  {
    id: 'driving',
    label: 'Driving',
    category: 'music',
    rate: LOOP_RATE,
    make: () => music({ beatsPerMinute: 140, chords: [[-12, -9, -5], [-12, -9, -5], [-16, -12, -9], [-14, -10, -7]], bass: [-36, -36, -40, -38], kick: [0, 3, 4, 7], snare: [2, 6], hat: [0, 1, 2, 3, 4, 5, 6, 7], pluck: false }),
  },
  {
    id: 'whoosh',
    label: 'Whoosh',
    category: 'effects', group: 'move',
    make: () => {
      const wind = windNoise((t) => 300 + 2600 * hump(t, 0.7, 0.55), 0.5, 3)
      return render(0.7, (t) => wind(t) * hump(t, 0.7, 0.55))
    },
  },
  {
    id: 'swipe',
    label: 'Swipe',
    category: 'effects', group: 'move',
    make: () => {
      const wind = windNoise((t) => 1200 + 12_000 * t, 0.7, 11)
      return render(0.28, (t) => wind(t) * hump(t, 0.28, 0.4))
    },
  },
  {
    id: 'pop',
    label: 'Pop',
    category: 'effects', group: 'tap',
    make: () => {
      const tone = sweep((t) => 380 + 900 * Math.min(1, t / 0.05))
      return render(0.14, (t) => tone(t) * decay(t, 0.035))
    },
  },
  {
    id: 'click',
    label: 'Click',
    category: 'effects', group: 'tap',
    make: () => {
      const next = noise(5)
      return render(0.06, (t) => (Math.sin(TAU * 1900 * t) + next() * 0.5) * decay(t, 0.007))
    },
  },
  {
    id: 'typing',
    label: 'Typing',
    category: 'effects', group: 'tap',
    make: () => {
      const next = noise(17)
      const taps = [0, 0.11, 0.21, 0.35, 0.44, 0.56, 0.69, 0.78, 0.9, 1.03]
      return render(1.15, (t) => {
        const value = next()
        return taps.reduce((sum, tap, i) => (t < tap ? sum : sum + (value * 0.8 + Math.sin(TAU * (900 + (i % 3) * 180) * t)) * decay(t - tap, 0.009)), 0)
      })
    },
  },
  { id: 'ding', label: 'Ding', category: 'effects', group: 'magic', make: () => render(1.3, (t) => bell(t, 1318, 0.35)) },
  {
    id: 'sparkle',
    label: 'Sparkle',
    category: 'effects', group: 'magic',
    make: () => render(1.5, (t) => [1568, 1976, 2349, 3136, 3951].reduce((sum, f, i) => sum + bell(t - i * 0.08, f, 0.25), 0)),
  },
  {
    id: 'success',
    label: 'Success',
    category: 'effects', group: 'magic',
    make: () => render(1.2, (t) => [523, 659, 784, 1047].reduce((sum, f, i) => sum + bell(t - i * 0.1, f, 0.3), 0)),
  },
  {
    id: 'error',
    label: 'Error',
    category: 'effects', group: 'fun',
    make: () => render(0.5, (t) => (t % 0.25 < 0.18 ? Math.tanh(3 * Math.sin(TAU * (t < 0.25 ? 196 : 147) * t)) : 0)),
  },
  {
    id: 'coin',
    label: 'Coin',
    category: 'effects', group: 'fun',
    make: () => render(0.7, (t) => Math.tanh(2 * Math.sin(TAU * (t < 0.08 ? 988 : 1319) * t)) * (t < 0.08 ? 1 : decay(t - 0.08, 0.2))),
  },
  {
    id: 'laser',
    label: 'Laser',
    category: 'effects', group: 'fun',
    make: () => {
      const tone = sweep((t) => 180 + 2400 * decay(t, 0.09))
      return render(0.45, (t) => Math.tanh(2 * tone(t)) * decay(t, 0.16))
    },
  },
  {
    id: 'shutter',
    label: 'Camera',
    category: 'effects', group: 'film',
    make: () => {
      const next = noise(23)
      return render(0.26, (t) => next() * (decay(t, 0.012) + (t > 0.12 ? 0.8 * decay(t - 0.12, 0.02) : 0)))
    },
  },
  {
    id: 'impact',
    label: 'Impact',
    category: 'effects', group: 'hit',
    make: () => {
      const tone = sweep((t) => 38 + 120 * decay(t, 0.06))
      const rumble = windNoise(() => 220, 0.8, 9)
      return render(1.6, (t) => tone(t) * decay(t, 0.4) + rumble(t) * 1.4 * decay(t, 0.12))
    },
  },
  {
    id: 'riser',
    label: 'Riser',
    category: 'effects', group: 'film',
    make: () => {
      const tone = sweep((t) => 120 * 2 ** (t * 1.6))
      const wind = windNoise((t) => 300 + 2200 * (t / 2), 0.6, 13)
      return render(2, (t) => (tone(t) * 0.35 + wind(t)) * (t / 2) ** 2)
    },
  },
  ...MORE_EFFECTS,
]

export const SOUND_LIBRARY: readonly { id: string; label: string; category: SoundCategory; group?: EffectGroup }[] = SOUNDS

export const isBuiltInSound = (asset: AudioAsset) => asset.id.startsWith('builtin-')
/** Sounds and songs the app made itself, which anyone may pass on. */
export const isMadeHere = (asset: AudioAsset) => isBuiltInSound(asset) || asset.id.startsWith('song-')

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
