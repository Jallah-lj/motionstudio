import { useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { Icons } from '../../components/icons'
import { CURVE_CHANNELS, CURVE_GAP, curveValue, MOST_CURVE_POINTS, STRAIGHT } from '../../engine/colour-grade'
import type { ColourGrade, CurveChannel, CurvePoint } from '../../engine/colour-grade'
import { clamp } from '../../utils/math'
import { useDoublePress } from '../../utils/double-press'
import styles from './ColourGrade.module.css'
import panel from './PropertiesPanel.module.css'

const SIDE = 256
const CHANNEL_LABELS: Record<CurveChannel, string> = { all: 'All', red: 'Red', green: 'Green', blue: 'Blue' }
const READY: { id: string; label: string; points: CurvePoint[] }[] = [
  { id: 'contrast', label: 'Contrast', points: [[0, 0], [0.25, 0.18], [0.75, 0.82], [1, 1]] },
  { id: 'punch', label: 'Punch', points: [[0, 0], [0.28, 0.13], [0.72, 0.87], [1, 1]] },
  { id: 'matte', label: 'Matte', points: [[0, 0.12], [0.25, 0.25], [0.75, 0.78], [1, 0.94]] },
  { id: 'lift', label: 'Lighter', points: [[0, 0], [0.4, 0.55], [1, 1]] },
  { id: 'deepen', label: 'Darker', points: [[0, 0], [0.55, 0.4], [1, 1]] },
]

/** How often each level occurs in the picture, as an outline. */
function histogram(sample: HTMLCanvasElement | null, channel: CurveChannel): string {
  const pixels = sample?.getContext('2d')?.getImageData(0, 0, sample.width, sample.height).data
  if (!pixels) return ''
  const bins = new Array<number>(64).fill(0)
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue
    const level = channel === 'red' ? pixels[i] : channel === 'green' ? pixels[i + 1] : channel === 'blue' ? pixels[i + 2] : 0.213 * pixels[i] + 0.715 * pixels[i + 1] + 0.072 * pixels[i + 2]
    bins[Math.min(63, Math.floor(level / 4))] += 1
  }
  // One flat background would push everything else down to nothing.
  const most = [...bins].sort((a, b) => b - a)[2] || 1
  const heights = bins.map((count) => SIDE - Math.min(1, Math.sqrt(count / most)) * SIDE * 0.72)
  return `M0 ${SIDE}${heights.map((y, index) => `L${(index / 63) * SIDE} ${y.toFixed(1)}`).join('')}L${SIDE} ${SIDE}Z`
}

const pathOf = (points: readonly CurvePoint[]) => Array.from({ length: 65 }, (_, i) => `${i ? 'L' : 'M'}${(i / 64) * SIDE} ${((1 - curveValue(points, i / 64)) * SIDE).toFixed(2)}`).join('')

interface CurveEditorProps {
  curves: ColourGrade['curves']
  sample: HTMLCanvasElement | null
  onChange: (curves: ColourGrade['curves'], dragging: boolean) => void
}

/** Light and colour as a line from dark to bright. Pressing anywhere adds a point, which can be dragged at once. */
export function CurveEditor({ curves, sample, onChange }: CurveEditorProps) {
  const frame = useRef<HTMLDivElement>(null)
  /** Has its own copy of the points: the finger can move again before the new ones are drawn. */
  const dragged = useRef<{ index: number; points: readonly CurvePoint[] } | null>(null)
  const isDouble = useDoublePress()
  const [channel, setChannel] = useState<CurveChannel>('all')
  const [selected, setSelected] = useState<number | null>(null)
  const points = curves?.[channel] ?? STRAIGHT
  const levels = useMemo(() => histogram(sample, channel), [sample, channel])
  const last = points.length - 1

  const send = (next: readonly CurvePoint[], dragging: boolean) => onChange({ ...curves, [channel]: next as CurvePoint[] }, dragging)
  const move = (from: readonly CurvePoint[], index: number, x: number, y: number) => {
    const low = index === 0 ? 0 : from[index - 1][0] + CURVE_GAP
    const high = index === from.length - 1 ? 1 : from[index + 1][0] - CURVE_GAP
    const place: CurvePoint = [clamp(x, low, high), clamp(y, 0, 1)]
    const next = from.map((point, other) => (other === index ? place : point))
    send(next, true)
    return next
  }
  const remove = (index: number) => {
    if (index === 0 || index === last) return
    send(points.filter((_, other) => other !== index), false)
    setSelected(null)
  }
  const add = (x: number, y: number) => {
    const index = points.findIndex((point) => point[0] > x)
    if (points.length >= MOST_CURVE_POINTS || index < 1 || x - points[index - 1][0] < CURVE_GAP || points[index][0] - x < CURVE_GAP) return null
    const next: CurvePoint[] = [...points.slice(0, index), [x, y], ...points.slice(index)]
    // One step back takes away the point together with where it was dragged.
    send(next, true)
    return { index, points: next }
  }
  const placeOf = (event: ReactPointerEvent) => {
    const box = frame.current!.getBoundingClientRect()
    return { x: (event.clientX - box.left) / box.width, y: 1 - (event.clientY - box.top) / box.height, box }
  }
  const press = (event: ReactPointerEvent) => {
    if (event.button !== 0) return
    const { x, y, box } = placeOf(event)
    const reach = event.pointerType === 'touch' ? 26 : 14
    const away = points.map(([px, py]) => Math.hypot((px - x) * box.width, (py - y) * box.height))
    const nearest = away.indexOf(Math.min(...away))
    const hit = away[nearest] <= reach
    if (isDouble(event) && hit) return remove(nearest)
    const start = hit ? { index: nearest, points } : add(clamp(x, 0, 1), clamp(y, 0, 1))
    if (!start) return
    setSelected(start.index)
    dragged.current = start
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const handleKey = (event: KeyboardEvent, index: number) => {
    const step = event.shiftKey ? 0.05 : 0.01
    const [x, y] = points[index]
    if (event.key === 'ArrowLeft') move(points, index, x - step, y)
    else if (event.key === 'ArrowRight') move(points, index, x + step, y)
    else if (event.key === 'ArrowUp') move(points, index, x, y + step)
    else if (event.key === 'ArrowDown') move(points, index, x, y - step)
    else if (event.key === 'Delete' || event.key === 'Backspace') remove(index)
    else return
    // The same keys move or delete the object itself elsewhere.
    event.preventDefault()
    event.stopPropagation()
  }
  const current = JSON.stringify(points)
  const chosen = selected !== null ? points[selected] : undefined

  return (
    <div className={styles.curves} data-channel={channel} data-testid="curve-editor">
      <div className={panel.segmented} role="group" aria-label="Curve of">
        {CURVE_CHANNELS.map((name) => (
          <button key={name} type="button" data-active={channel === name || undefined} aria-pressed={channel === name} onClick={() => (setChannel(name), setSelected(null))} data-testid={`curve-${name}`}>
            <i className={styles.dot} data-channel={name} data-used={curves?.[name] ? '' : undefined} aria-hidden="true" />
            {CHANNEL_LABELS[name]}
          </button>
        ))}
      </div>
      <div
        ref={frame}
        className={styles.frame}
        data-testid="curve-area"
        onPointerDown={press}
        onPointerMove={(event) => {
          const drag = dragged.current
          if (!drag || !event.currentTarget.hasPointerCapture(event.pointerId)) return
          const { x, y } = placeOf(event)
          drag.points = move(drag.points, drag.index, x, y)
        }}
        onLostPointerCapture={() => (dragged.current = null)}
      >
        <svg viewBox={`0 0 ${SIDE} ${SIDE}`} preserveAspectRatio="none" aria-hidden="true">
          <path className={styles.levels} d={levels} />
          {[0.25, 0.5, 0.75].map((at) => <path key={at} className={styles.grid} d={`M${at * SIDE} 0V${SIDE}M0 ${at * SIDE}H${SIDE}`} />)}
          <path className={styles.straight} d={`M0 ${SIDE}L${SIDE} 0`} />
          <path className={styles.line} d={pathOf(points)} data-testid="curve-line" />
        </svg>
        {points.map(([x, y], index) => (
          <button
            key={index}
            type="button"
            className={styles.point}
            style={{ left: `${x * 100}%`, top: `${(1 - y) * 100}%` }}
            data-selected={selected === index || undefined}
            aria-label={`${CHANNEL_LABELS[channel]} curve, point ${index + 1} of ${points.length}: ${Math.round(x * 100)} percent becomes ${Math.round(y * 100)}`}
            onFocus={() => setSelected(index)}
            onKeyDown={(event) => handleKey(event, index)}
            data-testid={`curve-point-${index}`}
          />
        ))}
      </div>
      <div className={styles.under}>
        <span>{chosen ? `${Math.round(chosen[0] * 255)} → ${Math.round(chosen[1] * 255)}` : 'Press the graph to add a point'}</span>
        <button type="button" onClick={() => selected !== null && remove(selected)} disabled={!chosen || selected === 0 || selected === last} data-testid="curve-point-remove">
          <Icons.Trash /> Point
        </button>
        <button type="button" onClick={() => (onChange({ ...curves, [channel]: undefined }, false), setSelected(null))} disabled={!curves?.[channel]} data-testid="curve-reset">
          <Icons.Undo /> Reset
        </button>
      </div>
      {channel === 'all' && (
        <div className={styles.ready} role="group" aria-label="Ready-made curves">
          {READY.map(({ id, label, points: ready }) => (
            <button key={id} type="button" aria-pressed={JSON.stringify(ready) === current} onClick={() => (send(ready, false), setSelected(null))} data-testid={`curve-ready-${id}`}>
              <svg viewBox="-12 -12 280 280" aria-hidden="true"><path d={pathOf(ready)} /></svg>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
