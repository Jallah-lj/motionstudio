import { useRef, useState } from 'react'
import { lineLength, nearestOnLine, pullLine, resampleEvery, smooth, snapToEdges } from '../../services/cutout/outline'
import type { EdgeMap } from '../../services/cutout/outline'
import type { Point } from '../../utils/viewport'
import type { StagePoint } from './CutStage'

/** How far from the drawn line an edge may be, in screen pixels. */
const REACH = { mouse: 9, touch: 14 }
/** How near counts as "on it", in screen pixels. */
const NEAR = { mouse: 11, touch: 20 }
/** How much of the line moves along when it is pulled, in screen pixels to each side. */
const PULLED = 46

export interface PencilLine {
  points: readonly Point[]
  closed: boolean
}

const EMPTY: PencilLine = { points: [], closed: false }

/**
 * Drawing a line around something. Drag to draw freely, tap from point to point for
 * straight lines, and come back to the start to close it. A closed line can be pulled into shape.
 */
export function usePencil({ edges, snap, onClosed }: { edges: () => { map: EdgeMap; scale: number } | null; snap: boolean; onClosed?: (points: readonly Point[]) => void }) {
  const [line, setLine] = useState<PencilLine>(EMPTY)
  const [stroke, setStroke] = useState<readonly Point[]>([])
  const [history, setHistory] = useState<PencilLine[]>([])
  const [onLine, setOnLine] = useState(false)
  const work = useRef<{ points: Point[]; at: StagePoint } | null>(null)
  const pull = useRef<{ index: number; from: Point; before: PencilLine; now: PencilLine } | null>(null)

  const change = (next: PencilLine, before = line) => {
    setHistory((all) => [...all, before])
    setLine(next)
    if (next.closed) onClosed?.(next.points)
  }
  const load = (points: readonly Point[] | null) => {
    work.current = null
    pull.current = null
    setStroke([])
    setHistory([])
    setLine(points ? { points, closed: true } : EMPTY)
  }

  const near = (at: StagePoint) => NEAR[at.touch ? 'touch' : 'mouse'] * at.unit
  const atStart = (points: readonly Point[], at: StagePoint, end: Point) =>
    points.length > 2 && Math.hypot(end.x - points[0].x, end.y - points[0].y) < near(at) && lineLength(points, false) > near(at) * 4

  const down = (at: StagePoint) => {
    if (line.closed) {
      const { index, distance } = nearestOnLine(line.points, at.point)
      if (distance <= near(at)) pull.current = { index, from: at.point, before: line, now: line }
      return
    }
    work.current = { points: [at.point], at }
    setStroke([at.point])
  }

  const move = (places: readonly StagePoint[]) => {
    const last = places[places.length - 1]
    if (pull.current) {
      const { index, from, before } = pull.current
      const next = { points: pullLine(before.points, index, { x: last.point.x - from.x, y: last.point.y - from.y }, PULLED * last.unit), closed: true }
      pull.current.now = next
      setLine(next)
    } else if (work.current) {
      work.current.points.push(...places.map(({ point }) => point))
      setStroke([...work.current.points])
    }
  }

  const up = () => {
    if (pull.current) {
      const { before, now } = pull.current
      pull.current = null
      if (now !== before) change(now, before)
      return
    }
    if (!work.current) return
    const { points: drawn, at } = work.current
    work.current = null
    setStroke([])
    const end = drawn[drawn.length - 1]
    const tapped = lineLength(drawn, false) < 5 * at.unit
    if (tapped && atStart(line.points, at, drawn[0])) return change({ points: line.points, closed: true })
    if (tapped) return change({ points: [...line.points, drawn[0]], closed: false })
    // One point for each pixel of the screen at most, so zooming in draws finer.
    let added = smooth(resampleEvery(drawn, Math.max(0.5, at.unit * 1.5), false), 3, false)
    const found = snap ? edges() : null
    if (found) {
      const { map, scale } = found
      const reach = REACH[at.touch ? 'touch' : 'mouse'] * at.unit * scale
      added = snapToEdges(added.map(({ x, y }) => ({ x: x * scale, y: y * scale })), map, Math.max(1.5, reach), false).map(({ x, y }) => ({ x: x / scale, y: y / scale }))
    }
    const points = [...line.points, ...added]
    change({ points, closed: atStart(points, at, end) })
  }

  const cancel = () => {
    if (pull.current) setLine(pull.current.before)
    pull.current = null
    work.current = null
    setStroke([])
  }

  return {
    line,
    /** The line with what is being drawn right now. */
    shown: stroke.length > 0 ? [...line.points, ...stroke] : line.points,
    onLine,
    canUndo: history.length > 0,
    undo: () => {
      setLine(history[history.length - 1] ?? EMPTY)
      setHistory(history.slice(0, -1))
    },
    /** Joins the two ends with a straight line. */
    close: () => line.points.length > 2 && !line.closed && change({ points: line.points, closed: true }),
    load,
    down,
    move,
    up,
    cancel,
    hover: (at: StagePoint) => setOnLine(line.closed ? nearestOnLine(line.points, at.point).distance <= near(at) : atStart(line.points, at, at.point)),
  }
}

export type Pencil = ReturnType<typeof usePencil>
