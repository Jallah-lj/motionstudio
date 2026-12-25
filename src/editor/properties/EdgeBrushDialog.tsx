import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Icons } from '../../components/icons'
import { Modal } from '../../components/ui/Modal'
import dialog from '../../components/layout/Dialogs.module.css'
import type { ImageAsset } from '../../engine/types'
import { EdgeBrush } from '../../services/cutout/edge-brush'
import type { BrushMode } from '../../services/cutout/edge-brush'
import { encodePicture } from '../../services/image-import'
import { loadPicture } from '../../services/load-picture'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import type { Point } from '../../utils/viewport'
import styles from './EdgeBrushDialog.module.css'

const MAX_ZOOM = 6
/** The picture is drawn at most this large on screen; painting always uses the full photo. */
const MAX_VIEW = 1400

interface EdgeBrushDialogProps {
  layerId: string
  photo: ImageAsset
  /** The photo without its background, or null when all of it is still there. */
  cutout: ImageAsset | null
  onClose: () => void
}

/** Painting parts of a photo back in, or away. One finger or the mouse paints; two fingers move and zoom. */
export function EdgeBrushDialog({ layerId, photo, cutout, onClose }: EdgeBrushDialogProps) {
  const notify = useEditorStore((state) => state.notify)
  const [brush, setBrush] = useState<EdgeBrush | null>(null)
  const [mode, setMode] = useState<BrushMode>('erase')
  const [size, setSize] = useState(36)
  const [zoom, setZoom] = useState(1)
  const [fit, setFit] = useState<{ width: number; height: number } | null>(null)
  const [canUndo, setCanUndo] = useState(false)
  const stageRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<HTMLCanvasElement>(null)
  const ringRef = useRef<HTMLSpanElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const painting = useRef<number | null>(null)
  const pinch = useRef<{ distance: number; zoom: number } | null>(null)
  const drawRequest = useRef(0)

  useEffect(() => {
    let current = true
    Promise.all([loadPicture(photo), cutout ? loadPicture(cutout) : null])
      .then(([full, start]) => {
        if (current) setBrush(new EdgeBrush(full, start))
      })
      .catch((error: unknown) => {
        if (!current) return
        notify('error', error instanceof Error ? error.message : 'The photo could not be opened.')
        onClose()
      })
    return () => {
      current = false
    }
    // Opened for one photo; it doesn't change while the dialog is up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const observer = new ResizeObserver(() => {
      const scale = Math.min(stage.clientWidth / photo.width, stage.clientHeight / photo.height)
      setFit({ width: photo.width * scale, height: photo.height * scale })
    })
    observer.observe(stage)
    return () => observer.disconnect()
  }, [photo])

  const draw = useCallback(() => {
    cancelAnimationFrame(drawRequest.current)
    drawRequest.current = requestAnimationFrame(() => {
      const context = viewRef.current?.getContext('2d')
      if (context && brush) brush.draw(context)
    })
  }, [brush])
  useEffect(() => {
    draw()
    return () => cancelAnimationFrame(drawRequest.current)
  }, [draw])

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

  const place = (event: { clientX: number; clientY: number }): { point: Point; radius: number } | null => {
    const frame = viewRef.current?.getBoundingClientRect()
    if (!frame || !brush) return null
    const scale = brush.width / frame.width
    return { point: { x: (event.clientX - frame.left) * scale, y: (event.clientY - frame.top) * scale }, radius: (size / 2) * scale }
  }

  const moveRing = (event: ReactPointerEvent) => {
    const ring = ringRef.current
    const frame = stageRef.current?.getBoundingClientRect()
    if (!ring || !frame) return
    ring.style.display = event.type === 'pointerleave' ? 'none' : 'block'
    ring.style.transform = `translate(${event.clientX - frame.left - size / 2}px, ${event.clientY - frame.top - size / 2}px)`
  }

  const down = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 || !brush) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    event.currentTarget.setPointerCapture(event.pointerId)
    if (pointers.current.size === 2) {
      // The first finger was the start of a pinch, not of a stroke.
      if (painting.current !== null) {
        painting.current = null
        brush.undo()
        setCanUndo(brush.changed)
        draw()
      }
      const [a, b] = [...pointers.current.values()]
      pinch.current = { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), zoom }
      return
    }
    const at = place(event)
    if (pointers.current.size > 1 || !at) return
    painting.current = event.pointerId
    brush.begin(mode, at.radius, at.point)
    setCanUndo(true)
    draw()
  }

  const move = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    moveRing(event)
    const previous = pointers.current.get(event.pointerId)
    if (!previous) return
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
    if (painting.current !== event.pointerId || !brush) return
    // Fast strokes report several places at once.
    const places = event.nativeEvent.getCoalescedEvents?.() ?? []
    for (const each of places.length > 0 ? places : [event.nativeEvent]) {
      const at = place(each)
      if (at) brush.extend(at.point)
    }
    draw()
  }

  const up = (event: ReactPointerEvent) => {
    pointers.current.delete(event.pointerId)
    if (pointers.current.size < 2) pinch.current = null
    if (painting.current === event.pointerId) painting.current = null
  }

  const undo = () => {
    if (!brush) return
    brush.undo()
    setCanUndo(brush.changed)
    draw()
  }

  const save = () => {
    if (!brush) return
    if (brush.isEmpty()) return void notify('error', 'Nothing would be left of the photo. Bring some of it back first.')
    const result = encodePicture(brush.cutout(), photo.name, true)
    if (!result.ok) return void notify('error', result.error)
    useProjectStore.getState().setCutout(layerId, result.asset, 0)
    onClose()
  }

  const view = fit && { width: fit.width * zoom, height: fit.height * zoom }
  const drawn = Math.min(1, MAX_VIEW / Math.max(photo.width, photo.height))

  return createPortal(
    <Modal title={cutout ? 'Fix the edges' : 'Cut out by hand'} onClose={onClose} size="wide" testId="brush-dialog">
      <div className={styles.tools}>
        <div className={styles.modes} role="radiogroup" aria-label="Brush">
          {(['erase', 'keep'] as const).map((value) => (
            <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)} data-testid={`brush-${value}`}>
              {value === 'erase' ? <Icons.Eraser /> : <Icons.Brush />}
              {value === 'erase' ? 'Erase' : 'Bring back'}
            </button>
          ))}
        </div>
        <label className={styles.size}>
          Size
          <input type="range" min={6} max={120} value={size} onChange={(event) => setSize(Number(event.target.value))} data-testid="brush-size" />
        </label>
        <div className={styles.buttons}>
          <button type="button" onClick={undo} disabled={!canUndo} data-testid="brush-undo">
            <Icons.Undo /> Undo
          </button>
          <button type="button" onClick={() => zoomTo(zoom / 1.5)} disabled={zoom <= 1} aria-label="Zoom out">
            <Icons.Minus />
          </button>
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => zoomTo(zoom * 1.5)} disabled={zoom >= MAX_ZOOM} aria-label="Zoom in" data-testid="brush-zoom-in">
            <Icons.Plus />
          </button>
        </div>
      </div>
      <div className={styles.frame}>
        <div ref={stageRef} className={styles.stage}>
          <canvas
            ref={viewRef}
            className={styles.view}
            width={Math.round(photo.width * drawn)}
            height={Math.round(photo.height * drawn)}
            style={view ?? undefined}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onPointerLeave={moveRing}
            data-testid="brush-canvas"
          />
        </div>
        <span ref={ringRef} className={styles.ring} style={{ width: size, height: size }} data-mode={mode} />
        {!brush && <p className={styles.loading}>Opening the photo…</p>}
      </div>
      <p className={styles.hint}>
        {mode === 'erase' ? 'Paint over what should go.' : 'Paint over the faint parts that should come back.'}
        <span className={styles.touch}> Use two fingers to zoom and move.</span>
      </p>
      <div className={dialog.actions}>
        <button type="button" className={dialog.secondary} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={dialog.primary} onClick={save} disabled={!canUndo} data-testid="brush-save">
          Save
        </button>
      </div>
    </Modal>,
    document.body,
  )
}
