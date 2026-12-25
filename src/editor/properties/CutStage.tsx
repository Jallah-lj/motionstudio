import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode, Ref } from 'react'
import { Icons } from '../../components/icons'
import type { Point } from '../../utils/viewport'
import styles from './CutStage.module.css'

const MAX_ZOOM = 10
/** The picture is drawn at most this large on screen; cutting always uses the full picture. */
const MAX_VIEW = 2048
const LOUPE = 116
const LOUPE_ZOOM = 2.5

/** One place on the picture, in its own pixels. `unit` is how many of them one pixel of the screen covers. */
export interface StagePoint {
  point: Point
  unit: number
  touch: boolean
}

export interface CutStageHandle {
  /** Where the picture is drawn. */
  context: () => CanvasRenderingContext2D | null
}

interface CutStageProps {
  ref: Ref<CutStageHandle>
  width: number
  height: number
  label: string
  /** Width of the round brush in screen pixels, or null when another tool is in hand. */
  ring: number | null
  cursor: string
  /** Drawn over the picture, in its pixels. */
  children?: (unit: number) => ReactNode
  /** The line shown in the magnifier. */
  loupeLine?: readonly Point[]
  loading?: string | null
  onDown: (at: StagePoint) => void
  onMove: (at: StagePoint[]) => void
  onUp: () => void
  /** A second finger came down: what the first one did was the start of a pinch. */
  onCancel: () => void
  onHover?: (at: StagePoint) => void
}

/** A picture to work on precisely: one finger or the mouse works, two fingers or the wheel move and zoom. */
export function CutStage({ ref, width, height, label, ring, cursor, children, loupeLine, loading, onDown, onMove, onUp, onCancel, onHover }: CutStageProps) {
  const [zoom, setZoom] = useState(1)
  const [fit, setFit] = useState(0)
  const [loupe, setLoupe] = useState<{ point: Point; right: boolean } | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<HTMLCanvasElement>(null)
  const ringRef = useRef<HTMLSpanElement>(null)
  const loupeRef = useRef<HTMLCanvasElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const working = useRef<number | null>(null)
  const pinch = useRef<{ distance: number; zoom: number } | null>(null)

  useImperativeHandle(ref, () => ({ context: () => viewRef.current?.getContext('2d') ?? null }), [])

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const observer = new ResizeObserver(() => setFit(Math.min(stage.clientWidth / width, stage.clientHeight / height)))
    observer.observe(stage)
    return () => observer.disconnect()
  }, [width, height])

  /** Zooms while keeping the point under the fingers, or the middle, where it is. */
  const zoomTo = (next: number, around?: Point) => {
    const stage = stageRef.current
    const view = viewRef.current
    const value = Math.min(MAX_ZOOM, Math.max(1, next))
    if (!stage || !view || value === zoom) return
    const frame = stage.getBoundingClientRect()
    const center = around ?? { x: frame.left + frame.width / 2, y: frame.top + frame.height / 2 }
    const before = view.getBoundingClientRect()
    const share = { x: (center.x - before.left) / before.width, y: (center.y - before.top) / before.height }
    setZoom(value)
    requestAnimationFrame(() => {
      const after = view.getBoundingClientRect()
      stage.scrollBy(after.left + share.x * after.width - center.x, after.top + share.y * after.height - center.y)
    })
  }

  // React listens to the wheel passively, which would scroll the dialog as well.
  const wheel = useRef<(event: WheelEvent) => void>(undefined)
  useEffect(() => {
    wheel.current = (event) => {
      event.preventDefault()
      if (event.shiftKey) stageRef.current?.scrollBy(event.deltaY || event.deltaX, 0)
      else zoomTo(zoom * Math.exp(-Math.max(-60, Math.min(60, event.deltaY)) / 200), { x: event.clientX, y: event.clientY })
    }
  })
  useEffect(() => {
    const stage = stageRef.current
    const listen = (event: WheelEvent) => wheel.current?.(event)
    stage?.addEventListener('wheel', listen, { passive: false })
    return () => stage?.removeEventListener('wheel', listen)
  }, [])

  const place = (event: { clientX: number; clientY: number }, touch: boolean): StagePoint | null => {
    const frame = viewRef.current?.getBoundingClientRect()
    if (!frame || frame.width === 0) return null
    const unit = width / frame.width
    return { point: { x: (event.clientX - frame.left) * unit, y: (event.clientY - frame.top) * unit }, unit, touch }
  }

  const moveRing = (event: ReactPointerEvent) => {
    const frame = stageRef.current?.getBoundingClientRect()
    if (ring === null || !ringRef.current || !frame) return
    ringRef.current.style.display = event.type === 'pointerleave' ? 'none' : 'block'
    ringRef.current.style.transform = `translate(${event.clientX - frame.left - ring / 2}px, ${event.clientY - frame.top - ring / 2}px)`
  }

  const magnify = (event: ReactPointerEvent, at: StagePoint) => {
    const frame = stageRef.current?.getBoundingClientRect()
    if (!at.touch || ring !== null || !frame) return
    setLoupe({ point: at.point, right: event.clientX - frame.left < frame.width / 2 })
  }

  const down = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    event.currentTarget.setPointerCapture(event.pointerId)
    if (pointers.current.size === 2) {
      if (working.current !== null) onCancel()
      working.current = null
      setLoupe(null)
      const [a, b] = [...pointers.current.values()]
      pinch.current = { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), zoom }
      return
    }
    const at = place(event, event.pointerType === 'touch')
    if (pointers.current.size > 1 || !at) return
    working.current = event.pointerId
    onDown(at)
    magnify(event, at)
  }

  const move = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    moveRing(event)
    const touch = event.pointerType === 'touch'
    if (!pointers.current.has(event.pointerId)) {
      const at = place(event, touch)
      if (at) onHover?.(at)
      return
    }
    const middle = () => {
      const [a, b] = [...pointers.current.values()]
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) }
    }
    if (pointers.current.size === 2 && pinch.current) {
      const before = middle()
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
      const now = middle()
      stageRef.current?.scrollBy(before.x - now.x, before.y - now.y)
      zoomTo((pinch.current.zoom * now.distance) / pinch.current.distance, now)
      return
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (working.current !== event.pointerId) return
    // Fast strokes report several places at once.
    const places = event.nativeEvent.getCoalescedEvents?.() ?? []
    const points = (places.length > 0 ? places : [event.nativeEvent]).map((each) => place(each, touch)).filter((at) => at !== null)
    if (points.length === 0) return
    onMove(points)
    magnify(event, points[points.length - 1])
  }

  const up = (event: ReactPointerEvent) => {
    pointers.current.delete(event.pointerId)
    if (pointers.current.size < 2) pinch.current = null
    setLoupe(null)
    if (working.current !== event.pointerId) return
    working.current = null
    if (event.type === 'pointercancel') onCancel()
    else onUp()
  }

  const shown = fit * zoom
  const drawn = Math.min(1, MAX_VIEW / Math.max(width, height))

  useEffect(() => {
    const context = loupeRef.current?.getContext('2d')
    const view = viewRef.current
    if (!loupe || !context || !view || shown === 0) return
    const { canvas } = context
    // Pixels of the magnifier for one pixel of the picture.
    const scale = shown * LOUPE_ZOOM * 2
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.fillStyle = '#e4e4e8'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.setTransform(scale, 0, 0, scale, canvas.width / 2 - loupe.point.x * scale, canvas.height / 2 - loupe.point.y * scale)
    context.drawImage(view, 0, 0, width, height)
    if (loupeLine && loupeLine.length > 1) {
      context.beginPath()
      loupeLine.forEach(({ x, y }, i) => (i === 0 ? context.moveTo(x, y) : context.lineTo(x, y)))
      context.lineWidth = 7 / scale
      context.strokeStyle = '#15130f'
      context.stroke()
      context.lineWidth = 4 / scale
      context.strokeStyle = '#e8c766'
      context.stroke()
    }
    context.setTransform(1, 0, 0, 1, canvas.width / 2, canvas.height / 2)
    context.fillStyle = '#15130f'
    context.fillRect(-11, -1, 22, 2)
    context.fillRect(-1, -11, 2, 22)
  }, [loupe, loupeLine, shown, width, height])

  return (
    <div className={styles.frame}>
      <div ref={stageRef} className={styles.stage}>
        <div className={styles.view} style={fit > 0 ? { width: width * shown, height: height * shown } : undefined}>
          <canvas
            ref={viewRef}
            width={Math.round(width * drawn)}
            height={Math.round(height * drawn)}
            aria-label={label}
            style={{ cursor: ring === null ? cursor : 'none' }}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onPointerLeave={moveRing}
            data-testid="brush-canvas"
          />
          {fit > 0 && children && (
            <svg className={styles.overlay} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
              {children(1 / shown)}
            </svg>
          )}
        </div>
      </div>
      {ring !== null && <span ref={ringRef} className={styles.ring} style={{ width: ring, height: ring }} />}
      {loupe && <canvas ref={loupeRef} className={styles.loupe} data-right={loupe.right || undefined} width={LOUPE * 2} height={LOUPE * 2} style={{ width: LOUPE, height: LOUPE }} data-testid="cut-loupe" />}
      <div className={styles.zoom}>
        <button type="button" onClick={() => zoomTo(zoom / 1.5)} disabled={zoom <= 1} aria-label="Zoom out">
          <Icons.Minus />
        </button>
        <span>{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => zoomTo(zoom * 1.5)} disabled={zoom >= MAX_ZOOM} aria-label="Zoom in" data-testid="brush-zoom-in">
          <Icons.Plus />
        </button>
      </div>
      {loading && (
        <p className={styles.loading} role="status">
          {loading}
        </p>
      )}
    </div>
  )
}
