import { useCallback, useMemo, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { hasAnimation } from '../../engine/animation'
import { ANIMATABLE_PROPERTIES } from '../../engine/types'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { formatTimecode } from '../../utils/format'
import { Icons } from '../icons'
import { IconButton } from '../ui/IconButton'
import styles from './BottomTimeline.module.css'

export const PX_PER_FRAME = 8

/** Picks a ruler label interval that keeps labels readable and their count bounded. */
function labelStep(durationFrames: number): number {
  const candidates = [10, 30, 60, 150, 300, 600, 1500, 3000, 6000]
  return candidates.find((step) => durationFrames / step <= 400) ?? 10_000
}

/**
 * Timeline (Milestone 1): frame ruler, scrubbable playhead, one row per layer
 * and the current frame readout. Keyframe editing arrives in Milestone 2; rows
 * already render keyframe markers if a layer carries animation data.
 */
export function BottomTimeline() {
  const scene = useProjectStore(selectActiveScene)
  const fps = useProjectStore((state) => state.project.fps)
  const currentFrame = useEditorStore((state) => state.currentFrame)
  const isPlaying = useEditorStore((state) => state.isPlaying)
  const setFrame = useEditorStore((state) => state.setFrame)
  const togglePlaying = useEditorStore((state) => state.togglePlaying)
  const selectedIds = useSelectionStore((state) => state.selectedIds)
  const select = useSelectionStore((state) => state.select)
  const contentRef = useRef<HTMLDivElement>(null)

  const duration = scene.durationFrames
  const trackWidth = duration * PX_PER_FRAME
  const layers = useMemo(() => [...scene.layers].sort((a, b) => b.zIndex - a.zIndex), [scene.layers])
  const step = labelStep(duration)
  const labels = useMemo(() => {
    const result: number[] = []
    for (let frame = 0; frame < duration; frame += step) result.push(frame)
    return result
  }, [duration, step])

  const frameFromPointer = useCallback(
    (clientX: number) => {
      const rect = contentRef.current?.getBoundingClientRect()
      if (!rect) return 0
      return Math.floor((clientX - rect.left) / PX_PER_FRAME)
    },
    [],
  )

  const handleScrubStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    setFrame(frameFromPointer(event.clientX), duration)
  }
  const handleScrubMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) setFrame(frameFromPointer(event.clientX), duration)
  }

  return (
    <section className={styles.timeline} aria-label="Timeline">
      <header className={styles.header}>
        <div className={styles.transport}>
          <IconButton label="Go to start" icon={<Icons.SkipBack />} onClick={() => setFrame(0, duration)} />
          <IconButton
            label={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            icon={isPlaying ? <Icons.Pause /> : <Icons.Play />}
            active={isPlaying}
            onClick={togglePlaying}
            data-testid="timeline-play"
          />
        </div>
        <div className={styles.readout} data-testid="current-frame">
          <span className={styles.readoutLabel}>Frame</span>
          <span className={styles.readoutValue}>{currentFrame}</span>
          <span className={styles.readoutTotal}>/ {duration - 1}</span>
          <span className={styles.timecode}>{formatTimecode(currentFrame, fps)}</span>
          <span className={styles.fps}>{fps} fps</span>
        </div>
        <span className={styles.hint}>Keyframe animation arrives in Milestone 2</span>
      </header>

      <div className={styles.body}>
        <div className={styles.scroller}>
          <div className={styles.grid} style={{ width: trackWidth + 168 }}>
            {/* Ruler row */}
            <div className={styles.cornerCell}>Layers</div>
            <div
              className={styles.ruler}
              style={{ width: trackWidth }}
              onPointerDown={handleScrubStart}
              onPointerMove={handleScrubMove}
              data-testid="timeline-ruler"
              role="slider"
              aria-label="Playhead"
              aria-valuemin={0}
              aria-valuemax={duration - 1}
              aria-valuenow={currentFrame}
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'ArrowRight') setFrame(currentFrame + (event.shiftKey ? 10 : 1), duration)
                if (event.key === 'ArrowLeft') setFrame(currentFrame - (event.shiftKey ? 10 : 1), duration)
              }}
            >
              <div ref={contentRef} className={styles.rulerTicks} />
              {labels.map((frame) => (
                <span key={frame} className={styles.rulerLabel} style={{ left: frame * PX_PER_FRAME }}>
                  {frame}
                </span>
              ))}
            </div>

            {/* Layer rows */}
            {layers.map((layer) => {
              const selected = selectedIds.includes(layer.id)
              return (
                <div key={layer.id} className={styles.rowContents} data-selected={selected || undefined} data-hidden={!layer.visible || undefined}>
                  <button
                    type="button"
                    className={styles.rowLabel}
                    onClick={(event) => select(layer.id, { additive: event.shiftKey || event.ctrlKey || event.metaKey })}
                    data-testid="timeline-row"
                  >
                    {layer.name}
                  </button>
                  <div className={styles.track} style={{ width: trackWidth }} onPointerDown={handleScrubStart} onPointerMove={handleScrubMove}>
                    <div className={styles.trackBar} style={{ background: layer.fill }} />
                    {hasAnimation(layer) &&
                      ANIMATABLE_PROPERTIES.flatMap((property) => layer.animation.tracks[property] ?? []).map((key) => (
                        <span key={key.id} className={styles.keyframe} style={{ left: key.frame * PX_PER_FRAME }} />
                      ))}
                  </div>
                </div>
              )
            })}
            {layers.length === 0 && (
              <div className={styles.rowContents}>
                <div className={styles.rowLabelEmpty}>No layers</div>
                <div className={styles.track} style={{ width: trackWidth }} onPointerDown={handleScrubStart} onPointerMove={handleScrubMove} />
              </div>
            )}

            <div className={styles.playhead} style={{ left: 168 + currentFrame * PX_PER_FRAME }} data-testid="playhead">
              <span className={styles.playheadHandle} />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
