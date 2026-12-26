import { useEffect, useRef } from 'react'
import { playbackLevel } from '../../hooks/usePlayback'
import { useEditorStore } from '../../stores/editor-store'
import styles from './BottomTimeline.module.css'

/** Quietest level shown, in decibels. */
const FLOOR = -48
const HOLD_MS = 900

/** How loud the sound is while it plays. Turns red where it would distort. */
export function LevelMeter() {
  const ref = useRef<HTMLDivElement>(null)
  const isPlaying = useEditorStore((state) => state.isPlaying)
  useEffect(() => {
    const meter = ref.current
    if (!meter || !isPlaying) return
    let request = 0
    let shown = 0
    let peak = 0
    let peakAt = 0
    const draw = (now: number) => {
      const loud = playbackLevel()
      const share = loud > 0 ? Math.min(1, Math.max(0, 1 - (20 * Math.log10(loud)) / FLOOR)) : 0
      // Up at once and down gently, so that it can be read.
      shown = Math.max(share, shown - 0.02)
      if (share >= peak || now - peakAt > HOLD_MS) {
        peak = share
        peakAt = now
      }
      meter.style.setProperty('--level', String(shown))
      meter.style.setProperty('--peak', String(peak))
      if (loud >= 1) meter.dataset.over = ''
      request = requestAnimationFrame(draw)
    }
    request = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(request)
      meter.style.removeProperty('--level')
      meter.style.removeProperty('--peak')
      delete meter.dataset.over
    }
  }, [isPlaying])
  return <div ref={ref} className={`${styles.meter} ${styles.inMore}`} role="img" aria-label="Loudness" title="Loudness. Red means the sound is too loud and will distort." data-testid="level-meter" />
}
