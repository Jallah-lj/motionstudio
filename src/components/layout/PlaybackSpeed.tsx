import { useEffect, useRef, useState } from 'react'
import { PLAYBACK_SPEEDS, SLOWEST } from '../../engine/slow-motion'
import { choosePlaybackSpeed } from '../../services/playback-speed'
import { useEditorStore } from '../../stores/editor-store'
import { NumberField } from '../ui/NumberField'
import styles from './PlaybackSpeed.module.css'

const NAMES: Record<(typeof PLAYBACK_SPEEDS)[number], string> = { 1: 'Normal', 0.5: 'Half', 0.25: 'Quarter' }

/** Plays the whole scene in slow motion. */
export function PlaybackSpeed({ seconds }: { seconds: number }) {
  const speed = useEditorStore((state) => state.playbackSpeed)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handlePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', handlePointer)
    window.addEventListener('keydown', handleKey)
    return () => {
      window.removeEventListener('pointerdown', handlePointer)
      window.removeEventListener('keydown', handleKey)
    }
  }, [open])

  return (
    <div ref={rootRef} className={styles.root}>
      <button type="button" className={styles.trigger} data-slow={speed < 1 || undefined} aria-expanded={open} aria-haspopup="dialog" title="Playback speed" onClick={() => setOpen(!open)} data-testid="playback-speed">
        Speed <b>{speed}×</b>
      </button>
      {open && (
        <div className={styles.popover} role="dialog" aria-label="Playback speed">
          <div className={styles.choices} role="radiogroup" aria-label="Playback speed">
            {PLAYBACK_SPEEDS.map((option) => (
              <button key={option} type="button" role="radio" aria-checked={speed === option} onClick={() => choosePlaybackSpeed(option)} data-testid={`playback-speed-${option}`}>
                <strong>{option}×</strong>
                {NAMES[option]}
              </button>
            ))}
          </div>
          <div className={styles.custom}>
            <input type="range" min={SLOWEST} max={1} step={0.05} value={speed} aria-label="Custom speed slider" onChange={(event) => choosePlaybackSpeed(Number(event.target.value))} />
            <NumberField label="×" value={speed} min={SLOWEST} max={1} onCommit={choosePlaybackSpeed} testId="playback-speed-custom" />
          </div>
          <p data-testid="playback-speed-note">
            {speed < 1 ? `Slow motion: ${seconds.toFixed(1)} s plays in ${(seconds / speed).toFixed(1)} s, with its sound. Export starts at this speed too.` : 'Choose a slower speed for slow motion.'} Your keyframes stay the same.
          </p>
        </div>
      )}
    </div>
  )
}
