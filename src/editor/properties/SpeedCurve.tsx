import { useId, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { Icons } from '../../components/icons'
import { RAMP_PRESETS, rampSpeedAt } from '../../engine/clip-timing'
import { curvePath, rampHeight, speedAtHeight } from '../../engine/ramp-curve'
import { LIMITS } from '../../engine/types'
import type { SpeedPoint } from '../../engine/types'
import { clamp } from '../../utils/math'
import styles from './SpeedCurve.module.css'

const WIDTH = 280
const HEIGHT = 132
/** Points keep this far apart, so each can still be grabbed. */
const APART = 0.03

const toX = (at: number) => at * WIDTH
const toY = (speed: number) => (1 - rampHeight(speed)) * HEIGHT
const round = (value: number) => Math.round(value * 1000) / 1000

interface SpeedCurveProps {
  points: readonly SpeedPoint[]
  /** Where the playhead is along the clip, or null outside it. */
  playhead: number | null
  onChange: (points: SpeedPoint[], dragging: boolean) => void
}

/** Speed over the length of a clip. Points are dragged; pressing the line adds one. */
export function SpeedCurve({ points, playhead, onChange }: SpeedCurveProps) {
  const graph = useRef<SVGSVGElement>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const gradient = useId()
  const line = curvePath(points, WIDTH, HEIGHT)
  const chosen = selected !== null ? points[selected] : undefined

  const move = (index: number, at: number, speed: number, dragging: boolean) => {
    const last = points.length - 1
    // The ends stay at the ends.
    const place = index === 0 ? 0 : index === last ? 1 : round(clamp(at, points[index - 1].at + APART, points[index + 1].at - APART))
    const next = { at: place, speed: Math.round(clamp(speed, LIMITS.minRampSpeed, LIMITS.maxRampSpeed) * 100) / 100 }
    if (next.at !== points[index].at || next.speed !== points[index].speed) onChange(points.map((point, other) => (other === index ? next : point)), dragging)
  }
  const placeOf = (event: ReactPointerEvent) => {
    const box = graph.current!.getBoundingClientRect()
    return { at: (event.clientX - box.left) / box.width, speed: speedAtHeight(1 - (event.clientY - box.top) / box.height) }
  }
  const add = (at: number) => {
    const index = points.findIndex((point) => point.at > at)
    if (points.length >= LIMITS.rampPoints || index < 1 || at - points[index - 1].at < APART || points[index].at - at < APART) return
    const point = { at: round(at), speed: Math.round(rampSpeedAt({ points }, at) * 100) / 100 }
    onChange([...points.slice(0, index), point, ...points.slice(index)], false)
    setSelected(index)
  }
  const remove = (index: number) => {
    if (index === 0 || index === points.length - 1) return
    onChange(points.filter((_, other) => other !== index), false)
    setSelected(null)
  }
  const handleKey = (event: KeyboardEvent, index: number) => {
    const { at, speed } = points[index]
    const [side, step] = event.shiftKey ? [0.05, 1.25] : [0.01, 1.05]
    if (event.key === 'ArrowLeft') move(index, at - side, speed, true)
    else if (event.key === 'ArrowRight') move(index, at + side, speed, true)
    else if (event.key === 'ArrowUp') move(index, at, Math.max(speed + 0.01, speed * step), true)
    else if (event.key === 'ArrowDown') move(index, at, Math.min(speed - 0.01, speed / step), true)
    else if (event.key === 'Delete' || event.key === 'Backspace') remove(index)
    else return
    // The same keys move or delete the clip itself elsewhere.
    event.preventDefault()
    event.stopPropagation()
  }
  const widest = points.slice(1).reduce((best, point, index) => (point.at - points[index].at > points[best + 1].at - points[best].at ? index : best), 0)

  return (
    <div className={styles.editor} data-testid="speed-curve">
      <div className={styles.frame}>
        <div className={styles.scale} aria-hidden="true">
          {[8, 4, 2, 1, 0.5, 0.25, 0.1].map((speed) => (
            <span key={speed} data-normal={speed === 1 || undefined} style={{ top: `${(1 - rampHeight(speed)) * 100}%` }}>
              {speed}×
            </span>
          ))}
        </div>
        <svg ref={graph} className={styles.graph} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" onPointerDown={(event) => event.target === event.currentTarget && setSelected(null)}>
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--color-gold)" stopOpacity="0.34" />
              <stop offset="1" stopColor="var(--color-gold)" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {[4, 2, 0.5, 0.25].map((speed) => <line key={speed} className={styles.grid} x1={0} x2={WIDTH} y1={toY(speed)} y2={toY(speed)} />)}
          <line className={styles.normal} x1={0} x2={WIDTH} y1={toY(1)} y2={toY(1)} />
          <path d={`${line}L${WIDTH} ${HEIGHT}L0 ${HEIGHT}Z`} fill={`url(#${gradient})`} pointerEvents="none" />
          <path className={styles.hit} d={line} onPointerDown={(event) => add(placeOf(event).at)} />
          <path className={styles.line} d={line} />
          {playhead !== null && <line className={styles.playhead} x1={toX(playhead)} x2={toX(playhead)} y1={0} y2={HEIGHT} />}
        </svg>
        {points.map((point, index) => (
          <button
            key={index}
            type="button"
            className={styles.point}
            style={{ left: `${point.at * 100}%`, top: `${(1 - rampHeight(point.speed)) * 100}%` }}
            data-selected={selected === index || undefined}
            aria-label={`Speed point ${index + 1} of ${points.length}: ${point.speed} times, at ${Math.round(point.at * 100)} percent`}
            data-testid={`speed-point-${index}`}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId)
              setSelected(index)
            }}
            onPointerMove={(event) => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
              const { at, speed } = placeOf(event)
              move(index, at, speed, true)
            }}
            onFocus={() => setSelected(index)}
            onDoubleClick={() => remove(index)}
            onKeyDown={(event) => handleKey(event, index)}
          >
            {selected === index && <output>{point.speed}×</output>}
          </button>
        ))}
      </div>
      <div className={styles.actions}>
        <button type="button" onClick={() => add((points[widest].at + points[widest + 1].at) / 2)} disabled={points.length >= LIMITS.rampPoints} data-testid="speed-point-add">
          <Icons.Plus /> Add point
        </button>
        <button type="button" onClick={() => selected !== null && remove(selected)} disabled={!chosen || selected === 0 || selected === points.length - 1} data-testid="speed-point-remove">
          <Icons.Trash /> Remove point
        </button>
      </div>
    </div>
  )
}

/** Ready-made curves, each drawn as the line it gives. */
export function CurvePresets({ points, onChoose }: { points: readonly SpeedPoint[]; onChoose: (points: readonly SpeedPoint[]) => void }) {
  const current = JSON.stringify(points)
  return (
    <div className={styles.presets} role="group" aria-label="Ready-made speed curves">
      {RAMP_PRESETS.map((preset) => (
        <button key={preset.id} type="button" title={preset.hint} aria-pressed={JSON.stringify(preset.points) === current} onClick={() => onChoose(preset.points)} data-testid={`ramp-${preset.id}`}>
          <svg viewBox="-2 -2 84 38" aria-hidden="true">
            <path d={curvePath(preset.points, 80, 34)} />
          </svg>
          {preset.label}
        </button>
      ))}
    </div>
  )
}
