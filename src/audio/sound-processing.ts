import type { SoundEffect, SoundEnhance } from '../engine/types'

/**
 * Improving a sound, sample by sample. Plain arithmetic without Web Audio, so it
 * runs in a worker, gives the same result in playback and export, and can be
 * tested. Order: noise, pitch, tone, then evening out a voice.
 */
export type Samples = Float32Array<ArrayBuffer>

/**
 * Reads samples at given places. `places` holds one position for every `step`
 * results. Outside the sound there is silence.
 */
export function resampleAt(source: Float32Array, places: Float64Array, step: number, length: number): Samples {
  const result = new Float32Array(length)
  const last = source.length - 1
  for (let i = 0; i < length; i += 1) {
    const slot = Math.floor(i / step)
    const next = places[Math.min(slot + 1, places.length - 1)]
    const at = places[slot] + ((next - places[slot]) * (i - slot * step)) / step
    if (at < 0 || at > last) continue
    const index = Math.floor(at)
    const share = at - index
    result[i] = source[index] * (1 - share) + (source[index + 1] ?? 0) * share
  }
  return result
}

// ---- Spectrum ----

/** In-place fast Fourier transform; the length must be a power of two. */
export function fft(re: Float32Array, im: Float32Array, inverse = false): void {
  const size = re.length
  for (let i = 1, j = 0; i < size; i += 1) {
    let bit = size >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      const [a, b] = [re[i], im[i]]
      re[i] = re[j]
      im[i] = im[j]
      re[j] = a
      im[j] = b
    }
  }
  for (let width = 2; width <= size; width <<= 1) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / width
    const [stepRe, stepIm] = [Math.cos(angle), Math.sin(angle)]
    const half = width >> 1
    for (let start = 0; start < size; start += width) {
      let [turnRe, turnIm] = [1, 0]
      for (let k = start; k < start + half; k += 1) {
        const [re2, im2] = [re[k + half] * turnRe - im[k + half] * turnIm, re[k + half] * turnIm + im[k + half] * turnRe]
        re[k + half] = re[k] - re2
        im[k + half] = im[k] - im2
        re[k] += re2
        im[k] += im2
        const next = turnRe * stepRe - turnIm * stepIm
        turnIm = turnRe * stepIm + turnIm * stepRe
        turnRe = next
      }
    }
  }
  if (inverse) for (let i = 0; i < size; i += 1) {
    re[i] /= size
    im[i] /= size
  }
}

const WINDOW = 1024
const HOP = WINDOW / 4
const HANN = Float32Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW))

/**
 * Takes away steady background noise. What every pitch is like in the quietest
 * moments is taken for the noise; pitches that hardly rise above it are turned
 * down. Neighbouring pitches and moments are averaged, because isolated ones
 * left standing would sound like tinkling.
 */
export function removeNoise(samples: Float32Array, amount: number): Samples {
  const bins = WINDOW / 2 + 1
  const frames = Math.ceil((samples.length + WINDOW) / HOP)
  if (samples.length < WINDOW * 4 || amount <= 0) return Float32Array.from(samples)
  const re = new Float32Array(WINDOW)
  const im = new Float32Array(WINDOW)
  const load = (frame: number) => {
    const start = frame * HOP - WINDOW + HOP
    for (let i = 0; i < WINDOW; i += 1) re[i] = (samples[start + i] ?? 0) * HANN[i]
    im.fill(0)
    fft(re, im)
  }
  const power = new Float32Array(frames * bins)
  for (let frame = 0; frame < frames; frame += 1) {
    load(frame)
    for (let bin = 0; bin < bins; bin += 1) power[frame * bins + bin] = re[bin] * re[bin] + im[bin] * im[bin]
  }

  // The noise: for each pitch, the level it stays under for a tenth of the time.
  const noise = new Float32Array(bins)
  const spread = Math.max(1, Math.floor(frames / 400))
  const column: number[] = []
  for (let bin = 0; bin < bins; bin += 1) {
    column.length = 0
    // The very ends hold padding, which is quieter than any room.
    for (let frame = 4; frame < frames - 4; frame += spread) column.push(power[frame * bins + bin])
    column.sort((a, b) => a - b)
    // The quietest tenth of noise lies well below its average.
    noise[bin] = (column[Math.floor(column.length * 0.1)] ?? 0) * 8
  }

  const strength = amount / 100
  const floor = 10 ** (-(6 + 24 * strength) / 20)
  const over = 1 + strength * 1.5
  const result = new Float32Array(samples.length)
  const gains = new Float32Array(bins)
  const held = new Float32Array(bins).fill(floor)
  for (let frame = 0; frame < frames; frame += 1) {
    for (let bin = 0; bin < bins; bin += 1) {
      let around = 0
      let count = 0
      for (let near = Math.max(0, bin - 2); near <= Math.min(bins - 1, bin + 2); near += 1) {
        for (let time = Math.max(0, frame - 1); time <= Math.min(frames - 1, frame + 1); time += 1) {
          around += power[time * bins + near]
          count += 1
        }
      }
      const level = around / count
      const wanted = level <= 0 ? floor : Math.max(floor, Math.sqrt(Math.max(0, 1 - (over * noise[bin]) / level)))
      // Opens at once, so words keep their first letters, and closes gently.
      held[bin] = wanted > held[bin] ? wanted : held[bin] * 0.7 + wanted * 0.3
      gains[bin] = held[bin]
    }
    load(frame)
    for (let bin = 0; bin < bins; bin += 1) {
      re[bin] *= gains[bin]
      im[bin] *= gains[bin]
      if (bin > 0 && bin < WINDOW / 2) {
        re[WINDOW - bin] = re[bin]
        im[WINDOW - bin] = -im[bin]
      }
    }
    fft(re, im, true)
    const start = frame * HOP - WINDOW + HOP
    // Four overlapping squared windows add up to one and a half.
    for (let i = Math.max(0, -start); i < WINDOW && start + i < result.length; i += 1) result[start + i] += (re[i] * HANN[i]) / 1.5
  }
  return result
}

// ---- Pitch ----

/** Changes the length without the pitch, by laying short pieces of the sound over each other where they fit best. */
function stretch(samples: Float32Array, factor: number, sampleRate: number): Samples {
  const piece = Math.round(sampleRate * 0.06)
  const overlap = Math.round(piece / 2)
  const search = Math.round(sampleRate * 0.012)
  const result = new Float32Array(Math.ceil(samples.length * factor))
  const at = (index: number) => samples[index] ?? 0
  let before = 0
  for (let out = 0; out < result.length; out += overlap) {
    const ideal = Math.round(out / factor)
    let best = ideal
    if (out > 0) {
      // The piece should go on as the last one would have.
      const follow = before + overlap
      let most = -Infinity
      for (let shift = -search; shift <= search; shift += 4) {
        let match = 0
        for (let i = 0; i < overlap; i += 8) match += at(ideal + shift + i) * at(follow + i)
        if (match > most) {
          most = match
          best = ideal + shift
        }
      }
    }
    for (let i = 0; i < piece && out + i < result.length; i += 1) {
      const rise = out === 0 && i < overlap ? 1 : 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (2 * overlap))
      result[out + i] += at(best + i) * rise
    }
    before = best
  }
  return result
}

/** Higher or lower by semitones, just as long as before. */
export function shiftPitch(samples: Float32Array, semitones: number, sampleRate: number): Samples {
  if (semitones === 0) return Float32Array.from(samples)
  const factor = 2 ** (semitones / 12)
  const long = stretch(samples, factor, sampleRate)
  return resampleAt(long, Float64Array.of(0, samples.length * factor), samples.length, samples.length)
}

// ---- Tone ----

type Filter = [b0: number, b1: number, b2: number, a1: number, a2: number]

function design(kind: 'low' | 'high' | 'peak' | 'cut', frequency: number, gain: number, sampleRate: number, width = 0.9): Filter {
  const turn = (2 * Math.PI * Math.min(frequency, sampleRate * 0.45)) / sampleRate
  const [cos, alpha] = [Math.cos(turn), Math.sin(turn) / (2 * (kind === 'peak' ? width : Math.SQRT1_2))]
  const a = 10 ** (gain / 40)
  const make = (b0: number, b1: number, b2: number, a0: number, a1: number, a2: number): Filter => [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]
  if (kind === 'cut') return make((1 + cos) / 2, -(1 + cos), (1 + cos) / 2, 1 + alpha, -2 * cos, 1 - alpha)
  if (kind === 'peak') return make(1 + alpha * a, -2 * cos, 1 - alpha * a, 1 + alpha / a, -2 * cos, 1 - alpha / a)
  const root = 2 * Math.sqrt(a) * alpha
  // A shelf for high sounds is the one for low sounds turned around.
  const s = kind === 'low' ? 1 : -1
  return make(a * (a + 1 - s * (a - 1) * cos + root), s * 2 * a * (a - 1 - s * (a + 1) * cos), a * (a + 1 - s * (a - 1) * cos - root), a + 1 + s * (a - 1) * cos + root, -s * 2 * (a - 1 + s * (a + 1) * cos), a + 1 + s * (a - 1) * cos - root)
}

function filter(samples: Float32Array, [b0, b1, b2, a1, a2]: Filter): void {
  let [x1, x2, y1, y2] = [0, 0, 0, 0]
  for (let i = 0; i < samples.length; i += 1) {
    const x = samples[i]
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    x2 = x1
    x1 = x
    y2 = y1
    y1 = Math.abs(y) < 1e-20 ? 0 : y
    samples[i] = y
  }
}

/** Brings quiet and loud words closer together. All channels are turned down alike, or voices would wander. */
function evenOut(channels: readonly Float32Array[], sampleRate: number): void {
  const attack = Math.exp(-1 / (sampleRate * 0.005))
  const release = Math.exp(-1 / (sampleRate * 0.15))
  const [threshold, ratio, makeUp] = [-24, 3, 10 ** (6 / 20)]
  let level = 0
  for (let i = 0; i < channels[0].length; i += 1) {
    let peak = 0
    for (const channel of channels) peak = Math.max(peak, Math.abs(channel[i]))
    level = peak > level ? attack * level + (1 - attack) * peak : release * level + (1 - release) * peak
    const over = level > 0 ? Math.max(0, 20 * Math.log10(level) - threshold) : 0
    const gain = 10 ** ((-over * (1 - 1 / ratio)) / 20) * makeUp
    for (const channel of channels) {
      const loud = channel[i] * gain
      // Rounded off instead of cut off where it would distort.
      channel[i] = Math.abs(loud) <= 0.8 ? loud : Math.sign(loud) * (0.8 + 0.2 * Math.tanh((Math.abs(loud) - 0.8) / 0.2))
    }
  }
}

/** Echoes come back within this time, so that pieces of a long sound join up. */
const LONGEST_ECHO = 0.9

/** As if heard in a room, through a telephone and so on. `share` is 0..1. */
function applyEffect(samples: Float32Array, effect: SoundEffect, share: number, sampleRate: number, side: number): void {
  const dry = samples.slice()
  const through = (...filters: Filter[]) => filters.forEach((each) => filter(samples, each))
  const narrow = (low: number, high: number) => through(design('cut', low, 0, sampleRate), design('cut', low, 0, sampleRate), design('high', high, -30, sampleRate), design('high', high, -30, sampleRate))
  /** Goes from the plain sound to the changed one. */
  const blend = (gain = 1) => {
    for (let i = 0; i < samples.length; i += 1) samples[i] = dry[i] * (1 - share) + samples[i] * share * gain
  }
  if (effect === 'room' || effect === 'hall') {
    const [size, keep] = effect === 'hall' ? [1, 0.8] : [0.45, 0.62]
    const wet = new Float32Array(samples.length)
    for (const milliseconds of [29.7, 37.1, 41.1, 43.7, 53.3, 61.7]) {
      const line = new Float32Array(Math.max(1, Math.round((milliseconds * size + side * 0.7) * 0.001 * sampleRate)))
      let [at, low] = [0, 0]
      for (let i = 0; i < samples.length; i += 1) {
        const value = line[at]
        low = value * 0.62 + low * 0.38
        line[at] = dry[i] + low * keep
        at = (at + 1) % line.length
        wet[i] += value
      }
    }
    for (let i = 0; i < samples.length; i += 1) samples[i] = dry[i] * (1 - share * 0.35) + wet[i] * share * 0.2
  } else if (effect === 'echo') {
    for (const [index, seconds] of [LONGEST_ECHO / 3, (LONGEST_ECHO * 2) / 3, LONGEST_ECHO].entries()) {
      const gap = Math.round(seconds * sampleRate)
      const gain = 0.62 * share * 0.55 ** index
      for (let i = gap; i < samples.length; i += 1) samples[i] += dry[i - gap] * gain
    }
  } else if (effect === 'phone' || effect === 'radio' || effect === 'megaphone') {
    if (effect === 'phone') narrow(420, 3200)
    else if (effect === 'radio') narrow(260, 4600)
    else narrow(520, 4200)
    if (effect !== 'phone') through(design('peak', 1700, effect === 'radio' ? 5 : 9, sampleRate))
    const drive = effect === 'megaphone' ? 6 : effect === 'radio' ? 3.2 : 1.8
    for (let i = 0; i < samples.length; i += 1) samples[i] = Math.tanh(samples[i] * drive) / Math.tanh(drive) * 0.75
    blend()
  } else if (effect === 'robot') {
    // The voice switched on and off fast by a tone, once more an octave up.
    for (let i = 0; i < samples.length; i += 1) samples[i] *= 0.6 * Math.sign(Math.sin((2 * Math.PI * 62 * i) / sampleRate)) + 0.6 * Math.sin((2 * Math.PI * 124 * i) / sampleRate)
    blend(1.1)
  } else if (effect === 'underwater') {
    through(design('high', 480, -24, sampleRate), design('high', 700, -24, sampleRate), design('peak', 300, 5, sampleRate))
    for (let i = 0; i < samples.length; i += 1) samples[i] *= 0.8 + 0.2 * Math.sin((2 * Math.PI * 2.3 * i) / sampleRate + side)
    blend()
  } else {
    // A second voice right behind, slightly out of tune, as in a studio.
    const reach = sampleRate * 0.004
    for (let i = 0; i < samples.length; i += 1) {
      const place = i - sampleRate * 0.021 - reach * (1 + Math.sin((2 * Math.PI * (0.7 + side * 0.13) * i) / sampleRate + side * 2))
      const at = Math.floor(place)
      if (at >= 0) samples[i] = dry[i] * (1 - share * 0.15) + (dry[at] * (1 - place + at) + dry[at + 1] * (place - at)) * share * 0.7
    }
  }
}

/**
 * Singers are usually recorded in the middle, equally loud left and right. What
 * both sides share goes, except for the bass and the drum, which are there too.
 */
function quietSinger(channels: readonly Samples[], share: number, sampleRate: number): void {
  if (channels.length < 2) return
  const [left, right] = channels
  const middle = left.map((sample, index) => (sample + right[index]) / 2)
  /** Forwards and backwards, so that nothing is delayed and what is taken away fits exactly. */
  const both = (each: Filter) => {
    const samples = middle.slice()
    for (let turn = 0; turn < 2; turn += 1) {
      filter(samples, each)
      samples.reverse()
    }
    return samples
  }
  const body = both(design('cut', 150, 0, sampleRate))
  const air = both(design('cut', 9000, 0, sampleRate))
  for (let i = 0; i < left.length; i += 1) {
    const voice = (body[i] - air[i]) * share
    left[i] -= voice
    right[i] -= voice
  }
}

export function enhanceSamples(channels: readonly Float32Array[], sampleRate: number, enhance: SoundEnhance): Samples[] {
  const { clean, voice, bass, mid, treble, pitch } = enhance
  const filters = [
    ...(voice ? [design('cut', 85, 0, sampleRate), design('peak', 300, -2.5, sampleRate), design('peak', 3200, 3.5, sampleRate), design('high', 9000, 2, sampleRate)] : []),
    ...(bass !== 0 ? [design('low', 160, bass, sampleRate)] : []),
    ...(mid !== 0 ? [design('peak', 1200, mid, sampleRate, 0.7)] : []),
    ...(treble !== 0 ? [design('high', 5000, treble, sampleRate)] : []),
  ]
  const result = channels.map((channel) => {
    const samples = shiftPitch(removeNoise(channel, clean), pitch, sampleRate)
    for (const each of filters) filter(samples, each)
    return samples
  })
  if (voice && result.length > 0) evenOut(result, sampleRate)
  if (enhance.effect === 'karaoke') quietSinger(result, (enhance.effectAmount ?? 60) / 100, sampleRate)
  else if (enhance.effect) result.forEach((samples, side) => applyEffect(samples, enhance.effect!, (enhance.effectAmount ?? 60) / 100, sampleRate, side))
  return result
}
