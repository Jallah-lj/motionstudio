import { useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useEditorStore } from '../../stores/editor-store'
import { useTimelineStore } from '../../stores/timeline-store'
import { clipEdges, snapToMarkers } from './timeline-scale'

interface Drag<Mode extends string> {
  mode: Mode
  startX: number
  delta: number
}

/**
 * Dragging things along the timeline: a live offset in frames, handed over once on
 * release. `edges` are the frames that snap to markers and to other clips than `id`;
 * Alt switches that off. `dropAt` gives the place a clip would go to instead.
 */
export function useTimelineDrag<Mode extends string>(id: string, onStart: () => void, onDrop: (mode: Mode, deltaFrames: number) => void, edges: (mode: Mode) => number[] = () => [], dropAt?: (mode: Mode, deltaFrames: number) => number | null) {
  const setGuide = useTimelineStore((state) => state.setGuide)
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
      const place = moved === 0 ? null : (dropAt?.(mode, moved) ?? null)
      const places = event.altKey || place !== null ? [] : clipEdges(id)
      const delta = moved === 0 || event.altKey || place !== null ? moved : snapToMarkers(moved, edges(mode), scale, places)
      const snapped = place === null && moved !== 0 && !event.altKey ? edges(mode).find((edge) => places.includes(edge + delta)) : undefined
      setGuide(place !== null ? { frame: place, kind: 'drop' } : snapped === undefined ? null : { frame: snapped + delta, kind: 'snap' })
      setDrag({ ...drag, delta })
    },
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => {
      event.stopPropagation()
      if (drag?.mode !== mode) return
      setDrag(null)
      setGuide(null)
      if (drag.delta !== 0) onDrop(mode, drag.delta)
    },
    onPointerCancel: () => {
      setDrag(null)
      setGuide(null)
    },
  })
  return { mode: drag?.mode ?? null, delta: drag?.delta ?? 0, handlers }
}
