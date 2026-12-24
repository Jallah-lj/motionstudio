import { useRef } from 'react'
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import type { BezierCurve } from '../../utils/bezier'
import { clamp, roundTo } from '../../utils/math'
import styles from './BezierEditor.module.css'

const SIZE = 140
/** Vertical room for curves that overshoot 0..1, in curve units. */
const OVERSHOOT = 0.6
const HEIGHT = SIZE * (1 + OVERSHOOT * 2)

const toX = (value: number) => value * SIZE
const toY = (value: number) => (1 + OVERSHOOT - value) * SIZE

const CURVE_PRESETS: { label: string; curve: BezierCurve }[] = [
  { label: 'Smooth', curve: [0.42, 0, 0.58, 1] },
  { label: 'Snappy', curve: [0.16, 1, 0.3, 1] },
  { label: 'Overshoot', curve: [0.34, 1.56, 0.64, 1] },
  { label: 'Anticipate', curve: [0.36, 0, 0.66, -0.56] },
]

export interface BezierEditorProps {
  value: BezierCurve
  onChange: (curve: BezierCurve) => void
}

/** Drag the two handles (or focus one and use the arrow keys) to shape a timing curve. */
export function BezierEditor({ value, onChange }: BezierEditorProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [x1, y1, x2, y2] = value

  const moveHandle = (index: 0 | 1, x: number, y: number) => {
    const next: BezierCurve = [...value]
    next[index * 2] = roundTo(clamp(x, 0, 1), 2)
    next[index * 2 + 1] = roundTo(clamp(y, -OVERSHOOT, 1 + OVERSHOOT), 2)
    if (next.some((item, position) => item !== value[position])) onChange(next)
  }

  const handlePointerMove = (event: ReactPointerEvent<SVGCircleElement>, index: 0 | 1) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId) || !svgRef.current) return
    const rect = svgRef.current.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width
    const y = 1 + OVERSHOOT - ((event.clientY - rect.top) / rect.height) * (1 + OVERSHOOT * 2)
    moveHandle(index, x, y)
  }

  const handleKeyDown = (event: KeyboardEvent, index: 0 | 1) => {
    const step = event.shiftKey ? 0.1 : 0.01
    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
    const dy = event.key === 'ArrowDown' ? -step : event.key === 'ArrowUp' ? step : 0
    if (dx === 0 && dy === 0) return
    event.preventDefault()
    // Arrow keys would otherwise nudge the selected object on the canvas.
    event.stopPropagation()
    moveHandle(index, value[index * 2] + dx, value[index * 2 + 1] + dy)
  }

  const renderHandle = (index: 0 | 1, x: number, y: number) => (
    <circle
      className={styles.handle}
      cx={toX(x)}
      cy={toY(y)}
      r={6}
      tabIndex={0}
      role="slider"
      aria-label={index === 0 ? 'Start handle' : 'End handle'}
      aria-valuenow={y}
      aria-valuetext={`${x}, ${y}`}
      data-testid={`bezier-handle-${index + 1}`}
      onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={(event) => handlePointerMove(event, index)}
      onKeyDown={(event) => handleKeyDown(event, index)}
    />
  )

  return (
    <div className={styles.editor} data-testid="bezier-editor">
      <svg ref={svgRef} className={styles.graph} viewBox={`0 0 ${SIZE} ${HEIGHT}`} width={SIZE} height={HEIGHT}>
        <rect className={styles.frame} x={0} y={toY(1)} width={SIZE} height={SIZE} />
        <line className={styles.arm} x1={toX(0)} y1={toY(0)} x2={toX(x1)} y2={toY(y1)} />
        <line className={styles.arm} x1={toX(1)} y1={toY(1)} x2={toX(x2)} y2={toY(y2)} />
        <path className={styles.curve} d={`M${toX(0)} ${toY(0)} C${toX(x1)} ${toY(y1)} ${toX(x2)} ${toY(y2)} ${toX(1)} ${toY(1)}`} />
        {renderHandle(0, x1, y1)}
        {renderHandle(1, x2, y2)}
      </svg>
      <div className={styles.presets}>
        {CURVE_PRESETS.map(({ label, curve }) => (
          <button key={label} type="button" onClick={() => onChange(curve)}>
            {label}
          </button>
        ))}
        <output className={styles.values}>{value.join(', ')}</output>
      </div>
    </div>
  )
}
