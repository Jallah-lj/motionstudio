import { clamp } from '../utils/math'
import { rampSpeedAt } from './clip-timing'
import { LIMITS } from './types'
import type { SpeedPoint } from './types'

/** Twice as fast is as far from normal as half as fast, so the scale is logarithmic. */
const LOW = Math.log2(LIMITS.minRampSpeed)
const HIGH = Math.log2(LIMITS.maxRampSpeed)

/** Where a speed is drawn: 0 at the bottom of the graph, 1 at the top. */
export const rampHeight = (speed: number) => (Math.log2(clamp(speed, LIMITS.minRampSpeed, LIMITS.maxRampSpeed)) - LOW) / (HIGH - LOW)

const STEPS = 90

/** The curve as an SVG path in a box of this size. */
export function curvePath(points: readonly SpeedPoint[], width: number, height: number): string {
  return Array.from({ length: STEPS + 1 }, (_, index) => {
    const at = index / STEPS
    return `${index === 0 ? 'M' : 'L'}${(at * width).toFixed(1)} ${((1 - rampHeight(rampSpeedAt({ points }, at))) * height).toFixed(1)}`
  }).join('')
}

export function speedAtHeight(height: number): number {
  const speed = 2 ** (LOW + clamp(height, 0, 1) * (HIGH - LOW))
  // Easy to land on exactly normal speed.
  return Math.abs(Math.log2(speed)) < 0.12 ? 1 : Math.round(speed * 100) / 100
}
