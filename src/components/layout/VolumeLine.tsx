import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { sanitizeLevels, volumeAt } from '../../engine/sound-settings'
import { LIMITS } from '../../engine/types'
import type { AudioClip, VolumePoint } from '../../engine/types'
import { useProjectStore } from '../../stores/project-store'
import { clamp } from '../../utils/math'
import styles from './BottomTimeline.module.css'

/** Normal volume lies above the middle, so there is more room for quieter than for louder. */
const NORMAL = 0.34
const heightOf = (volume: number) => (volume <= 1 ? 1 - volume * (1 - NORMAL) : NORMAL * (1 - (volume - 1) / (LIMITS.maxVolume - 1)))
const volumeOf = (height: number) => clamp(height >= NORMAL ? (1 - height) / (1 - NORMAL) : 1 + (1 - height / NORMAL) * (LIMITS.maxVolume - 1), 0, LIMITS.maxVolume)

const DOUBLE_MS = 400

/** Volume along a selected sound: double-click the line to add a point, drag points, double-click one to remove it. */
export function VolumeLine({ clip, editable }: { clip: AudioClip; editable: boolean }) {
  const updateAudioClip = useProjectStore((state) => state.updateAudioClip)
  const lastPress = useRef(0)
  const [dragged, setDragged] = useState<number | null>(null)
  const { offset, duration } = clip
  const levels = clip.levels ?? []
  const shown = levels.map((point, index) => ({ ...point, index })).filter(({ at }) => at >= offset && at <= offset + duration)
  const percent = (at: number) => ((at - offset) / duration) * 100
  const line = [{ at: offset, volume: volumeAt(levels, offset) }, ...shown, { at: offset + duration, volume: volumeAt(levels, offset + duration) }]

  const save = (next: VolumePoint[], coalesceKey?: string) => updateAudioClip(clip.id, { levels: next }, { coalesceKey })
  const placeOf = (event: ReactPointerEvent) => {
    const box = event.currentTarget.closest<HTMLElement>('[data-volume-line]')!.getBoundingClientRect()
    return { at: offset + clamp((event.clientX - box.left) / box.width, 0, 1) * duration, volume: volumeOf((event.clientY - box.top) / box.height) }
  }
  const move = (index: number, at: number, volume: number) => {
    // Points can't pass each other.
    const place = clamp(at, (levels[index - 1]?.at ?? offset - 0.01) + 0.01, (levels[index + 1]?.at ?? offset + duration + 0.01) - 0.01)
    save(levels.map((point, other) => (other === index ? { at: place, volume: Math.abs(volume - 1) < 0.04 ? 1 : volume } : point)), `levels-${clip.id}`)
  }
  /**
   * Two quick presses add a point: one only selects, and pulling moves the sound, as anywhere else on it.
   * Counted here, because the sound captures the pointer and so gets the browser's own double-clicks.
   */
  const press = (event: ReactPointerEvent) => {
    if (event.button !== 0) return
    const { at } = placeOf(event)
    const { clientX, clientY } = event
    const release = (up: PointerEvent) => {
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      if (up.type !== 'pointerup' || Math.hypot(up.clientX - clientX, up.clientY - clientY) >= 4) return
      const second = up.timeStamp - lastPress.current < DOUBLE_MS
      lastPress.current = second ? 0 : up.timeStamp
      if (second) save(sanitizeLevels([...levels, { at, volume: volumeAt(levels, at) }]) ?? [])
    }
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
  }
  const remove = (index: number) => save(levels.filter((_, other) => other !== index))
  const handleKey = (event: KeyboardEvent, index: number) => {
    const { at, volume } = levels[index]
    if (event.key === 'ArrowUp') move(index, at, volume + 0.05)
    else if (event.key === 'ArrowDown') move(index, at, volume - 0.05)
    else if (event.key === 'ArrowLeft') move(index, at - 0.05, volume)
    else if (event.key === 'ArrowRight') move(index, at + 0.05, volume)
    else if (event.key === 'Delete' || event.key === 'Backspace') remove(index)
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <div className={styles.volumeLine} data-volume-line data-testid="volume-line">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        {editable && <polyline className={styles.volumeHit} points={line.map(({ at, volume }) => `${percent(at)},${heightOf(volume) * 100}`).join(' ')} onPointerDown={press} />}
        <polyline points={line.map(({ at, volume }) => `${percent(at)},${heightOf(volume) * 100}`).join(' ')} />
      </svg>
      {editable && shown.map(({ at, volume, index }) => (
        <button
          key={index}
          type="button"
          style={{ left: `${percent(at)}%`, top: `${heightOf(volume) * 100}%` }}
          aria-label={`Volume point: ${Math.round(volume * 100)} percent`}
          data-testid="volume-point"
          onPointerDown={(event) => {
            // The sound itself must not move.
            event.stopPropagation()
            event.currentTarget.setPointerCapture(event.pointerId)
            setDragged(index)
          }}
          onPointerMove={(event) => {
            if (dragged !== index || !event.currentTarget.hasPointerCapture(event.pointerId)) return
            event.stopPropagation()
            const place = placeOf(event)
            move(index, place.at, place.volume)
          }}
          onPointerUp={() => setDragged(null)}
          onPointerCancel={() => setDragged(null)}
          onDoubleClick={() => remove(index)}
          onKeyDown={(event) => handleKey(event, index)}
        >
          {dragged === index && <output>{Math.round(volume * 100)}%</output>}
        </button>
      ))}
    </div>
  )
}
