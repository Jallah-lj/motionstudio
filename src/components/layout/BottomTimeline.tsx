import { useCallback, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { listKeyframes } from '../../engine/keyframe-operations'
import { DEFAULT_BEZIER, EASINGS } from '../../engine/types'
import type { AnimatableProperty, EasingName, KeyframeRef, Layer } from '../../engine/types'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import type { BezierCurve } from '../../utils/bezier'
import { formatTimecode } from '../../utils/format'
import { Icons } from '../icons'
import { splitSelection } from '../../services/clipboard'
import { BezierEditor } from '../ui/BezierEditor'
import { IconButton } from '../ui/IconButton'
import styles from './BottomTimeline.module.css'
import { LayerBar } from './LayerBar'
import { AudioRow } from './AudioRow'
import { PX_PER_FRAME } from './timeline-scale'

const PROPERTY_LABELS: Record<AnimatableProperty, string> = {
  x: 'Position X',
  y: 'Position Y',
  width: 'Width',
  height: 'Height',
  rotation: 'Rotation',
  opacity: 'Opacity',
  fill: 'Fill colour',
  scale: 'Scale',
  reveal: 'Typed text',
}

const EASING_LABELS: Record<EasingName, string> = {
  linear: 'Linear',
  easeIn: 'Ease in',
  easeOut: 'Ease out',
  easeInOut: 'Ease in-out',
  hold: 'Hold',
  custom: 'Custom curve',
}

type TimelineKey = KeyframeRef & { frame: number; easing: EasingName; bezier?: BezierCurve }

const refKey = (ref: KeyframeRef) => `${ref.layerId}:${ref.property}:${ref.keyframeId}`

/** Picks a ruler label interval that keeps labels readable and their count bounded. */
function labelStep(durationFrames: number): number {
  const candidates = [10, 30, 60, 150, 300, 600, 1500, 3000, 6000]
  return candidates.find((step) => durationFrames / step <= 400) ?? 10_000
}

interface KeyDrag {
  pointerId: number
  startX: number
  /** Frame of the grabbed diamond when the drag began. */
  startFrame: number
  refs: KeyframeRef[]
  delta: number
  moved: boolean
}

/**
 * Timeline: frame ruler, scrubbable playhead, one row per layer with its
 * keyframes (expand a layer to see per-property tracks). Keyframes can be
 * selected (Shift/Ctrl to add), dragged in time, given an easing, or deleted.
 */
export function BottomTimeline() {
  const scene = useProjectStore(selectActiveScene)
  const fps = useProjectStore((state) => state.project.fps)
  const moveKeyframes = useProjectStore((state) => state.moveKeyframes)
  const removeKeyframes = useProjectStore((state) => state.removeKeyframes)
  const setKeyframesEasing = useProjectStore((state) => state.setKeyframesEasing)
  const currentFrame = useEditorStore((state) => state.currentFrame)
  const isPlaying = useEditorStore((state) => state.isPlaying)
  const setFrame = useEditorStore((state) => state.setFrame)
  const togglePlaying = useEditorStore((state) => state.togglePlaying)
  const selectedIds = useSelectionStore((state) => state.selectedIds)
  const selectedAudioId = useSelectionStore((state) => state.selectedAudioId)
  const selectedKeyframes = useSelectionStore((state) => state.selectedKeyframes)
  const select = useSelectionStore((state) => state.select)
  const selectKeyframes = useSelectionStore((state) => state.selectKeyframes)
  const clearKeyframeSelection = useSelectionStore((state) => state.clearKeyframeSelection)
  const contentRef = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [curveOpen, setCurveOpen] = useState(false)
  const [drag, setDrag] = useState<KeyDrag | null>(null)

  const duration = scene.durationFrames
  const trackWidth = duration * PX_PER_FRAME
  const layers = useMemo(() => [...scene.layers].sort((a, b) => b.zIndex - a.zIndex), [scene.layers])
  const step = labelStep(duration)
  const labels = useMemo(() => {
    const result: number[] = []
    for (let frame = 0; frame < duration; frame += step) result.push(frame)
    return result
  }, [duration, step])
  const selectedKeySet = useMemo(() => new Set(selectedKeyframes.map(refKey)), [selectedKeyframes])
  const draggingKeySet = useMemo(() => new Set(drag?.moved ? drag.refs.map(refKey) : []), [drag])

  const allKeys = useMemo(() => {
    const byRef = new Map<string, TimelineKey>()
    for (const layer of scene.layers) for (const key of listKeyframes(layer)) byRef.set(refKey(key), key)
    return byRef
  }, [scene.layers])
  const selectedEasings = new Set(selectedKeyframes.map((ref) => allKeys.get(refKey(ref))?.easing).filter(Boolean))
  const sharedEasing = selectedEasings.size === 1 ? ([...selectedEasings][0] as EasingName) : ''

  const firstSelected = selectedKeyframes.length > 0 ? allKeys.get(refKey(selectedKeyframes[0])) : undefined
  const showCurve = curveOpen && sharedEasing === 'custom'

  const frameFromPointer = useCallback((clientX: number) => {
    const rect = contentRef.current?.getBoundingClientRect()
    if (!rect) return 0
    return Math.floor((clientX - rect.left) / PX_PER_FRAME)
  }, [])

  const handleScrubStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    if (!event.shiftKey) clearKeyframeSelection()
    setFrame(frameFromPointer(event.clientX), duration)
  }
  const handleScrubMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) setFrame(frameFromPointer(event.clientX), duration)
  }

  // ---- Keyframe interaction ----

  const handleKeyPointerDown = (event: ReactPointerEvent<HTMLButtonElement>, refs: KeyframeRef[], frame: number) => {
    if (event.button !== 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    const additive = event.shiftKey || event.ctrlKey || event.metaKey
    const alreadySelected = refs.every((ref) => selectedKeySet.has(refKey(ref)))
    if (additive) selectKeyframes(refs, { additive: true })
    else if (!alreadySelected) selectKeyframes(refs)
    setFrame(frame, duration)
    // Drag the whole selection when grabbing a selected key, otherwise just this key.
    const current = useSelectionStore.getState().selectedKeyframes
    const dragRefs = additive || !alreadySelected ? (additive ? current : refs) : current
    setDrag({ pointerId: event.pointerId, startX: event.clientX, startFrame: frame, refs: dragRefs, delta: 0, moved: false })
  }

  const handleKeyPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!drag || drag.pointerId !== event.pointerId) return
    const delta = Math.round((event.clientX - drag.startX) / PX_PER_FRAME)
    if (delta !== drag.delta || (!drag.moved && delta !== 0)) setDrag({ ...drag, delta, moved: drag.moved || delta !== 0 })
  }

  const handleKeyPointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!drag || drag.pointerId !== event.pointerId) return
    setDrag(null)
    if (drag.moved && drag.delta !== 0) {
      moveKeyframes(drag.refs, drag.delta)
      setFrame(drag.startFrame + drag.delta, duration)
    }
  }

  const displayFrame = (key: TimelineKey) =>
    draggingKeySet.has(refKey(key)) ? Math.min(Math.max(0, key.frame + (drag?.delta ?? 0)), duration - 1) : key.frame

  const renderDiamond = (refs: TimelineKey[], frame: number, property: AnimatableProperty | 'summary', layer: Layer) => {
    const selected = refs.every((ref) => selectedKeySet.has(refKey(ref)))
    const label = property === 'summary' ? `${layer.name} keyframe at frame ${frame}` : `${PROPERTY_LABELS[property]} keyframe at frame ${frame}`
    return (
      <button
        key={`${property}-${refs.map((ref) => ref.keyframeId).join('-')}`}
        type="button"
        className={styles.keyframe}
        style={{ left: frame * PX_PER_FRAME + PX_PER_FRAME / 2 }}
        data-selected={selected || undefined}
        data-frame={frame}
        data-property={property}
        data-testid="keyframe"
        aria-label={label}
        aria-pressed={selected}
        title={`${label}${refs.length === 1 ? ` · ${EASING_LABELS[refs[0].easing]}` : ''}`}
        onPointerDown={(event) => handleKeyPointerDown(event, refs, frame)}
        onPointerMove={handleKeyPointerMove}
        onPointerUp={handleKeyPointerUp}
        onPointerCancel={() => setDrag(null)}
      />
    )
  }

  const toggleExpanded = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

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
          <IconButton
            label="Split at playhead (S)"
            icon={<Icons.Scissors />}
            disabled={selectedIds.length === 0 && !selectedAudioId}
            onClick={splitSelection}
            data-testid="split"
          />
        </div>
        <div className={styles.readout} data-testid="current-frame">
          <span className={styles.readoutLabel}>Frame</span>
          <span className={styles.readoutValue}>{currentFrame}</span>
          <span className={styles.readoutTotal}>/ {duration - 1}</span>
          <span className={styles.timecode}>{formatTimecode(currentFrame, fps)}</span>
          <span className={styles.fps}>{fps} fps</span>
        </div>
        {selectedKeyframes.length > 0 ? (
          <div className={styles.keyTools} data-testid="keyframe-tools">
            <span className={styles.keyCount}>
              {selectedKeyframes.length} keyframe{selectedKeyframes.length === 1 ? '' : 's'}
            </span>
            <select
              className={styles.easingSelect}
              aria-label="Keyframe easing"
              data-testid="keyframe-easing"
              value={sharedEasing}
              onChange={(event) => {
                const easing = event.target.value as EasingName
                setKeyframesEasing(selectedKeyframes, easing)
                setCurveOpen(easing === 'custom')
              }}
            >
              {sharedEasing === '' && (
                <option value="" disabled>
                  Mixed
                </option>
              )}
              {EASINGS.map((easing) => (
                <option key={easing} value={easing}>
                  {EASING_LABELS[easing]}
                </option>
              ))}
            </select>
            {sharedEasing === 'custom' && (
              <IconButton
                label={showCurve ? 'Close curve editor' : 'Edit curve'}
                icon={<Icons.Curve />}
                active={showCurve}
                onClick={() => setCurveOpen(!showCurve)}
                data-testid="edit-curve"
              />
            )}
            {showCurve && (
              <div className={styles.curvePopover} role="dialog" aria-label="Easing curve">
                <BezierEditor
                  value={firstSelected?.bezier ?? DEFAULT_BEZIER}
                  onChange={(curve) => setKeyframesEasing(selectedKeyframes, 'custom', curve, { coalesceKey: 'bezier' })}
                />
              </div>
            )}
            <IconButton
              label="Delete keyframes (Delete)"
              icon={<Icons.Trash />}
              onClick={() => {
                removeKeyframes(selectedKeyframes, currentFrame)
                clearKeyframeSelection()
              }}
            />
          </div>
        ) : (
          <span className={styles.hint}>Click ◇ next to a property to animate it</span>
        )}
      </header>

      <div className={styles.body}>
        <div className={styles.scroller}>
          <div className={styles.grid} style={{ width: `calc(var(--label-width) + ${trackWidth}px)` }}>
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

            {layers.map((layer) => {
              const selected = selectedIds.includes(layer.id)
              const keys = listKeyframes(layer)
              const isExpanded = expanded.has(layer.id) && keys.length > 0
              // Summary diamonds: one per frame that holds any keyframe of this layer.
              const byFrame = new Map<number, TimelineKey[]>()
              for (const key of keys) {
                const frame = displayFrame(key)
                byFrame.set(frame, [...(byFrame.get(frame) ?? []), key])
              }
              const properties = [...new Set(keys.map((key) => key.property))]
              return (
                <div key={layer.id} className={styles.rowGroup}>
                  <div className={styles.rowContents} data-selected={selected || undefined} data-hidden={!layer.visible || undefined}>
                    <div className={styles.rowLabel}>
                      {keys.length > 0 ? (
                        <button
                          type="button"
                          className={styles.expander}
                          data-expanded={isExpanded || undefined}
                          aria-label={isExpanded ? `Collapse ${layer.name}` : `Expand ${layer.name}`}
                          aria-expanded={isExpanded}
                          onClick={() => toggleExpanded(layer.id)}
                          data-testid="timeline-expand"
                        >
                          <Icons.ChevronRight />
                        </button>
                      ) : (
                        <span className={styles.expanderSpacer} />
                      )}
                      <span className={styles.layerDot} style={{ background: layer.type === 'image' ? 'var(--color-text-faint)' : layer.fill }} aria-hidden="true" />
                      <button
                        type="button"
                        className={styles.rowName}
                        onClick={(event) => select(layer.id, { additive: event.shiftKey || event.ctrlKey || event.metaKey })}
                        data-testid="timeline-row"
                      >
                        {layer.name}
                      </button>
                    </div>
                    <div className={styles.track} style={{ width: trackWidth }} onPointerDown={handleScrubStart} onPointerMove={handleScrubMove}>
                      <LayerBar layer={layer} durationFrames={duration} />
                      {[...byFrame].map(([frame, refs]) => renderDiamond(refs, frame, 'summary', layer))}
                    </div>
                  </div>
                  {isExpanded &&
                    properties.map((property) => (
                      <div key={property} className={styles.rowContents} data-sub>
                        <div className={`${styles.rowLabel} ${styles.propertyLabel}`}>{PROPERTY_LABELS[property]}</div>
                        <div className={`${styles.track} ${styles.propertyTrack}`} style={{ width: trackWidth }} onPointerDown={handleScrubStart} onPointerMove={handleScrubMove}>
                          {keys
                            .filter((key) => key.property === property)
                            .map((key) => renderDiamond([key], displayFrame(key), property, layer))}
                        </div>
                      </div>
                    ))}
                </div>
              )
            })}
            {scene.audio.map((clip) => (
              <AudioRow key={clip.id} clip={clip} fps={fps} durationFrames={duration} onScrubStart={handleScrubStart} onScrubMove={handleScrubMove} />
            ))}
            {layers.length === 0 && scene.audio.length === 0 && (
              <div className={styles.rowContents}>
                <div className={styles.rowLabelEmpty}>No layers</div>
                <div className={styles.track} style={{ width: trackWidth }} onPointerDown={handleScrubStart} onPointerMove={handleScrubMove} />
              </div>
            )}

            <div className={styles.playhead} style={{ left: `calc(var(--label-width) + ${currentFrame * PX_PER_FRAME + PX_PER_FRAME / 2}px)` }} data-testid="playhead">
              <span className={styles.playheadHandle} />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
