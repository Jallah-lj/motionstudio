import { useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useEditorStore } from '../../stores/editor-store'
import { snapToMarkers } from './timeline-scale'

interface Drag<Mode extends string> {
  mode: Mode
  startX: number
  delta: number
}

/**
 * Dragging things along the timeline: a live offset in frames, handed over once on
 * release. `edges` are the frames that snap to markers; Alt switches that off.
 */
export function useTimelineDrag<Mode extends string>(onStart: () => void, onDrop: (mode: Mode, deltaFrames: number) => void, edges: (mode: Mode) => number[] = () => []) {
  const scale = useEditorStore((state) => state.timelineScale)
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
      if (drag?.mode !== mode) return
      const moved = Math.round((event.clientX - drag.startX) / scale)
      setDrag({ ...drag, delta: moved === 0 || event.altKey ? moved : snapToMarkers(moved, edges(mode), scale) })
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
