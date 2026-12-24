/**
 * Finds the beats of a piece of music.
 *
 * 1. Loudness is measured about 86 times a second, with extra weight on the
 *    low notes that carry the beat; sudden rises are note onsets.
 * 2. The tempo is the spacing at which the onsets best match themselves.
 * 3. From the best starting point, beats are followed one at a time, each
 *    nudged towards a nearby onset, so music that drifts stays in step.
 *
 * Returns seconds from the start of `samples`.
 */
const STEPS_PER_SECOND = 86
const SLOWEST_BPM = 70
const FASTEST_BPM = 160
/** The tempo is worked out from at most this much music. */
const TEMPO_SECONDS = 120

function onsets(samples: Float32Array, hop: number): Float32Array {
  const result = new Float32Array(Math.floor(samples.length / hop))
  let low = 0
  let previous: number | null = null
  for (let step = 0; step < result.length; step += 1) {
    let energy = 0
    for (let i = step * hop; i < (step + 1) * hop; i += 1) {
      low += 0.03 * (samples[i] - low)
      energy += low * low * 6 + samples[i] * samples[i]
    }
    const level = Math.log(1e-6 + energy)
    result[step] = previous === null ? 0 : Math.max(0, level - previous)
    previous = level
  }
  return result
}

function findPeriod(strength: Float32Array, stepsPerSecond: number): number {
  let best = 0
  let period = stepsPerSecond / 2
  for (let bpm = SLOWEST_BPM; bpm <= FASTEST_BPM; bpm += 0.25) {
    const candidate = (stepsPerSecond * 60) / bpm
    let score = 0
    for (let multiple = 1; multiple <= 4; multiple += 1) {
      const lag = candidate * multiple
      const whole = Math.floor(lag)
      const part = lag - whole
      for (let i = 0; i + whole + 1 < strength.length; i += 1) score += strength[i] * (strength[i + whole] * (1 - part) + strength[i + whole + 1] * part)
    }
    if (score > best) {
      best = score
      period = candidate
    }
  }
  return best > 0 ? period : 0
}

export function detectBeats(samples: Float32Array, sampleRate: number): number[] {
  const hop = Math.max(1, Math.round(sampleRate / STEPS_PER_SECOND))
  const stepsPerSecond = sampleRate / hop
  const strength = onsets(samples, hop)
  const opening = strength.subarray(0, Math.round(TEMPO_SECONDS * stepsPerSecond))
  const period = findPeriod(opening, stepsPerSecond)
  if (period === 0 || strength.length < period * 4) return []
  const at = (step: number) => (strength[step] ?? 0) + (strength[step + 1] ?? 0)

  let start = 0
  let best = -1
  for (let offset = 0; offset < period; offset += 1) {
    let score = 0
    for (let step = offset; step < opening.length; step += period) score += at(Math.round(step))
    if (score > best) {
      best = score
      start = offset
    }
  }

  const beats: number[] = []
  const reach = Math.floor(period * 0.1)
  for (let beat = start; beat < strength.length; beat += period) {
    const centre = Math.round(beat)
    let nearest = centre
    for (let step = centre - reach; step <= centre + reach; step += 1) if (at(step) > at(nearest)) nearest = step
    if (at(nearest) > 0.5) beat += (nearest - centre) * 0.25
    beats.push(beat / stepsPerSecond)
  }
  return beats
}
