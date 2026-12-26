import { rampSpeedAt } from '../../engine/clip-timing'
import type { SpeedRamp } from '../../engine/types'
import { rampHeight } from '../../engine/ramp-curve'
import styles from './BottomTimeline.module.css'

const STEPS = 48

/** The speed of a clip as a line along its bar: high is fast. */
export function RampLine({ ramp, left, width }: { ramp: SpeedRamp; left: number; width: number }) {
  const path = Array.from({ length: STEPS + 1 }, (_, index) => {
    const at = index / STEPS
    return `${index === 0 ? 'M' : 'L'}${(at * 100).toFixed(2)} ${(96 - rampHeight(rampSpeedAt(ramp, at)) * 92).toFixed(2)}`
  }).join('')
  return (
    <svg className={styles.rampLine} style={{ left, width }} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" data-testid="ramp-line">
      <path d={path} />
    </svg>
  )
}
