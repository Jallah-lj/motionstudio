import { useEffect, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { cancelTracking, runTracking } from '../../services/motion-track'
import { useProjectStore } from '../../stores/project-store'
import { useStageStore } from '../../stores/stage-store'
import type { StageTool } from '../../stores/stage-store'
import { clamp } from '../../utils/math'
import type { Point } from '../../utils/viewport'
import styles from './StageTools.module.css'

/** Smallest side of the frame, in screen pixels. */
const SMALLEST = 18

/** A frame to put around the thing to follow, and the search itself. */
export function TrackTool({ tool, origin, scale }: { tool: Extract<StageTool, { kind: 'track' }>; origin: Point; scale: number }) {
  const changeTrack = useStageStore((state) => state.changeTrack)
  const width = useProjectStore((state) => state.project.width)
  const height = useProjectStore((state) => state.project.height)
  const drag = useRef<{ x: number; y: number; box: typeof tool.box; resize: boolean } | null>(null)
  const { box, progress } = tool
  const busy = progress !== null
  useEffect(() => () => {
    // Leaving the editor in the middle of it must not leave it running.
    if (!useStageStore.getState().tool) cancelTracking()
  }, [])

  const start = (event: ReactPointerEvent<HTMLElement>, resize: boolean) => {
    if (busy || event.button !== 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { x: event.clientX, y: event.clientY, box, resize }
  }
  const move = (event: ReactPointerEvent<HTMLElement>) => {
    const now = drag.current
    if (!now) return
    event.stopPropagation()
    const [dx, dy] = [(event.clientX - now.x) / scale, (event.clientY - now.y) / scale]
    const least = SMALLEST / scale
    if (now.resize) changeTrack({ box: { ...now.box, width: clamp(now.box.width + dx, least, width), height: clamp(now.box.height + dy, least, height) } })
    else changeTrack({ box: { ...now.box, x: clamp(now.box.x + dx, -now.box.width / 2, width - now.box.width / 2), y: clamp(now.box.y + dy, -now.box.height / 2, height - now.box.height / 2) } })
  }
  const end = () => (drag.current = null)

  return (
    <div className={styles.sheet} style={{ overflow: 'hidden' }} data-testid="track-tool">
      <div
        className={styles.target}
        style={{ left: origin.x + box.x * scale, top: origin.y + box.y * scale, width: box.width * scale, height: box.height * scale }}
        onPointerDown={(event) => start(event, false)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        data-testid="track-target"
      >
        <i onPointerDown={(event) => start(event, true)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} data-testid="track-resize" />
      </div>
      <div className={styles.tracker} role="dialog" aria-label="Follow something in the video">
        {busy ? (
          <>
            <div className={styles.trackerRow}>
              <strong>Following…</strong>
              <span>{Math.round(progress * 100)}%</span>
            </div>
            <div className={styles.progress} role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
              <i style={{ width: `${progress * 100}%` }} />
            </div>
          </>
        ) : (
          <>
            <strong>What should it follow?</strong>
            <p>Put the frame around something with clear edges, such as a face, a logo or a wheel.</p>
          </>
        )}
        <div className={styles.trackerRow}>
          <label>
            <input type="checkbox" checked={tool.size} disabled={busy} onChange={(event) => changeTrack({ size: event.target.checked })} data-testid="track-size" />
            Grow and shrink with it
          </label>
          <div className={styles.trackerButtons}>
            <button type="button" onClick={cancelTracking} data-testid="track-cancel">Cancel</button>
            {!busy && (
              <button type="button" className={styles.go} onClick={() => void runTracking(tool)} data-testid="track-start">Follow</button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
