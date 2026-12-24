import type { Layer } from '../../engine/types'
import { useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { clamp } from '../../utils/math'
import styles from './BottomTimeline.module.css'
import { PX_PER_FRAME } from './timeline-scale'
import { useTimelineDrag } from './useTimelineDrag'

/** The time a layer is on screen. Drag either end to change it. */
export function LayerBar({ layer, durationFrames }: { layer: Layer; durationFrames: number }) {
  const updateLayer = useProjectStore((state) => state.updateLayer)
  const select = useSelectionStore((state) => state.select)

  const range = (mode: 'start' | 'end' | null, delta: number) => {
    const end = Math.min(layer.outFrame ?? durationFrames, durationFrames)
    const start = Math.min(layer.inFrame, end - 1)
    return {
      start: mode === 'start' ? clamp(start + delta, 0, end - 1) : start,
      end: mode === 'end' ? clamp(end + delta, start + 1, durationFrames) : end,
    }
  }
  const { mode, delta, handlers } = useTimelineDrag<'start' | 'end'>(
    () => select(layer.id),
    (dropped, frames) => {
      const next = range(dropped, frames)
      // Reaching the end means "until the scene ends", even if the scene gets longer later.
      updateLayer(layer.id, dropped === 'start' ? { inFrame: next.start } : { outFrame: next.end >= durationFrames ? null : next.end })
    },
  )
  const { start, end } = range(mode, delta)

  return (
    <>
      <div
        className={styles.trackBar}
        style={{ left: start * PX_PER_FRAME, width: (end - start) * PX_PER_FRAME, background: layer.type === 'image' ? '#8b8f99' : layer.fill }}
        data-testid="layer-bar"
        data-in={start}
        data-out={end}
      />
      {!layer.locked && (
        <>
          <div className={styles.trimHandle} style={{ left: start * PX_PER_FRAME }} title="Drag to change when this layer appears" data-testid="layer-trim-start" {...handlers('start')} />
          <div className={styles.trimHandle} style={{ left: end * PX_PER_FRAME - 6 }} title="Drag to change when this layer disappears" data-testid="layer-trim-end" {...handlers('end')} />
        </>
      )}
    </>
  )
}
