import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { keyframeValueOf, resolveLayerAtFrame, sampleTrack, upsertKeyframe } from '../../engine/animation'
import { ANIMATABLE_PROPERTIES } from '../../engine/types'
import type { AnimatableProperty, Keyframe, Layer } from '../../engine/types'
import { curveOf, dragGraphHandle, dragGraphKeys, formatGraphValue, GRAPH_COLORS, graphRange, graphTicks } from '../../engine/value-graph'
import type { GraphProperty } from '../../engine/value-graph'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { createId } from '../../utils/id'
import { useDoublePress } from '../../utils/double-press'
import { clamp } from '../../utils/math'
import { Icons } from '../icons'
import styles from './GraphEditor.module.css'
import timeline from './BottomTimeline.module.css'
import type { TimelineView } from './timeline-scale'

interface Props {
  layer: Layer | undefined
  fps: number
  durationFrames: number
  scale: number
  view: TimelineView
  labels: Record<AnimatableProperty, string>
  onScrubStart: (event: ReactPointerEvent<HTMLDivElement>) => void
  onScrubMove: (event: ReactPointerEvent<HTMLDivElement>) => void
}

interface Range {
  low: number
  high: number
}
/** One end of the curve between two keys. */
interface Handle {
  id: string
  side: 'start' | 'end'
  from: Keyframe
  to: Keyframe
  x: number
  value: number
}
const PADDING = 16

/** How far the value would go from one key to the other at the speed it has at this end. */
function riseOf(from: Keyframe, to: Keyframe, side: 'start' | 'end'): number {
  const bend = side === 'start' ? from.bendOut : to.bendIn
  return bend === undefined ? to.value - from.value : bend * (side === 'start' ? 3 : -3)
}

/** Every animated value of one object as a curve over time. Keys and the handles between them are dragged directly. */
export function GraphEditor({ layer, durationFrames, scale, view, labels, onScrubStart, onScrubMove }: Props) {
  const currentFrame = useEditorStore((state) => state.currentFrame)
  const setFrame = useEditorStore((state) => state.setFrame)
  const changeLayer = useProjectStore((state) => state.changeLayer)
  const selected = useSelectionStore((state) => state.selectedKeyframes)
  const selectKeyframes = useSelectionStore((state) => state.selectKeyframes)
  const [hidden, setHidden] = useState<ReadonlySet<GraphProperty>>(new Set())
  const [focused, setFocused] = useState<GraphProperty | null>(null)
  const [height, setHeight] = useState(160)
  /** While dragging, heights stay put; otherwise the curve would run away from the pointer. */
  const [frozen, setFrozen] = useState<Map<GraphProperty, Range> | null>(null)
  const isSecondPress = useDoublePress()
  const area = useRef<HTMLDivElement>(null)
  const drag = useRef<{ key: string; layer: Layer; x: number; y: number; moved: boolean } | null>(null)

  useLayoutEffect(() => {
    const element = area.current
    if (!element) return
    const observer = new ResizeObserver(() => setHeight(Math.max(80, element.clientHeight)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const properties = useMemo(() => (layer ? ANIMATABLE_PROPERTIES.filter((property): property is GraphProperty => property !== 'fill' && (layer.animation.tracks[property]?.length ?? 0) > 0) : []), [layer])
  const shown = properties.filter((property) => !hidden.has(property))
  const front = focused && shown.includes(focused) ? focused : (shown[0] ?? null)

  const ranges = useMemo(() => {
    const result = new Map<GraphProperty, Range>()
    if (!layer) return result
    for (const property of properties) {
      const track = layer.animation.tracks[property] ?? []
      const values = track.map((key) => key.value)
      const [from, to] = [track[0].frame, track[track.length - 1].frame]
      // Curves may swing past their keys.
      for (let index = 1; index < 120; index += 1) values.push(sampleTrack(track, from + ((to - from) * index) / 120) ?? 0)
      result.set(property, graphRange(values))
    }
    return result
  }, [layer, properties])
  const rangeOf = (property: GraphProperty) => (frozen ?? ranges).get(property) ?? { low: 0, high: 1 }
  const room = height - PADDING * 2
  const toY = (property: GraphProperty, value: number) => {
    const { low, high } = rangeOf(property)
    return PADDING + (1 - (value - low) / (high - low)) * room
  }
  const toX = (frame: number) => frame * scale + scale / 2
  const perPixel = (property: GraphProperty) => {
    const { low, high } = rangeOf(property)
    return (high - low) / room
  }

  const lineOf = (property: GraphProperty): string => {
    const track = layer?.animation.tracks[property] ?? []
    const from = Math.max(0, Math.floor(view.left / scale))
    const to = Math.min(durationFrames - 1, Math.ceil((view.left + view.width) / scale))
    const step = Math.max(2 / scale, (to - from) / 1500)
    const frames = [...Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, index) => from + index * step), to]
    // Exactly through the keys, and straight up where a value is held.
    for (const key of track) if (key.frame >= from && key.frame <= to) frames.push(key.frame - 0.001, key.frame)
    return frames.sort((a, b) => a - b).map((frame, index) => `${index ? 'L' : 'M'}${toX(frame).toFixed(1)} ${toY(property, sampleTrack(track, frame) ?? 0).toFixed(1)}`).join('')
  }

  const start = (event: ReactPointerEvent<Element>, property: GraphProperty) => {
    if (event.button !== 0 || !layer) return false
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { key: `graph-${createId()}`, layer, x: event.clientX, y: event.clientY, moved: false }
    setFrozen(ranges)
    setFocused(property)
    return true
  }
  const end = () => {
    drag.current = null
    setFrozen(null)
  }
  function travelled(event: ReactPointerEvent<Element>) {
    const now = drag.current
    if (!now) return null
    const [dx, dy] = [event.clientX - now.x, event.clientY - now.y]
    if (!now.moved && Math.hypot(dx, dy) < 3) return null
    now.moved = true
    return { now, dx, dy }
  }

  const pressKey = (event: ReactPointerEvent<Element>, property: GraphProperty, key: Keyframe) => {
    const additive = event.shiftKey || event.ctrlKey || event.metaKey
    if (!start(event, property) || !layer) return
    if (additive || !selected.some((ref) => ref.keyframeId === key.id)) selectKeyframes([{ layerId: layer.id, property, keyframeId: key.id }], { additive })
    setFrame(key.frame, durationFrames)
  }

  const dragKey = (event: ReactPointerEvent<Element>, key: Keyframe) => {
    const move = travelled(event)
    if (!move || !layer) return
    let { dx, dy } = move
    if (event.shiftKey) [dx, dy] = Math.abs(dx) > Math.abs(dy) ? [dx, 0] : [0, dy]
    const refs = useSelectionStore.getState().selectedKeyframes.filter((ref) => ref.layerId === layer.id)
    const original = move.now.layer
    const values = new Map<string, number>()
    for (const ref of refs) {
      const of = ref.property as GraphProperty
      const before = original.animation.tracks[of]?.find((candidate) => candidate.id === ref.keyframeId)
      if (before && of !== ('fill' as string) && !hidden.has(of)) values.set(before.id, before.value - dy * perPixel(of))
    }
    const frames = Math.round(dx / scale)
    changeLayer(layer.id, () => dragGraphKeys(original, refs, frames, values, durationFrames - 1), { coalesceKey: move.now.key })
    const tracks = useProjectStore.getState().project.scenes.flatMap((scene) => scene.layers).find((other) => other.id === layer.id)?.animation.tracks ?? {}
    const moved = Object.values(tracks).flatMap((track) => track ?? []).find((candidate) => candidate.id === key.id)
    if (moved) setFrame(moved.frame, durationFrames)
  }

  const dragHandle = (event: ReactPointerEvent<Element>, property: GraphProperty, handle: Handle) => {
    const move = travelled(event)
    if (!move || !layer || !area.current) return
    const box = area.current.getBoundingClientRect()
    const starts = handle.side === 'start'
    const near = toY(property, starts ? handle.from.value : handle.to.value)
    const rise = riseOf(handle.from, handle.to, handle.side) / perPixel(property)
    // Where the value stands still there is no height to share out.
    const part = Math.abs(rise) < 0.5 ? 0 : (near - (event.clientY - box.top)) / rise
    const share = starts ? part : 1 + part
    const along = (event.clientX - box.left - toX(handle.from.frame)) / ((handle.to.frame - handle.from.frame) * scale)
    changeLayer(layer.id, () => dragGraphHandle(move.now.layer, property, handle.id, handle.side, { x: along, y: share }), { coalesceKey: move.now.key })
  }

  const add = (event: ReactPointerEvent<SVGPathElement>, property: GraphProperty) => {
    event.stopPropagation()
    setFocused(property)
    if (!isSecondPress(event) || !layer || !area.current) return
    const frame = clamp(Math.round((event.clientX - area.current.getBoundingClientRect().left) / scale - 0.5), 0, durationFrames - 1)
    const value = sampleTrack(layer.animation.tracks[property], frame)
    if (value === undefined || layer.animation.tracks[property]?.some((key) => key.frame === frame)) return
    changeLayer(layer.id, (current) => upsertKeyframe(current, property, frame, value))
    setFrame(frame, durationFrames)
  }

  /** The handles of the curves on both sides of a key. */
  const handlesOf = (track: readonly Keyframe[], index: number) => {
    const segment = (left: number, side: 'start' | 'end'): Handle | null => {
      const [from, to] = [track[left], track[left + 1]]
      if (!from || !to || from.easing === 'hold') return null
      const [x1, y1, x2, y2] = curveOf(from)
      const [x, y] = side === 'start' ? [x1, y1] : [x2, y2]
      return { id: from.id, side, from, to, x: from.frame + (to.frame - from.frame) * x, value: side === 'start' ? from.value + riseOf(from, to, side) * y : to.value - riseOf(from, to, side) * (1 - y) }
    }
    return [segment(index - 1, 'end'), segment(index, 'start')].filter((handle) => handle !== null)
  }

  const chosen = layer && selected.length === 1 && selected[0].layerId === layer.id && shown.includes(selected[0].property as GraphProperty) ? selected[0] : null
  const chosenProperty = chosen?.property as GraphProperty | undefined
  const chosenTrack = chosenProperty ? (layer?.animation.tracks[chosenProperty] ?? []) : []
  const chosenIndex = chosen ? chosenTrack.findIndex((key) => key.id === chosen.keyframeId) : -1
  const handles = chosenProperty && chosenIndex >= 0 ? handlesOf(chosenTrack, chosenIndex) : []
  const resolved = layer && resolveLayerAtFrame(layer, currentFrame)
  const width = durationFrames * scale
  const drawn = [...shown].sort((a, b) => Number(a === front) - Number(b === front))

  return (
    <>
      <div className={`${timeline.rowLabel} ${styles.list}`} data-testid="graph-properties">
        {properties.map((property) => (
          <div key={property} className={styles.property} data-front={front === property || undefined} data-off={hidden.has(property) || undefined}>
            <button
              type="button"
              className={styles.eye}
              aria-label={hidden.has(property) ? `Show ${labels[property]}` : `Hide ${labels[property]}`}
              aria-pressed={!hidden.has(property)}
              onClick={() => setHidden((current) => new Set(current.has(property) ? [...current].filter((other) => other !== property) : [...current, property]))}
              style={{ color: GRAPH_COLORS[property] }}
            >
              <i />
            </button>
            <button type="button" className={styles.name} onClick={() => setFocused(property)} data-testid={`graph-property-${property}`}>
              <span>{labels[property]}</span>
              <output>{resolved && formatGraphValue(property, keyframeValueOf(resolved, property))}</output>
            </button>
          </div>
        ))}
      </div>
      <div ref={area} className={styles.area} style={{ width }} onPointerDown={onScrubStart} onPointerMove={onScrubMove} data-testid="graph-area">
        {shown.length === 0 && (
          <p className={styles.empty} style={{ left: view.left }}>
            <Icons.Graph />
            <span>{!layer ? 'Choose one object to see its movement as curves.' : properties.length === 0 ? 'Nothing is animated yet. Click ◇ next to a property, or choose a motion path.' : 'All curves are hidden.'}</span>
          </p>
        )}
        <svg className={styles.graph} width={width} height={height}>
          {front &&
            graphTicks(rangeOf(front).low, rangeOf(front).high, Math.max(2, Math.floor(height / 44))).map((value) => (
              <line key={value} className={styles.grid} x1={0} x2={width} y1={toY(front, value)} y2={toY(front, value)} data-zero={value === 0 || undefined} />
            ))}
          {drawn.map((property) => (
            <Curve
              key={property}
              property={property}
              name={labels[property]}
              line={lineOf(property)}
              track={layer?.animation.tracks[property] ?? []}
              front={property === front}
              handles={property === chosenProperty ? handles : []}
              selectedIds={selected.map((ref) => ref.keyframeId)}
              middle={(rangeOf(property).low + rangeOf(property).high) / 2}
              toX={toX}
              toY={toY}
              onAdd={add}
              onKeyDown={pressKey}
              onKeyMove={dragKey}
              onHandleDown={start}
              onHandleMove={dragHandle}
              onEnd={end}
            />
          ))}
        </svg>
        {front && (
          <div className={styles.scale} aria-hidden="true">
            {graphTicks(rangeOf(front).low, rangeOf(front).high, Math.max(2, Math.floor(height / 44))).map((value) => (
              <span key={value} style={{ top: toY(front, value) }}>{formatGraphValue(front, value)}</span>
            ))}
          </div>
        )}
      </div>
    </>
  )
}

interface CurveProps {
  property: GraphProperty
  name: string
  line: string
  track: readonly Keyframe[]
  front: boolean
  handles: readonly Handle[]
  selectedIds: readonly string[]
  /** Value halfway up; labels go to the side with more room. */
  middle: number
  toX: (frame: number) => number
  toY: (property: GraphProperty, value: number) => number
  onAdd: (event: ReactPointerEvent<SVGPathElement>, property: GraphProperty) => void
  onKeyDown: (event: ReactPointerEvent<Element>, property: GraphProperty, key: Keyframe) => void
  onKeyMove: (event: ReactPointerEvent<Element>, key: Keyframe) => void
  onHandleDown: (event: ReactPointerEvent<Element>, property: GraphProperty) => void
  onHandleMove: (event: ReactPointerEvent<Element>, property: GraphProperty, handle: Handle) => void
  onEnd: () => void
}

function Curve({ property, name, line, track, front, handles, selectedIds, middle, toX, toY, onAdd, onKeyDown, onKeyMove, onHandleDown, onHandleMove, onEnd }: CurveProps) {
  return (
    <g style={{ color: GRAPH_COLORS[property] }} data-front={front || undefined} className={styles.curve}>
      <path className={styles.line} d={line} data-testid={`graph-line-${property}`} />
      <path className={styles.hit} d={line} onPointerDown={(event) => onAdd(event, property)}>
        <title>Double-click to add a keyframe</title>
      </path>
      {handles.map((handle) => {
        const key = handle.side === 'start' ? handle.from : handle.to
        const [x, y] = [toX(handle.x), toY(property, handle.value)]
        return (
          <g key={handle.side}>
            <line className={styles.arm} x1={toX(key.frame)} y1={toY(property, key.value)} x2={x} y2={y} />
            <circle className={styles.handle} cx={x} cy={y} r={5} data-testid={`graph-handle-${handle.side}`} onPointerDown={(event) => onHandleDown(event, property)} onPointerMove={(event) => onHandleMove(event, property, handle)} onPointerUp={onEnd} onPointerCancel={onEnd} />
          </g>
        )
      })}
      {track.map((key) => {
        const chosen = selectedIds.includes(key.id)
        return (
          <g key={key.id} className={styles.key} data-selected={chosen || undefined} transform={`translate(${toX(key.frame)} ${toY(property, key.value)})`}>
            <circle
              className={styles.reach}
              r={12}
              data-testid="graph-key"
              data-property={property}
              data-frame={key.frame}
              role="button"
              aria-label={`${name} ${formatGraphValue(property, key.value)} at frame ${key.frame}`}
              onPointerDown={(event) => onKeyDown(event, property, key)}
              onPointerMove={(event) => onKeyMove(event, key)}
              onPointerUp={onEnd}
              onPointerCancel={onEnd}
            />
            <rect x={-4.5} y={-4.5} width={9} height={9} rx={1.5} transform="rotate(45)" />
            {chosen && selectedIds.length === 1 && <text x={12} y={key.value > middle ? 18 : -10}>{formatGraphValue(property, key.value)}</text>}
          </g>
        )
      })}
    </g>
  )
}
