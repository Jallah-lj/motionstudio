/**
 * The instruments of the built-in band. Every one is worked out from formulas,
 * so there is no recording to license and nothing to download.
 *
 * Each function returns the samples of one note, as one channel or as two.
 */

export const MUSIC_RATE = 44_100
const TAU = Math.PI * 2

export type Sound = [Float32Array] | [Float32Array, Float32Array]

export const midiToHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** Repeatable random numbers, 0..1. */
export function randomFrom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

const samplesFor = (seconds: number) => new Float32Array(Math.max(1, Math.round(seconds * MUSIC_RATE)))
const fall = (t: number, time: number) => Math.exp(-t / time)

/** Rises over `attack`, stays, and falls over `release` at the end, so no note clicks. */
function shape(samples: Float32Array, attack: number, release: number): Float32Array {
  const [up, down] = [Math.max(1, attack * MUSIC_RATE), Math.max(1, release * MUSIC_RATE)]
  for (let i = 0; i < samples.length; i += 1) {
    const [a, r] = [Math.min(1, i / up), Math.min(1, (samples.length - i) / down)]
    samples[i] *= a * r * r
  }
  return samples
}

/** A saw wave without the harsh mirror tones of a plain ramp. */
function saw(out: Float32Array, frequency: number, gain: number, phase: number, vibrato = 0): void {
  let at = phase
  for (let i = 0; i < out.length; i += 1) {
    const step = (frequency / MUSIC_RATE) * (vibrato === 0 ? 1 : 1 + vibrato * Math.min(1, i / 22_050) * Math.sin((TAU * 5.2 * i) / MUSIC_RATE))
    let value = 2 * at - 1
    if (at < step) {
      const t = at / step
      value -= t + t - t * t - 1
    } else if (at > 1 - step) {
      const t = (at - 1) / step
      value -= t * t + t + t + 1
    }
    out[i] += value * gain
    at += step
    if (at >= 1) at -= 1
  }
}

/** Takes away what is above a moving frequency. `ring` stresses the tones around it, 0..1. */
function lowPass(samples: Float32Array, cutoff: (t: number) => number, ring = 0.1): Float32Array {
  let low = 0
  let band = 0
  const damp = 2 - 1.9 * ring
  let g = 0
  let k = 0
  for (let i = 0; i < samples.length; i += 1) {
    if (i % 32 === 0) {
      g = Math.tan((Math.PI * Math.min(cutoff(i / MUSIC_RATE), MUSIC_RATE * 0.45)) / MUSIC_RATE)
      k = 1 / (1 + g * (g + damp))
    }
    const high = (samples[i] - (g + damp) * band - low) * k
    const nextBand = g * high + band
    band = g * high + nextBand
    const nextLow = g * nextBand + low
    low = g * nextBand + nextLow
    samples[i] = nextLow
  }
  return samples
}

function highPass(samples: Float32Array, cutoff: number): Float32Array {
  const a = Math.exp((-TAU * cutoff) / MUSIC_RATE)
  let last = 0
  let out = 0
  for (let i = 0; i < samples.length; i += 1) {
    out = a * (out + samples[i] - last)
    last = samples[i]
    samples[i] = out
  }
  return samples
}

function hiss(samples: Float32Array, seed: number, gain = 1): Float32Array {
  const next = randomFrom(seed)
  for (let i = 0; i < samples.length; i += 1) samples[i] += (next() * 2 - 1) * gain
  return samples
}

const each = (samples: Float32Array, voice: (t: number, i: number) => number) => {
  for (let i = 0; i < samples.length; i += 1) samples[i] += voice(i / MUSIC_RATE, i)
  return samples
}
const times = (samples: Float32Array, gain: (t: number) => number) => {
  for (let i = 0; i < samples.length; i += 1) samples[i] *= gain(i / MUSIC_RATE)
  return samples
}

/** Several saws slightly out of tune, different on the left and the right: wide and warm. */
function ensemble(midi: number, seconds: number, { spread, cutoff, attack, release, vibrato = 0, ring = 0.05, voices = 3 }: { spread: number; cutoff: (t: number) => number; attack: number; release: number; vibrato?: number; ring?: number; voices?: number }): Sound {
  const next = randomFrom(midi * 97)
  const side = (sign: number) => {
    const out = samplesFor(seconds)
    for (let v = 0; v < voices; v += 1) saw(out, midiToHz(midi) * 2 ** (((v - (voices - 1) / 2) * spread + sign * spread * 0.37) / 1200), 0.55 / voices, next(), vibrato)
    return shape(lowPass(out, cutoff, ring), attack, release)
  }
  return [side(-1), side(1)]
}

export type NoteMaker = (midi: number, seconds: number, strength: number) => Sound

/** Partials of a struck string or bar that die away, the high ones first. */
const struck = (midi: number, seconds: number, partials: readonly (readonly [ratio: number, gain: number, time: number])[], attack: number, release = 0.12): Float32Array => {
  const out = samplesFor(seconds + release)
  const base = midiToHz(midi)
  for (const [ratio, gain, time] of partials) {
    const step = (TAU * base * ratio) / MUSIC_RATE
    if (step > Math.PI * 0.9) continue
    const loss = Math.exp(-1 / (time * MUSIC_RATE))
    let level = gain
    for (let i = 0; i < out.length; i += 1) {
      out[i] += Math.sin(step * i) * level
      level *= loss
    }
  }
  return shape(out, attack, release)
}

const piano: NoteMaker = (midi, seconds, strength) => {
  const long = 4.5 * 2 ** (-(midi - 48) / 22)
  const make = (off: number) => {
    const out = struck(midi, seconds, Array.from({ length: 9 }, (_, n) => [(n + 1) * Math.sqrt(1 + 0.0004 * (n + 1) ** 2) * (1 + off * 0.0006), (0.5 * strength ** (n * 0.35)) / (n + 1) ** 1.25, long / (1 + n * 0.75)] as const), 0.002, 0.25)
    // The hammer against the string.
    const knock = lowPass(hiss(samplesFor(0.03), midi, 0.12 * strength), () => 1800)
    for (let i = 0; i < Math.min(knock.length, out.length); i += 1) out[i] += knock[i] * (1 - i / knock.length)
    return out
  }
  return [make(-1), make(1)]
}

const electricPiano: NoteMaker = (midi, seconds, strength) => {
  const f = midiToHz(midi)
  const out = each(samplesFor(seconds + 0.2), (t) => {
    const bell = 0.35 * strength * fall(t, 0.18) * Math.sin(TAU * f * 14 * t)
    return Math.sin(TAU * f * t + 1.1 * strength * fall(t, 0.9) * Math.sin(TAU * f * t) + bell) * 0.5 * fall(t, 1.8)
  })
  shape(out, 0.003, 0.2)
  // It wanders slowly from side to side.
  return [out.map((value, i) => value * (0.8 + 0.2 * Math.sin((TAU * 4.6 * i) / MUSIC_RATE))), out.map((value, i) => value * (0.8 - 0.2 * Math.sin((TAU * 4.6 * i) / MUSIC_RATE)))]
}

/** A plucked string: a short noise that runs round and round and loses its edge. */
function string(midi: number, seconds: number, strength: number, damping: number, seed: number): Float32Array {
  const out = samplesFor(seconds + 0.08)
  const period = MUSIC_RATE / midiToHz(midi)
  const size = Math.max(2, Math.floor(period - 0.5))
  const part = period - 0.5 - size
  const line = lowPass(hiss(new Float32Array(size), seed), () => 1500 + 6500 * strength)
  let at = 0
  let last = 0
  let pass = 0
  const mix = (1 - part) / (1 + part)
  for (let i = 0; i < out.length; i += 1) {
    const value = line[at]
    out[i] = value
    const soft = (value + last) * 0.5 * damping
    last = value
    // Tunes it between whole samples.
    const tuned = mix * soft + pass
    pass = soft - mix * tuned
    line[at] = tuned
    at = (at + 1) % size
  }
  return shape(highPass(out, 60), 0.001, 0.08)
}
const guitar: NoteMaker = (midi, seconds, strength) => [string(midi, seconds, strength, 0.9965, midi), string(midi, seconds, strength, 0.9965, midi + 500)]
const muted: NoteMaker = (midi, _seconds, strength) => [string(midi, 0.22, strength, 0.965, midi)]

const pad: NoteMaker = (midi, seconds) => ensemble(midi, seconds + 0.5, { spread: 11, cutoff: (t) => 700 + 700 * Math.min(1, t / 2), attack: Math.min(0.6, seconds * 0.3), release: 0.5 })
const strings: NoteMaker = (midi, seconds, strength) => ensemble(midi, seconds + 0.35, { spread: 9, cutoff: () => 1500 + 2600 * strength, attack: Math.min(0.28, seconds * 0.35), release: 0.35, vibrato: 0.004 })
const staccato: NoteMaker = (midi, _seconds, strength) => ensemble(midi, 0.24, { spread: 8, cutoff: (t) => 900 + 3600 * strength * fall(t, 0.09), attack: 0.008, release: 0.14 })
const brass: NoteMaker = (midi, seconds, strength) => ensemble(midi, seconds + 0.2, { spread: 7, cutoff: (t) => 380 + 3000 * strength * Math.min(1, t / 0.12) * (0.55 + 0.45 * fall(t, 0.5)), attack: 0.035, release: 0.2, ring: 0.15 })
const stab: NoteMaker = (midi, seconds, strength) => ensemble(midi, Math.min(seconds, 0.35) + 0.1, { spread: 14, cutoff: (t) => 500 + 5200 * strength * fall(t, 0.14), attack: 0.003, release: 0.12, ring: 0.25, voices: 5 })
const synth: NoteMaker = (midi, seconds, strength) => ensemble(midi, seconds + 0.12, { spread: 10, cutoff: (t) => 900 + 4200 * strength * fall(t, 0.35), attack: 0.004, release: 0.12, ring: 0.22 })
const choir: NoteMaker = (midi, seconds) => {
  const source = ensemble(midi, seconds + 0.5, { spread: 13, cutoff: () => 3000, attack: Math.min(0.5, seconds * 0.3), release: 0.5, vibrato: 0.005 })
  // Two resonances of an open "ah".
  return source.map((channel) => {
    const [first, second] = [lowPass(channel.slice(), () => 700, 0.75), lowPass(channel.slice(), () => 1150, 0.8)]
    return channel.map((_, i) => first[i] * 0.4 + second[i] * 0.25)
  }) as Sound
}
const organ: NoteMaker = (midi, seconds) => {
  const f = midiToHz(midi)
  const drawbars = [[0.5, 0.35], [1, 0.5], [1.5, 0.2], [2, 0.3], [3, 0.16], [4, 0.12]]
  const make = (sign: number) =>
    shape(each(samplesFor(seconds + 0.06), (t) => {
      const turn = 1 + 0.0009 * Math.sin(TAU * 6.4 * t) * sign
      return drawbars.reduce((sum, [ratio, gain]) => sum + Math.sin(TAU * f * ratio * t * 1 + turn) * gain, 0) * 0.3 * (1 + 0.12 * sign * Math.sin(TAU * 6.4 * t))
    }), 0.006, 0.06)
  return [make(-1), make(1)]
}
const bell: NoteMaker = (midi, seconds, strength) => [struck(midi, seconds + 0.8, [[1, 0.4, 1.4], [2.76, 0.16 * strength, 0.5], [5.4, 0.08 * strength, 0.25], [8.93, 0.04 * strength, 0.12]], 0.001, 0.4)]
const marimba: NoteMaker = (midi, _seconds, strength) => [struck(midi, 0.5, [[1, 0.6, 0.22], [3.93, 0.2 * strength, 0.07], [9.2, 0.07 * strength, 0.03]], 0.001)]
const kalimba: NoteMaker = (midi, _seconds, strength) => [struck(midi, 1, [[1, 0.55, 0.5], [2, 0.12, 0.25], [5.9, 0.13 * strength, 0.06]], 0.001)]
const flute: NoteMaker = (midi, seconds, strength) => {
  const f = midiToHz(midi)
  const breath = lowPass(hiss(samplesFor(seconds + 0.12), midi, 0.05), () => 2600)
  let phase = 0
  return [shape(each(breath, (t) => {
    phase += ((TAU * f) / MUSIC_RATE) * (1 + 0.006 * Math.min(1, t * 2) * Math.sin(TAU * 5 * t))
    return (Math.sin(phase) + 0.22 * strength * Math.sin(2 * phase) + 0.07 * Math.sin(3 * phase)) * 0.42
  }), 0.05, 0.12)]
}

const sub: NoteMaker = (midi, seconds) => {
  const f = midiToHz(midi)
  return [shape(each(samplesFor(seconds + 0.04), (t) => Math.tanh((Math.sin(TAU * f * t) + 0.18 * Math.sin(TAU * 2 * f * t)) * 1.2) * 0.7), 0.006, 0.05)]
}
const fingerBass: NoteMaker = (midi, seconds, strength) => {
  const out = samplesFor(seconds + 0.05)
  saw(out, midiToHz(midi), 0.42, 0.2)
  each(out, (t) => Math.sin(TAU * midiToHz(midi) * t) * 0.5)
  return [shape(times(lowPass(out, (t) => 220 + 900 * strength * fall(t, 0.12), 0.1), (t) => 0.45 + 0.55 * fall(t, 0.5)), 0.004, 0.05)]
}
const synthBass: NoteMaker = (midi, seconds, strength) => {
  const out = samplesFor(seconds + 0.03)
  saw(out, midiToHz(midi) * 1.003, 0.4, 0.1)
  saw(out, midiToHz(midi) * 0.997, 0.4, 0.6)
  return [shape(lowPass(out, (t) => 160 + 1700 * strength * fall(t, 0.16), 0.35), 0.003, 0.04)]
}
/** The long bass drum of trap and drill, which slides into its note. */
const boomBass: NoteMaker = (midi, seconds, strength) => {
  const f = midiToHz(midi)
  let phase = 0
  return [shape(each(samplesFor(seconds + 0.08), (t) => {
    phase += (TAU * f * (1 + 2.2 * fall(t, 0.018))) / MUSIC_RATE
    return Math.tanh(Math.sin(phase) * (1.4 + 1.3 * strength * fall(t, 0.3))) * 0.75 * fall(t, 1.3)
  }), 0.002, 0.08)]
}
/** The hollow, woody bass of amapiano. */
const logDrum: NoteMaker = (midi, seconds, strength) => {
  const f = midiToHz(midi)
  let phase = 0
  return [shape(each(samplesFor(Math.max(0.3, seconds) + 0.1), (t) => {
    phase += (TAU * f * (1 + 0.9 * fall(t, 0.028))) / MUSIC_RATE
    return Math.tanh((Math.sin(phase) + 0.5 * strength * fall(t, 0.07) * Math.sin(phase * 2.01) + 0.25 * fall(t, 0.03) * Math.sin(phase * 4.1)) * 1.7) * 0.72 * fall(t, 0.34)
  }), 0.001, 0.1)]
}

export const NOTES = { piano, electricPiano, guitar, muted, pad, strings, staccato, brass, stab, synth, choir, organ, bell, marimba, kalimba, flute, sub, fingerBass, synthBass, boomBass, logDrum } as const satisfies Record<string, NoteMaker>
export type NoteName = keyof typeof NOTES

// ---- Drums ----

const drop = (seconds: number, from: number, to: number, bend: number, ring: number, drive = 1) => {
  let phase = 0
  return each(samplesFor(seconds), (t) => {
    phase += (TAU * (to + (from - to) * fall(t, bend))) / MUSIC_RATE
    return Math.tanh(Math.sin(phase) * drive) * fall(t, ring)
  })
}
const metal = (seconds: number, seed: number, cutoff: number, ring: number) => {
  const out = samplesFor(seconds)
  for (const f of [3170, 4231, 5403, 6121, 7411, 8839]) each(out, (t) => Math.sign(Math.sin(TAU * f * 0.97 * t)) * 0.07)
  return times(highPass(highPass(hiss(out, seed, 0.35), cutoff), cutoff), (t) => fall(t, ring))
}
const burst = (seconds: number, seed: number, high: number, low: number, ring: number, gain = 1) => times(highPass(lowPass(hiss(samplesFor(seconds), seed, gain), () => low), high), (t) => fall(t, ring))
const plus = (...parts: Float32Array[]) => {
  const out = new Float32Array(Math.max(...parts.map(({ length }) => length)))
  for (const part of parts) for (let i = 0; i < part.length; i += 1) out[i] += part[i]
  return out
}

const DRUM_MAKERS = {
  kick: () => plus(drop(0.42, 165, 47, 0.028, 0.16, 1.6), times(burst(0.02, 3, 900, 9000, 0.004), () => 0.35)),
  deepKick: () => plus(drop(0.6, 130, 41, 0.04, 0.24, 1.9), times(burst(0.02, 4, 700, 5000, 0.004), () => 0.25)),
  softKick: () => drop(0.32, 110, 52, 0.03, 0.11, 1.1),
  snare: () => plus(drop(0.2, 260, 185, 0.02, 0.06), burst(0.28, 5, 1100, 11_000, 0.075, 0.85)),
  dustySnare: () => plus(drop(0.18, 230, 165, 0.02, 0.06), burst(0.22, 6, 700, 5200, 0.06, 0.8)),
  clap: () => {
    const out = samplesFor(0.32)
    const next = randomFrom(8)
    each(out, (t) => (next() * 2 - 1) * ([0, 0.011, 0.022].reduce((sum, at) => sum + (t >= at ? fall(t - at, 0.005) : 0), 0) * 0.6 + (t >= 0.03 ? 0.8 * fall(t - 0.03, 0.075) : 0)))
    return highPass(lowPass(out, () => 6500, 0.2), 800)
  },
  snap: () => plus(times(burst(0.14, 9, 1700, 6500, 0.02), () => 1.1), drop(0.08, 2100, 1500, 0.01, 0.012)),
  rim: () => plus(drop(0.09, 1750, 1650, 0.01, 0.014), drop(0.09, 480, 470, 0.01, 0.018), times(burst(0.02, 10, 2000, 9000, 0.003), () => 0.4)),
  hat: () => metal(0.09, 11, 6500, 0.02),
  openHat: () => metal(0.42, 12, 6000, 0.13),
  shaker: () => times(highPass(hiss(samplesFor(0.11), 13, 0.6), 5500), (t) => Math.min(1, t / 0.022) * fall(t, 0.035)),
  crash: () => metal(2.6, 14, 3500, 0.75),
  tom: () => drop(0.5, 190, 95, 0.05, 0.17, 1.2),
  bigDrum: () => plus(drop(1.5, 105, 46, 0.055, 0.42, 1.8), times(burst(0.35, 15, 80, 900, 0.09), () => 1.4)),
  congaHigh: () => drop(0.24, 370, 325, 0.02, 0.07, 1.2),
  congaLow: () => drop(0.34, 235, 200, 0.025, 0.11, 1.2),
  cowbell: () => times(plus(drop(0.25, 800, 800, 1, 0.07, 2.2), drop(0.25, 540, 540, 1, 0.07, 2.2)), () => 0.5),
  tambourine: () => metal(0.2, 17, 8000, 0.05),
} as const satisfies Record<string, () => Float32Array>
export type DrumName = keyof typeof DRUM_MAKERS

const drums = new Map<DrumName, Float32Array>()
export function drum(name: DrumName): Float32Array {
  let made = drums.get(name)
  if (!made) drums.set(name, (made = shape(DRUM_MAKERS[name](), 0.0005, 0.01)))
  return made
}

// ---- What joins the parts ----

/** Noise and tone that climb until the next part begins. */
export function rise(seconds: number, seed: number): Sound {
  const make = (offset: number) => times(highPass(lowPass(hiss(samplesFor(seconds), seed + offset, 0.6), (t) => 400 + 9000 * (t / seconds) ** 2, 0.45), 300), (t) => (t / seconds) ** 2.2)
  return [make(0), make(1)]
}
/** A deep hit with a long tail. */
export function boom(): Float32Array {
  return shape(plus(drop(2.4, 120, 34, 0.09, 0.7, 2), times(burst(1.2, 21, 60, 1500, 0.25), () => 0.7)), 0.001, 0.4)
}
/** The dust of an old record. */
export function crackle(seconds: number, seed: number): Float32Array {
  const next = randomFrom(seed)
  const out = lowPass(hiss(samplesFor(seconds), seed, 0.012), () => 4000)
  for (let i = 0; i < out.length; i += 1) if (next() < 0.00028) for (let k = 0; k < 24 && i + k < out.length; k += 1) out[i + k] += (next() - 0.5) * 0.5 * (1 - k / 24)
  return out
}
