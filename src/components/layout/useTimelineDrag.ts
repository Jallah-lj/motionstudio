import { useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { PX_PER_FRAME } from './timeline-scale'

interface Drag<Mode extends string> {
  mode: Mode
  startX: number
  delta: number
}

/** Dragging things along the timeline: a live offset in frames, handed over once on release. */
export function useTimelineDrag<Mode extends string>(onStart: () => void, onDrop: (mode: Mode, deltaFrames: number) => void) {
  const [drag, setDrag] = useState<Drag<Mode> | null>(null)
  const handlers = (mode: Mode) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) return
      event.stopPropagation()
      event.currentTarget.setPointerCapture(event.pointerId)
      onStart()
      setDrag({ mode, startX: event.clientX, delta: 0 })
    },
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
      event.stopPropagation()
      if (drag?.mode === mode) setDrag({ ...drag, delta: Math.round((event.clientX - drag.startX) / PX_PER_FRAME) })
    },
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => {
      event.stopPropagation()
      if (drag?.mode !== mode) return
      setDrag(null)
      if (drag.delta !== 0) onDrop(mode, drag.delta)
    },
    onPointerCancel: () => setDrag(null),
  })
  return { mode: drag?.mode ?? null, delta: drag?.delta ?? 0, handlers }
}
