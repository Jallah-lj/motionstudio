import { describe, expect, it } from 'vitest'
import { enhanceSamples, fft, removeNoise, resampleAt, shiftPitch } from '../../src/audio/sound-processing'
import { planClip } from '../../src/engine/audio-operations'
import type { SoundClip } from '../../src/engine/audio-operations'
import { duckUnder, findSound, levelFor, NO_ENHANCE, pausesBetween, sanitizeEnhance, sanitizeLevels, silenceThreshold, volumeAt } from '../../src/engine/sound-settings'

const RATE = 16_000
const tone = (frequency: number, seconds: number, volume = 0.5) => Float32Array.from({ length: seconds * RATE }, (_, i) => volume * Math.sin((2 * Math.PI * frequency * i) / RATE))
const rms = (samples: Float32Array) => Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length)
/** Always the same noise, so the test is too. */
function noise(length: number, volume: number): Float32Array<ArrayBuffer> {
  let seed = 1
  return Float32Array.from({ length }, () => {
    seed = (seed * 16807) % 2147483647
    return ((seed / 2147483647) * 2 - 1) * volume
  })
}
/** How much of one pitch there is. */
function strength(samples: Float32Array, frequency: number): number {
  let [re, im] = [0, 0]
  samples.forEach((sample, i) => {
    re += sample * Math.cos((2 * Math.PI * frequency * i) / RATE)
    im += sample * Math.sin((2 * Math.PI * frequency * i) / RATE)
  })
  return (2 * Math.hypot(re, im)) / samples.length
}

describe('sound processing', () => {
  it('goes to the spectrum and back', () => {
    const [re, im] = [tone(1000, 0.064), new Float32Array(1024)]
    const before = re.slice()
    fft(re, im)
    fft(re, im, true)
    expect(Math.max(...re.map((value, i) => Math.abs(value - before[i])))).toBeLessThan(1e-4)
  })

  it('removes noise and keeps the voice', () => {
    const hiss = noise(RATE * 3, 0.05)
    const speech = hiss.map((sample, i) => sample + (i > RATE && i < RATE * 2 ? 0.4 * Math.sin((2 * Math.PI * 440 * i) / RATE) : 0))
    const cleaned = removeNoise(speech, 80)
    expect(rms(cleaned.subarray(4000, 12_000))).toBeLessThan(rms(speech.subarray(4000, 12_000)) / 4)
    expect(strength(cleaned.subarray(RATE + 4000, RATE + 12_000), 440)).toBeGreaterThan(0.36)
  })

  it('leaves sound without noise removal untouched', () => {
    const sound = tone(300, 1)
    expect(removeNoise(sound, 0)).toEqual(sound)
  })

  it('changes the pitch and not the length', () => {
    const higher = shiftPitch(tone(400, 1), 12, RATE)
    expect(higher).toHaveLength(RATE)
    const middle = higher.subarray(4000, 12_000)
    expect(strength(middle, 800)).toBeGreaterThan(0.35)
    expect(strength(middle, 400)).toBeLessThan(0.05)
  })

  it.each([['bass', 60, 6000], ['treble', 7000, 100], ['mid', 1200, 40]] as const)('turns up the %s alone', (band, inside, outside) => {
    const gain = (frequency: number) => {
      const [made] = enhanceSamples([tone(frequency, 0.5)], RATE, { ...NO_ENHANCE, [band]: 6 })
      return 20 * Math.log10(rms(made.subarray(2000)) / rms(tone(frequency, 0.5).subarray(2000)))
    }
    expect(gain(inside)).toBeGreaterThan(4.5)
    expect(Math.abs(gain(outside))).toBeLessThan(1)
  })

  it('brings quiet and loud speech closer together without distorting', () => {
    const [quiet] = enhanceSamples([tone(500, 1, 0.05)], RATE, { ...NO_ENHANCE, voice: true })
    const [loud] = enhanceSamples([tone(500, 1, 0.9)], RATE, { ...NO_ENHANCE, voice: true })
    expect(rms(loud) / rms(quiet)).toBeLessThan(18 * 0.6)
    expect(Math.max(...loud)).toBeLessThanOrEqual(1)
  })

  it('reads samples backwards and stays silent outside', () => {
    expect([...resampleAt(Float32Array.of(1, 2, 3), Float64Array.of(3, -1), 4, 4)]).toEqual([0, 3, 2, 1])
  })
})

describe('sound settings', () => {
  it('drops settings that change nothing', () => {
    expect(sanitizeEnhance(NO_ENHANCE)).toBeUndefined()
    expect(sanitizeEnhance({ ...NO_ENHANCE, bass: 40, pitch: NaN })).toEqual({ ...NO_ENHANCE, bass: 12 })
    expect(sanitizeLevels([])).toBeUndefined()
  })

  it('finds the pauses in speech', () => {
    const samples = new Float32Array(RATE * 4)
    samples.set(tone(300, 1), RATE * 0.5)
    samples.set(tone(300, 1), RATE * 2.5)
    const sounds = findSound(samples, RATE, { threshold: silenceThreshold(samples, RATE), margin: 0 })
    expect(sounds.map(({ from, to }) => [from, to].map((at) => Math.round(at * 10) / 10))).toEqual([[0.5, 1.5], [2.5, 3.5]])
    expect(pausesBetween(sounds, 4).map(({ from, to }) => Math.round((to - from) * 10) / 10)).toEqual([0.5, 1, 0.5])
  })

  it('makes sounds equally loud without cutting off peaks', () => {
    const [quiet, loud] = [levelFor(tone(300, 2, 0.05), RATE)!, levelFor(tone(300, 2, 0.4), RATE)!]
    expect(0.05 * 10 ** (quiet / 20)).toBeCloseTo(0.4 * 10 ** (loud / 20), 2)
    expect(levelFor(new Float32Array(RATE), RATE)).toBeNull()
  })

  it('lowers music under speech and brings it back', () => {
    const levels = duckUnder([{ from: 2, to: 3 }, { from: 3.2, to: 4 }, { from: 8, to: 9 }], { from: 0, to: 10 })
    expect([1, 2.5, 3.1, 6, 8.5, 9.9].map((at) => volumeAt(levels, at))).toEqual([1, 0.25, 0.25, 1, 0.25, 1])
  })

  it('follows volume points through a trimmed clip at any speed', () => {
    const clip = { id: 'c', assetId: 'a', name: 'c', startFrame: 0, offset: 2, duration: 4, volume: 0.5, fadeIn: 0, fadeOut: 0, muted: false, levels: [{ at: 3, volume: 1 }, { at: 4, volume: 0 }] } satisfies SoundClip
    const at = (gain: { at: number; value: number }[]) => gain.map(({ at, value }) => [at, value])
    expect(at(planClip(clip, 30, 0, 10)!.gain)).toEqual([[0, 0.5], [1, 0.5], [2, 0], [4, 0]])
    expect(at(planClip({ ...clip, speed: 0.5, duration: 8 }, 30, 0, 10)!.gain)).toEqual([[0, 0.5], [2, 0.5], [4, 0], [8, 0]])
  })
})
