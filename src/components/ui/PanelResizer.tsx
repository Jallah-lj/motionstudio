import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { usePanelStore } from '../../stores/panel-store'
import type { PanelSizeKey } from '../../stores/panel-store'
import styles from './PanelResizer.module.css'

const KEY_STEP = 16
const LARGE_KEY_STEP = 64

interface PanelResizerProps {
  /** The size this handle changes. */
  size: PanelSizeKey
  /** The edge of the parent element that the handle sits on. */
  edge: 'left' | 'top' | 'bottom'
  label: string
}

/**
 * A draggable panel edge. Its parent element is the panel. Limits live in the
 * stylesheet, so after each change the size that really resulted is kept:
 * dragging past a limit never leaves a dead zone for the next drag.
 */
export function PanelResizer({ size, edge, label }: PanelResizerProps) {
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointer: number; length: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [length, setLength] = useState(0)
  const setSize = usePanelStore((state) => state.setSize)
  const saveSizes = usePanelStore((state) => state.saveSizes)
  const horizontal = edge === 'left'

  const measure = () => {
    const box = ref.current?.parentElement?.getBoundingClientRect()
    return box ? (horizontal ? box.width : box.height) : 0
  }
  const resize = (pixels: number) => {
    const whole = size === 'propertiesShare' ? (ref.current?.parentElement?.parentElement?.clientHeight ?? 0) : 1
    if (whole > 0) setSize(size, Math.max(1, pixels) / whole)
  }
  const keep = () => {
    resize(measure())
    saveSizes()
  }

  useEffect(() => {
    const panel = ref.current?.parentElement
    if (!panel) return
    const update = () => setLength(Math.round(horizontal ? panel.offsetWidth : panel.offsetHeight))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(panel)
    return () => observer.disconnect()
  }, [horizontal])

  const position = (event: PointerEvent) => (horizontal ? event.clientX : event.clientY)
  /** Handles on the left or top grow the panel when moved towards the start of the screen. */
  const direction = edge === 'bottom' ? 1 : -1

  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { pointer: position(event), length: measure() }
  }
  const move = (event: PointerEvent) => {
    if (!drag.current) return
    const distance = position(event) - drag.current.pointer
    // A plain click must not turn a flexible default into a fixed size.
    if (!dragging && Math.abs(distance) < 2) return
    setDragging(true)
    resize(drag.current.length + distance * direction)
  }
  const stop = () => {
    if (drag.current && dragging) keep()
    drag.current = null
    setDragging(false)
  }
  const reset = () => {
    setSize(size, undefined)
    saveSizes()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.shiftKey ? LARGE_KEY_STEP : KEY_STEP
    const [back, forward] = horizontal ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']
    if (event.key === 'Home') reset()
    else if (event.key === back || event.key === forward) {
      resize(measure() + (event.key === forward ? step : -step) * direction)
      keep()
    } else return
    // The arrow keys would otherwise also move the selected layers.
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <div
      ref={ref}
      className={styles.handle}
      data-edge={edge}
      data-dragging={dragging || undefined}
      data-testid={`resize-${size}`}
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={horizontal ? 'vertical' : 'horizontal'}
      aria-valuenow={length}
      aria-valuemin={0}
      aria-valuemax={Math.max(length, horizontal ? window.innerWidth : window.innerHeight)}
      aria-valuetext={`${length} pixels`}
      title="Drag to resize. Double-click to reset."
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onDoubleClick={reset}
      onKeyDown={onKeyDown}
    />
  )
}
