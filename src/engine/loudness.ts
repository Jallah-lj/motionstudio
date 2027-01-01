/**
 * Loudness as broadcasters and streaming services measure it (ITU-R BS.1770-4):
 * in LUFS, weighted like hearing, and without the quiet passages.
 */

export const LOUDNESS_TARGETS = [
  { id: 'online', name: 'YouTube, TikTok and Reels', lufs: -14 },
  { id: 'podcast', name: 'Podcast', lufs: -16 },
  { id: 'tv', name: 'Television (EBU R128)', lufs: -23 },
  { id: 'cinema', name: 'Cinema and festivals', lufs: -27 },
] as const
export type LoudnessTarget = (typeof LOUDNESS_TARGETS)[number]['id']

/** Loudest a sample may be after the change, in dB below full scale. */
export const PEAK_CEILING = -1

type Coefficients = readonly [b0: number, b1: number, b2: number, a1: number, a2: number]

function shelf(rate: number): Coefficients {
  const k = Math.tan((Math.PI * 1681.974450955533) / rate)
  const q = 0.7071752369554196
  const vh = 10 ** (3.999843853973347 / 20)
  const vb = vh ** 0.4996667741545416
  const a0 = 1 + k / q + k * k
  return [(vh + (vb * k) / q + k * k) / a0, (2 * (k * k - vh)) / a0, (vh - (vb * k) / q + k * k) / a0, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0]
}

function highpass(rate: number): Coefficients {
  const k = Math.tan((Math.PI * 38.13547087602444) / rate)
  const q = 0.5003270373238773
  const a0 = 1 + k / q + k * k
  return [1, -2, 1, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0]
}

/** Two passes in a row that go on where the last piece stopped. */
class Weighting {
  private readonly passes: { c: Coefficients; x1: number; x2: number; y1: number; y2: number }[]

  constructor(rate: number) {
    this.passes = [shelf(rate), highpass(rate)].map((c) => ({ c, x1: 0, x2: 0, y1: 0, y2: 0 }))
  }

  next(sample: number): number {
    let value = sample
    for (const pass of this.passes) {
      const [b0, b1, b2, a1, a2] = pass.c
      const out = b0 * value + b1 * pass.x1 + b2 * pass.x2 - a1 * pass.y1 - a2 * pass.y2
      pass.x2 = pass.x1
      pass.x1 = value
      pass.y2 = pass.y1
      pass.y1 = out
      value = out
    }
    return value
  }
}

const toLufs = (power: number) => -0.691 + 10 * Math.log10(power)
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

export interface Loudness {
  /** Null when there is nothing to hear. */
  lufs: number | null
  /** Loudest sample, in dB below full scale. */
  peak: number
}

/** Takes the sound piece by piece, so its length does not matter. */
export class LoudnessMeter {
  private readonly weights: Weighting[]
  private readonly step: number
  /** Power of each tenth of a second. */
  private readonly tenths: number[] = []
  private sum = 0
  private count = 0
  private loudest = 0

  constructor(rate: number, channels: number) {
    this.weights = Array.from({ length: channels }, () => new Weighting(rate))
    this.step = Math.round(rate / 10)
  }

  add(channels: readonly Float32Array[]): void {
    for (let i = 0; i < channels[0].length; i += 1) {
      channels.forEach((channel, index) => {
        const size = Math.abs(channel[i])
        if (size > this.loudest) this.loudest = size
        const weighted = this.weights[index].next(channel[i])
        this.sum += weighted * weighted
      })
      this.count += 1
      if (this.count === this.step) {
        this.tenths.push(this.sum / this.step)
        this.sum = 0
        this.count = 0
      }
    }
  }

  result(): Loudness {
    // Blocks of 0.4 s, each beginning 0.1 s after the last.
    const blocks: number[] = []
    for (let i = 0; i + 4 <= this.tenths.length; i += 1) blocks.push(mean(this.tenths.slice(i, i + 4)))
    const heard = blocks.filter((power) => toLufs(power) > -70)
    const gate = heard.length > 0 ? toLufs(mean(heard)) - 10 : 0
    const counted = heard.filter((power) => toLufs(power) > gate)
    return { lufs: counted.length > 0 ? toLufs(mean(counted)) : null, peak: 20 * Math.log10(Math.max(this.loudest, 1e-6)) }
  }
}

/** What to multiply the whole mix by, held back where it would distort. */
export function gainFor({ lufs, peak }: Loudness, target: number): { gain: number; held: boolean } | null {
  if (lufs === null) return null
  const wanted = target - lufs
  const most = PEAK_CEILING - peak
  return { gain: 10 ** (Math.min(wanted, most) / 20), held: wanted > most + 0.1 }
}
