import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Maximize2, Minimize2, AudioLines, Layers3 } from 'lucide-react'
import { flushSync } from 'react-dom'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { foldLayers } from '../../engine/layer-rows'
import type { LayerRow } from '../../engine/layer-rows'
import { listKeyframes } from '../../engine/keyframe-operations'
import { DEFAULT_BEZIER, EASINGS } from '../../engine/types'
import type { Chapter, AnimatableProperty, EasingName, KeyframeRef, Layer } from '../../engine/types'
import { selectShownFrame, useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import type { BezierCurve } from '../../utils/bezier'
import { formatClock, formatSeconds } from '../../utils/format'
import { Icons } from '../icons'
import { splitSelection } from '../../services/clipboard'
import { LevelMeter } from './LevelMeter'
import { closeAllGaps, rippleDeleteSelection } from '../../services/clip-editing'
import { gapsBetweenClips } from '../../engine/ripple-operations'
import { useTimelineStore } from '../../stores/timeline-store'
import { BezierEditor } from '../ui/BezierEditor'
import { IconButton } from '../ui/IconButton'
import styles from './BottomTimeline.module.css'
import { LayerBar } from './LayerBar'
import { PlaybackSpeed } from './PlaybackSpeed'
import { Tool, ToolSheet } from './PhoneToolbar'
import sheet from './PhoneToolbar.module.css'
import { AudioRow } from './AudioRow'
import { GraphEditor } from './GraphEditor'
import { clampScale, labelStep, snapToMarkers } from './timeline-scale'
import type { TimelineView } from './timeline-scale'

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
  maskX: 'Mask X',
  maskY: 'Mask Y',
  maskWidth: 'Mask width',
  maskHeight: 'Mask height',
  maskRotation: 'Mask rotation',
  maskFeather: 'Mask softness',
  tiltX: 'Tilt up and down',
  tiltY: 'Turn left and right',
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

/** Keyframes closer than this can't be told apart by a fingertip. */
const TOUCH_WIDTH = 24
const NO_CHAPTERS: readonly Chapter[] = []

const refKey = (ref: KeyframeRef) => `${ref.layerId}:${ref.property}:${ref.keyframeId}`

interface KeyDrag {
  pointerId: number
  startX: number
  /** Frame of the grabbed diamond when the drag began. */
  startFrame: number
  refs: KeyframeRef[]
  delta: number
  moved: boolean
}

const VIEW_STEP = 400

/** Decides the colour of a clip. */
const kindOf = ({ type }: Layer) => (type === 'text' ? 'text' : type === 'image' || type === 'video' ? type : 'shape')

function labelWidth(scroller: HTMLElement): number {
  return scroller.querySelector<HTMLElement>('[data-corner]')?.offsetWidth ?? 0
}

/**
 * Timeline: frame ruler, scrubbable playhead, one row per layer with its
 * keyframes (expand a layer to see per-property tracks). Keyframes can be
 * selected (Shift/Ctrl to add), dragged in time, given an easing, or deleted.
 */
export function BottomTimeline({ expanded: maximized, onExpand }: { expanded: boolean; onExpand: () => void }) {
  const expandLabel = maximized ? 'Restore timeline' : 'Maximize timeline'
  const scene = useProjectStore(selectActiveScene)
  const fps = useProjectStore((state) => state.project.fps)
  const moveKeyframes = useProjectStore((state) => state.moveKeyframes)
  const removeKeyframes = useProjectStore((state) => state.removeKeyframes)
  const setKeyframesEasing = useProjectStore((state) => state.setKeyframesEasing)
  const currentFrame = useEditorStore((state) => state.currentFrame)
  const shownFrame = useEditorStore(selectShownFrame)
  const isPlaying = useEditorStore((state) => state.isPlaying)
  const setFrame = useEditorStore((state) => state.setFrame)
  const togglePlaying = useEditorStore((state) => state.togglePlaying)
  const selectedIds = useSelectionStore((state) => state.selectedIds)
  const selectedAudioId = useSelectionStore((state) => state.selectedAudioId)
  const selectedKeyframes = useSelectionStore((state) => state.selectedKeyframes)
  const select = useSelectionStore((state) => state.select)
  const setSelection = useSelectionStore((state) => state.setSelection)
  const selectKeyframes = useSelectionStore((state) => state.selectKeyframes)
  const clearKeyframeSelection = useSelectionStore((state) => state.clearKeyframeSelection)
  const contentRef = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [curveOpen, setCurveOpen] = useState(false)
  const [graph, setGraph] = useState(false)
  const [drag, setDrag] = useState<KeyDrag | null>(null)

  const setTimelineScale = useEditorStore((state) => state.setTimelineScale)
  const updateActiveScene = useProjectStore((state) => state.updateActiveScene)
  const toggleMarker = useProjectStore((state) => state.toggleMarker)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<TimelineView>({ left: 0, width: 2000 })

  const canvasWidth = useProjectStore((state) => state.project.width)
  const canvasHeight = useProjectStore((state) => state.project.height)
  const magnetic = useTimelineStore((state) => state.magnetic)
  const toggleMagnetic = useTimelineStore((state) => state.toggleMagnetic)
  const guide = useTimelineStore((state) => state.guide)
  const settling = useTimelineStore((state) => state.settling)
  const gaps = useMemo(() => (magnetic ? gapsBetweenClips(scene, { width: canvasWidth, height: canvasHeight }).length : 0), [magnetic, scene, canvasWidth, canvasHeight])

  const duration = scene.durationFrames
  const scale = clampScale(useEditorStore((state) => state.timelineScale), duration)
  const trackWidth = duration * scale
  const layers = useMemo(() => [...scene.layers].sort((a, b) => b.zIndex - a.zIndex), [scene.layers])
  const rows = useMemo(
    () => foldLayers(layers).flatMap((row): LayerRow[] => ('fold' in row && expanded.has(row.fold.id) ? [row, ...row.fold.layers.map((layer) => ({ layer }))] : [row])),
    [layers, expanded],
  )
  const step = labelStep(scale, fps)
  const labels = useMemo(() => {
    const result: number[] = []
    const end = Math.min(duration, (view.left + view.width) / scale)
    for (let frame = Math.floor(view.left / scale / step) * step; frame < end; frame += step) result.push(frame)
    return result
  }, [duration, step, scale, view])
  const chapters = scene.plan?.chapters.filter(({ frame }) => frame < duration) ?? NO_CHAPTERS
  const markers = useMemo(() => scene.markers.filter((frame) => frame < duration && frame * scale >= view.left && frame * scale <= view.left + view.width), [scene.markers, duration, scale, view])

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
    return Math.floor((clientX - rect.left) / scale)
  }, [scale])

  /** What is on screen, in coarse steps so that scrolling rarely has to redraw anything. */
  const measure = useCallback(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const left = Math.max(0, Math.floor(scroller.scrollLeft / VIEW_STEP) - 1) * VIEW_STEP
    const width = (Math.ceil(scroller.clientWidth / VIEW_STEP) + 3) * VIEW_STEP
    setView((current) => (current.left === left && current.width === width ? current : { left, width }))
  }, [])

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [measure])

  /** Zooms while keeping the frame at `x` (pixels from the left of the tracks) where it is. */
  const zoomTo = useCallback((next: number, x: number) => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const target = clampScale(next, duration)
    const frame = (scroller.scrollLeft + x) / scale
    flushSync(() => setTimelineScale(target))
    scroller.scrollLeft = frame * target - x
    measure()
  }, [duration, scale, setTimelineScale, measure])

  /** Zooms around the playhead when it is on screen, otherwise around the middle. */
  const zoomBy = (factor: number) => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const visible = scroller.clientWidth - labelWidth(scroller)
    const x = currentFrame * scale - scroller.scrollLeft
    zoomTo(scale * factor, x >= 0 && x <= visible ? x : visible / 2)
  }
  const zoomToFit = () => {
    const scroller = scrollerRef.current
    if (scroller) zoomTo((scroller.clientWidth - labelWidth(scroller) - 12) / duration, 0)
  }

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      // Otherwise the browser zooms the whole page.
      event.preventDefault()
      const x = event.clientX - scroller.getBoundingClientRect().left - labelWidth(scroller)
      zoomTo(scale * Math.exp(-event.deltaY / 400), Math.max(0, x))
    }
    scroller.addEventListener('wheel', handleWheel, { passive: false })
    return () => scroller.removeEventListener('wheel', handleWheel)
  }, [scale, zoomTo])

  // Not the project's id: a template takes over the one of an untouched empty project.
  const sceneId = scene.id
  // A video opens with all of it in view, unless its clips would become too small to grab.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    scroller.scrollLeft = 0
    const { durationFrames } = selectActiveScene(useProjectStore.getState())
    const fit = (scroller.clientWidth - labelWidth(scroller) - 12) / durationFrames
    setTimelineScale(Math.min(8, Math.max(1, fit)))
  }, [sceneId, setTimelineScale])

  // Follow selection from the canvas or inspector without moving the playhead.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller || selectedIds.length > 1) return
    const label = scroller.querySelector<HTMLElement>('[data-selected] > :first-child')
    if (!label) return
    const bounds = scroller.getBoundingClientRect()
    const row = label.getBoundingClientRect()
    const top = bounds.top + 30
    if (row.top < top) scroller.scrollTop += row.top - top
    else if (row.bottom > bounds.bottom) scroller.scrollTop += row.bottom - bounds.bottom
  }, [selectedIds, selectedAudioId])

  // Turn the page when playback runs out of view.
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!isPlaying || !scroller) return
    const x = currentFrame * scale - scroller.scrollLeft
    if (x < 0 || x > scroller.clientWidth - labelWidth(scroller)) scroller.scrollLeft = currentFrame * scale
  }, [currentFrame, isPlaying, scale])

  const scrubTo = (event: ReactPointerEvent<HTMLElement>) => {
    const frame = frameFromPointer(event.clientX)
    setFrame(event.altKey ? frame : frame + snapToMarkers(0, [frame], scale), duration)
  }

  const handleScrubStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    if (!event.shiftKey) clearKeyframeSelection()
    scrubTo(event)
  }
  const handleScrubMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) scrubTo(event)
  }

  // ---- Keyframe interaction ----

  /** Keyframes under one fingertip, to choose from by their time. */
  const [crowd, setCrowd] = useState<{ frame: number; refs: KeyframeRef[] }[] | null>(null)
  const closeCrowd = useCallback(() => setCrowd(null), [])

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
    const dragged = Math.round((event.clientX - drag.startX) / scale)
    const delta = dragged === 0 || event.altKey ? dragged : snapToMarkers(dragged, [drag.startFrame], scale)
    if (delta !== drag.delta || (!drag.moved && delta !== 0)) setDrag({ ...drag, delta, moved: drag.moved || delta !== 0 })
  }

  const handleKeyPointerUp = (event: ReactPointerEvent<HTMLButtonElement>, near: { frame: number; refs: KeyframeRef[] }[]) => {
    if (!drag || drag.pointerId !== event.pointerId) return
    setDrag(null)
    if (drag.moved && drag.delta !== 0) {
      moveKeyframes(drag.refs, drag.delta)
      setFrame(drag.startFrame + drag.delta, duration)
    } else if (event.pointerType === 'touch' && near.length > 1) setCrowd([...near].sort((a, b) => a.frame - b.frame))
  }

  const displayFrame = (key: TimelineKey) =>
    draggingKeySet.has(refKey(key)) ? Math.min(Math.max(0, key.frame + (drag?.delta ?? 0)), duration - 1) : key.frame

  const renderDiamond = (refs: TimelineKey[], frame: number, property: AnimatableProperty | 'summary', layer: Layer, row: { frame: number; refs: KeyframeRef[] }[]) => {
    const selected = refs.every((ref) => selectedKeySet.has(refKey(ref)))
    const label = property === 'summary' ? `${layer.name} keyframe at frame ${frame}` : `${PROPERTY_LABELS[property]} keyframe at frame ${frame}`
    return (
      <button
        key={`${property}-${refs.map((ref) => ref.keyframeId).join('-')}`}
        type="button"
        className={styles.keyframe}
        style={{ left: frame * scale + scale / 2 }}
        data-selected={selected || undefined}
        data-frame={frame}
        data-property={property}
        data-testid="keyframe"
        aria-label={label}
        aria-pressed={selected}
        title={`${label}${refs.length === 1 ? ` · ${EASING_LABELS[refs[0].easing]}` : ''}`}
        onPointerDown={(event) => handleKeyPointerDown(event, refs, frame)}
        onPointerMove={handleKeyPointerMove}
        onPointerUp={(event) => handleKeyPointerUp(event, row.filter((other) => Math.abs(other.frame - frame) * scale < TOUCH_WIDTH))}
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
    <section className={styles.timeline} data-expanded={maximized || undefined} aria-label="Timeline">
      <header className={styles.header} data-keys={selectedKeyframes.length > 0 || undefined}>
        <div className={styles.transport}>
          <IconButton
            label="Split at playhead (S)"
            phoneName="Split"
            icon={<Icons.Scissors />}
            disabled={selectedIds.length === 0 && !selectedAudioId}
            onClick={splitSelection}
            data-testid="split"
          />
          <IconButton
            label="Delete and close the gap (Shift + Delete)"
            icon={<Icons.RippleDelete />}
            className={styles.inMore}
            disabled={selectedIds.length === 0 && !selectedAudioId}
            onClick={rippleDeleteSelection}
            data-testid="ripple-delete"
          />
          <IconButton
            label={magnetic ? 'Magnetic timeline on: photos and videos stay joined' : 'Magnetic timeline: keep photos and videos joined'}
            icon={<Icons.Joined />}
            className={styles.inMore}
            active={magnetic}
            onClick={toggleMagnetic}
            data-testid="magnetic"
          />
          {gaps > 0 && (
            <button type="button" className={`${styles.motion} ${styles.inMore}`} onClick={closeAllGaps} data-testid="close-gaps">
              Close {gaps} gap{gaps === 1 ? '' : 's'}
            </button>
          )}
          <IconButton
            label={scene.markers.includes(currentFrame) ? 'Remove marker (M)' : 'Add marker (M)'}
            icon={<Icons.Marker />}
            className={styles.inMore}
            active={scene.markers.includes(currentFrame)}
            onClick={() => toggleMarker(currentFrame)}
            data-testid="toggle-marker"
          />
          {scene.markers.length > 0 && (
            <button type="button" className={`${styles.clearMarkers} ${styles.inMore}`} onClick={() => updateActiveScene({ markers: [] })} data-testid="clear-markers">
              Clear {scene.markers.length} marker{scene.markers.length === 1 ? '' : 's'}
            </button>
          )}
          <IconButton
            label={graph ? 'Back to the tracks' : 'Graph editor: shape movement as curves'}
            phoneName="Graph"
            icon={<Icons.Graph />}
            className={styles.inMore}
            active={graph}
            onClick={() => setGraph(!graph)}
            data-testid="graph-editor"
          />
          {selectedIds.length > 0 && (
            <button type="button" className={`${styles.motion} ${styles.inMore}`} aria-label="Transitions" title="How the selection arrives and leaves" onClick={() => useEditorStore.getState().openLibrary('transitions')} data-testid="timeline-transitions">
              <Icons.Transition /> <span>Transitions</span>
            </button>
          )}
          <div className={styles.readout} data-testid="current-frame">
            <span>Frame</span> <b>{currentFrame}</b> <span>/ {duration - 1}</span>
          </div>
        </div>
        <div className={styles.playback}>
          <IconButton className={styles.inMore} label="Go to start" icon={<Icons.SkipBack />} onClick={() => setFrame(0, duration)} />
          <span className={styles.time} data-testid="current-time">{formatSeconds(currentFrame / fps)}</span>
          <button type="button" className={styles.play} aria-label={isPlaying ? 'Pause (Space)' : 'Play (Space)'} title={isPlaying ? 'Pause (Space)' : 'Play (Space)'} aria-pressed={isPlaying} onClick={togglePlaying} data-testid="timeline-play">
            {isPlaying ? <Icons.Pause /> : <Icons.Play />}
          </button>
          <span className={`${styles.time} ${styles.total}`}>{formatSeconds(duration / fps)}</span>
          <LevelMeter />
        </div>
        <div className={styles.side}>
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
        ) : null}
        <PlaybackSpeed seconds={duration / fps} />
        <div className={`${styles.zoom} ${styles.inMore}`} role="group" aria-label="Timeline zoom">
          <IconButton label="Zoom timeline out (Ctrl + scroll)" icon={<Icons.Minus />} onClick={() => zoomBy(1 / 1.6)} data-testid="timeline-zoom-out" />
          <IconButton label="Show the whole timeline" icon={<Icons.Fit />} onClick={zoomToFit} data-testid="timeline-fit" />
          <IconButton label="Zoom timeline in (Ctrl + scroll)" icon={<Icons.Plus />} onClick={() => zoomBy(1.6)} data-testid="timeline-zoom-in" />
        </div>
        </div>
      </header>

      <div className={styles.body}>
        <div ref={scrollerRef} className={styles.scroller} onScroll={measure}>
          <div className={styles.grid} data-graph={graph || undefined} data-settling={settling || undefined} style={{ width: `calc(var(--label-width) + ${trackWidth}px)`, '--tick': `${step * scale}px`, '--tick-small': `${step === 1 ? scale : (step * scale) / (step % 10 === 0 ? 10 : step < 10 ? step : 5)}px` } as CSSProperties}>
            {/* Ruler row */}
            <div className={styles.cornerCell} data-corner="">
              <span>Tracks</span>
              {scene.audio.length > 0 && (
                <>
                  <button type="button" title="Jump to layers" aria-label="Jump to layers" onClick={() => scrollerRef.current?.scrollTo({ top: 0 })}><Layers3 size={14} /></button>
                  <button type="button" title="Jump to audio" aria-label="Jump to audio" onClick={() => {
                    const panel = scrollerRef.current
                    const audio = panel?.querySelector<HTMLElement>('[data-kind=audio] > :first-child')
                    if (panel && audio) panel.scrollTop += audio.getBoundingClientRect().top - panel.getBoundingClientRect().top - (chapters.length > 0 ? 52 : 30)
                  }}><AudioLines size={15} /></button>
                </>
              )}
              <button type="button" aria-pressed={maximized} title={expandLabel} aria-label={expandLabel} onClick={onExpand} data-testid="focus-timeline">
                {maximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                <span>{maximized ? 'Back' : 'Tracks'}</span>
              </button>
            </div>
            <div
              className={styles.ruler}
              data-chapters={chapters.length > 0 || undefined}
              style={{ width: trackWidth }}
              onPointerDown={handleScrubStart}
              onPointerMove={handleScrubMove}
              data-testid="timeline-ruler"
              data-scale={scale}
              role="slider"
              aria-label="Playhead"
              aria-valuemin={0}
              aria-valuemax={duration - 1}
              aria-valuenow={currentFrame}
              tabIndex={0}
              onKeyDown={(event) => {
                // Here the arrows move the playhead, and not the selected layer as well.
                if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') event.stopPropagation()
                if (event.key === 'ArrowRight') setFrame(currentFrame + (event.shiftKey ? 10 : 1), duration)
                if (event.key === 'ArrowLeft') setFrame(currentFrame - (event.shiftKey ? 10 : 1), duration)
              }}
            >
              <div ref={contentRef} className={styles.rulerTicks} />
              {labels.map((frame) => (
                <span key={frame} className={styles.rulerLabel} style={{ left: frame * scale }}>
                  {frame % fps === 0 ? formatClock(frame / fps) : `${frame % fps}f`}
                </span>
              ))}
              {chapters.map(({ id, name, frame }, index) => (
                <button
                  key={id}
                  type="button"
                  tabIndex={-1}
                  className={styles.chapter}
                  style={{ left: frame * scale, width: Math.max(0, ((chapters[index + 1]?.frame ?? duration) - frame) * scale - 2) }}
                  title={name}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => setFrame(frame, duration)}
                  data-testid="timeline-chapter"
                >
                  {name}
                </button>
              ))}
              {markers.map((frame) => (
                <span key={`marker-${frame}`} className={styles.marker} style={{ left: frame * scale }} data-testid="timeline-marker" data-frame={frame} />
              ))}
            </div>

            {graph && <GraphEditor key={selectedIds.length === 1 ? selectedIds[0] : ''} layer={selectedIds.length === 1 ? scene.layers.find((layer) => layer.id === selectedIds[0]) : undefined} fps={fps} durationFrames={duration} scale={scale} view={view} labels={PROPERTY_LABELS} onScrubStart={handleScrubStart} onScrubMove={handleScrubMove} />}
            {!graph && rows.map((row) => {
              if ('fold' in row) {
                const { fold } = row
                const isOpen = expanded.has(fold.id)
                const start = Math.min(...fold.layers.map(({ inFrame }) => inFrame))
                const end = Math.max(...fold.layers.map(({ outFrame }) => Math.min(outFrame ?? duration, duration)))
                return (
                  <div key={fold.id} className={styles.rowGroup}>
                    <div className={styles.rowContents} data-kind="effect" data-selected={fold.layers.every(({ id }) => selectedIds.includes(id)) || undefined} data-hidden={fold.layers.every(({ visible }) => !visible) || undefined}>
                      <div className={styles.rowLabel}>
                        <button type="button" className={styles.expander} data-expanded={isOpen || undefined} aria-label={isOpen ? `Collapse ${fold.name}` : `Expand ${fold.name}`} aria-expanded={isOpen} onClick={() => toggleExpanded(fold.id)}>
                          <Icons.ChevronRight />
                        </button>
                        <span className={styles.kindMark} aria-hidden="true" />
                        <button type="button" className={styles.rowName} onClick={() => setSelection(fold.layers.map(({ id }) => id))} data-testid="timeline-fold">
                          {fold.name} ({fold.layers.length})
                        </button>
                      </div>
                      <div className={styles.track} style={{ width: trackWidth }} onPointerDown={handleScrubStart} onPointerMove={handleScrubMove}>
                        <div className={styles.trackBar} style={{ left: start * scale, width: Math.max(0, end - start) * scale, cursor: 'inherit' }}>
                          <span className={styles.clipName}>{fold.name}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              }
              const { layer } = row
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
                  <div className={styles.rowContents} data-selected={selected || undefined} data-hidden={!layer.visible || undefined} data-kind={kindOf(layer)}>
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
                      <span className={styles.kindMark} aria-hidden="true" />
                      <button
                        type="button"
                        className={styles.rowName}
                        onClick={(event) => select(layer.id, { additive: event.shiftKey || event.ctrlKey || event.metaKey })}
                        title={layer.name}
                        data-testid="timeline-row"
                      >
                        {layer.name}
                      </button>
                    </div>
                    <div className={styles.track} style={{ width: trackWidth }} onPointerDown={handleScrubStart} onPointerMove={handleScrubMove}>
                      <LayerBar layer={layer} durationFrames={duration} view={view} />
                      {[...byFrame].map(([frame, refs]) => renderDiamond(refs, frame, 'summary', layer, [...byFrame].map(([at, keys]) => ({ frame: at, refs: keys }))))}
                    </div>
                  </div>
                  {isExpanded &&
                    properties.map((property) => (
                      <div key={property} className={styles.rowContents} data-sub>
                        <div className={`${styles.rowLabel} ${styles.propertyLabel}`}>{PROPERTY_LABELS[property]}</div>
                        <div className={`${styles.track} ${styles.propertyTrack}`} style={{ width: trackWidth }} onPointerDown={handleScrubStart} onPointerMove={handleScrubMove}>
                          {keys
                            .filter((key) => key.property === property)
                            .map((key, _, row) => renderDiamond([key], displayFrame(key), property, layer, row.map((other) => ({ frame: other.frame, refs: [other] }))))}
                        </div>
                      </div>
                    ))}
                </div>
              )
            })}
            {!graph && scene.audio.map((clip) => (
              <AudioRow key={clip.id} clip={clip} fps={fps} durationFrames={duration} onScrubStart={handleScrubStart} onScrubMove={handleScrubMove} />
            ))}
            {!graph && layers.length > 0 && scene.audio.length === 0 && (
              <div className={styles.rowContents}>
                <div className={styles.rowLabelEmpty}>Music</div>
                <div className={styles.track} style={{ width: trackWidth }} onPointerDown={handleScrubStart} onPointerMove={handleScrubMove}>
                  <button type="button" className={styles.addMusic} onPointerDown={(event) => event.stopPropagation()} onClick={() => useEditorStore.getState().openLibrary('music')} data-testid="timeline-add-music">
                    <Icons.Music /> Add music
                  </button>
                </div>
              </div>
            )}
            {!graph && layers.length === 0 && scene.audio.length === 0 && (
              <div className={styles.rowContents}>
                <div className={styles.rowLabelEmpty}>No layers</div>
                <div className={styles.track} style={{ width: trackWidth }} onPointerDown={handleScrubStart} onPointerMove={handleScrubMove} />
              </div>
            )}

            {markers.map((frame) => (
              <div key={frame} className={styles.markerLine} style={{ left: `calc(var(--label-width) + ${frame * scale}px)` }} aria-hidden="true" />
            ))}

            {guide && <div className={styles.dragGuide} data-kind={guide.kind} style={{ left: `calc(var(--label-width) + ${guide.frame * scale}px)` }} data-testid="timeline-guide" data-frame={guide.frame} aria-hidden="true" />}

            <div className={styles.playhead} style={{ left: `calc(var(--label-width) + ${shownFrame * scale + scale / 2}px)` }} data-testid="playhead">
              <span className={styles.playheadHandle} />
            </div>
          </div>
        </div>
      </div>
      {crowd && (
        <ToolSheet title="Which keyframe?" onClose={closeCrowd}>
          <div className={sheet.grid}>
            {crowd.map(({ frame, refs }) => (
              <Tool
                key={frame}
                name={`${(frame / fps).toFixed(2)} s`}
                label={`Keyframe at ${(frame / fps).toFixed(2)} seconds`}
                icon={<Icons.Diamond />}
                active={refs.every((ref) => selectedKeySet.has(refKey(ref)))}
                onClick={() => {
                  selectKeyframes(refs)
                  setFrame(frame, duration)
                  closeCrowd()
                }}
                testId="crowded-keyframe"
              />
            ))}
          </div>
        </ToolSheet>
      )}
    </section>
  )
}
