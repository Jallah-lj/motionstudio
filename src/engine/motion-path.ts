import { clamp, roundTo } from '../utils/math'
import { sampleTrack, upsertKeyframe } from './animation'
import { LIMITS } from './types'
import type { EasingName, Keyframe, Layer } from './types'

/**
 * The way a layer takes over the canvas. It is nothing but the x and y
 * keyframes: a point of the path is where both have a key, and the handles of
 * its curves are kept on those keys. So timing, export and undo need nothing extra.
 */

export interface PathPoint {
  frame: number
  /** The layer's x and y at that frame. */
  x: number
  y: number
  easing: EasingName
  /** Handles measured from the point; null where the path is straight. */
  before: { x: number; y: number } | null
  after: { x: number; y: number } | null
}
export type PathSide = 'before' | 'after'
interface Point {
  x: number
  y: number
}

const keysOf = (layer: Layer, axis: 'x' | 'y') => layer.animation.tracks[axis] ?? []
const place = (layer: Layer, frame: number): Point => ({ x: sampleTrack(keysOf(layer, 'x'), frame) ?? layer.x, y: sampleTrack(keysOf(layer, 'y'), frame) ?? layer.y })

export function hasPath(layer: Layer): boolean {
  return new Set([...keysOf(layer, 'x'), ...keysOf(layer, 'y')].map((key) => key.frame)).size > 1
}

export function pathPoints(layer: Layer): PathPoint[] {
  const xs = new Map(keysOf(layer, 'x').map((key) => [key.frame, key]))
  const ys = new Map(keysOf(layer, 'y').map((key) => [key.frame, key]))
  const handle = (x: number | undefined, y: number | undefined) => (x === undefined && y === undefined ? null : { x: x ?? 0, y: y ?? 0 })
  return [...new Set([...xs.keys(), ...ys.keys()])]
    .sort((a, b) => a - b)
    .map((frame) => {
      const [x, y] = [xs.get(frame), ys.get(frame)]
      return { frame, ...place(layer, frame), easing: (x ?? y)!.easing, before: handle(x?.bendIn, y?.bendIn), after: handle(x?.bendOut, y?.bendOut) }
    })
}

/** Gives x and y a key at every point, which curves need. */
function paired<T extends Layer>(layer: T): T {
  return pathPoints(layer).reduce((next, { frame, x, y, easing }) => {
    let done = next
    for (const [axis, value] of [['x', x], ['y', y]] as const) if (!keysOf(done, axis).some((key) => key.frame === frame)) done = upsertKeyframe(done, axis, frame, value, easing)
    return done
  }, layer)
}

function mapKeys<T extends Layer>(layer: T, change: (key: Keyframe, axis: 'x' | 'y') => Keyframe): T {
  const { tracks } = layer.animation
  return { ...layer, animation: { tracks: { ...tracks, x: tracks.x?.map((key) => change(key, 'x')), y: tracks.y?.map((key) => change(key, 'y')) } } }
}

function straight(key: Keyframe): Keyframe {
  const plain = { ...key }
  delete plain.bendIn
  delete plain.bendOut
  return plain
}

export function movePathPoint<T extends Layer>(layer: T, frame: number, to: Point): T {
  const at: Point = { x: roundTo(to.x), y: roundTo(to.y) }
  return mapKeys(paired(layer), (key, axis) => (key.frame === frame ? { ...key, value: clamp(at[axis], -LIMITS.maxCoordinate, LIMITS.maxCoordinate) } : key))
}

/** Bends the path at a point. The other handle turns along, so there is no kink, unless `alone`. */
export function movePathHandle<T extends Layer>(layer: T, frame: number, side: PathSide, to: Point, alone = false): T {
  const point = pathPoints(layer).find((candidate) => candidate.frame === frame)
  if (!point) return layer
  const other = side === 'after' ? point.before : point.after
  const length = Math.hypot(to.x, to.y)
  const keep = other ? Math.hypot(other.x, other.y) : length
  const opposite: Point | null = alone || length < 0.01 ? other : { x: (-to.x / length) * keep, y: (-to.y / length) * keep }
  const [before, after] = side === 'after' ? [opposite, to] : [to, opposite]
  return mapKeys(paired(layer), (key, axis) => (key.frame === frame ? { ...straight(key), ...(before ? { bendIn: roundTo(before[axis]) } : {}), ...(after ? { bendOut: roundTo(after[axis]) } : {}) } : key))
}

/** Lets the path flow through its points, or makes it straight again. With `frame`, only at that point. */
export function smoothPath<T extends Layer>(layer: T, smooth: boolean, frame?: number): T {
  const points = pathPoints(layer)
  const at = new Map(points.map((point, index) => [point.frame, index]))
  return mapKeys(paired(layer), (key, axis) => {
    const index = at.get(key.frame)!
    if (frame !== undefined && key.frame !== frame) return key
    const [previous, here, next] = [points[index - 1], points[index], points[index + 1]]
    if (!smooth) return straight(key)
    // The ends point straight at their neighbour.
    const reach = previous && next ? (next[axis] - previous[axis]) / 2 : next ? next[axis] - here[axis] : previous ? here[axis] - previous[axis] : 0
    // Unequal distances would make loops at the nearer point.
    const share = (other: PathPoint) => {
      const whole = previous && next ? Math.hypot(next.x - previous.x, next.y - previous.y) / 2 : 0
      return whole > 0.01 ? Math.min(1.6, Math.hypot(other.x - here.x, other.y - here.y) / whole) : 1
    }
    return { ...straight(key), ...(previous ? { bendIn: roundTo((-reach / 3) * share(previous)) } : {}), ...(next ? { bendOut: roundTo((reach / 3) * share(next)) } : {}) }
  })
}

/** Adds a point where the layer is at `frame`, keeping the shape of the path. */
export function addPathPoint<T extends Layer>(layer: T, frame: number): T {
  const points = pathPoints(layer)
  const index = points.findIndex((point) => point.frame > frame)
  if (index <= 0 || points[index - 1].frame === frame) return layer
  const { x, y } = place(layer, frame)
  const curved = points[index - 1].after !== null || points[index].before !== null
  const added = upsertKeyframe(upsertKeyframe(paired(layer), 'x', frame, roundTo(x)), 'y', frame, roundTo(y))
  return curved ? smoothPath(added, true, frame) : added
}

export function removePathPoint<T extends Layer>(layer: T, frame: number): T {
  const { tracks } = layer.animation
  if (pathPoints(layer).length < 3) return layer
  return { ...layer, animation: { tracks: { ...tracks, x: tracks.x?.filter((key) => key.frame !== frame), y: tracks.y?.filter((key) => key.frame !== frame) } } }
}

/** Where the layer is in every frame from the first point to the last. */
export function pathDots(layer: Layer): (Point & { frame: number })[] {
  const points = pathPoints(layer)
  if (points.length < 2) return []
  const [from, to] = [points[0].frame, points[points.length - 1].frame]
  const step = Math.max(1, Math.ceil((to - from) / 600))
  return Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, index) => ({ frame: from + index * step, ...place(layer, from + index * step) }))
}

/** The path itself, moved by `shift`, as SVG path data. */
export function pathLine(layer: Layer, shift: Point): string {
  const points = pathPoints(layer)
  const at = (x: number, y: number) => `${roundTo(x + shift.x)} ${roundTo(y + shift.y)}`
  return points
    .map((point, index) => {
      if (index === 0) return `M${at(point.x, point.y)}`
      const from = points[index - 1]
      if (from.easing === 'hold') return `M${at(point.x, point.y)}`
      if (!from.after && !point.before) return `L${at(point.x, point.y)}`
      const a = from.after ?? { x: (point.x - from.x) / 3, y: (point.y - from.y) / 3 }
      const b = point.before ?? { x: (from.x - point.x) / 3, y: (from.y - point.y) / 3 }
      return `C${at(from.x + a.x, from.y + a.y)} ${at(point.x + b.x, point.y + b.y)} ${at(point.x, point.y)}`
    })
    .join('')
}

/** Degrees by which a layer that faces its direction is turned. Null while it hasn't got one. */
export function pathDirection(layer: Layer, frame: number): number | null {
  if (!hasPath(layer)) return null
  const points = pathPoints(layer)
  const [first, last] = [points[0].frame, points[points.length - 1].frame]
  const at = clamp(frame, first, last)
  // Where it starts or stops slowly, a wider look is needed to see it move.
  for (const reach of [0.05, 0.5, 2, 8, last - first]) {
    const [a, b] = [place(layer, Math.max(first, at - reach)), place(layer, Math.min(last, at + reach))]
    if (Math.hypot(b.x - a.x, b.y - a.y) > 0.02) return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
  }
  return null
}

export const PATH_PRESETS = [
  { id: 'arc', label: 'Arc' },
  { id: 'wave', label: 'Wave' },
  { id: 'loop', label: 'Loop' },
  { id: 'circle', label: 'Circle' },
  { id: 'zigzag', label: 'Zigzag' },
  { id: 'spiral', label: 'Spiral' },
] as const
export type PathPresetId = (typeof PATH_PRESETS)[number]['id']

const around = (turns: number, count: number, radius: (t: number) => number, start = -90): Point[] =>
  Array.from({ length: count }, (_, index) => {
    const t = index / (count - 1)
    const angle = ((start + 360 * turns * t) * Math.PI) / 180
    return { x: Math.cos(angle) * radius(t), y: Math.sin(angle) * radius(t) }
  })

/** Points of a ready-made path around the middle, in halves of the canvas's shorter side. */
const SHAPES: Record<PathPresetId, Point[]> = {
  arc: [{ x: -0.7, y: 0.3 }, { x: 0, y: -0.35 }, { x: 0.7, y: 0.3 }],
  wave: [0, 1, 2, 3, 4].map((index) => ({ x: -0.72 + index * 0.36, y: index % 2 === 0 ? 0.22 : -0.22 })),
  loop: [{ x: -0.72, y: 0.3 }, { x: 0.1, y: 0.28 }, { x: 0.34, y: -0.08 }, { x: 0, y: -0.36 }, { x: -0.34, y: -0.08 }, { x: -0.1, y: 0.28 }, { x: 0.72, y: 0.3 }],
  circle: around(1, 9, () => 0.5),
  zigzag: [0, 1, 2, 3, 4, 5].map((index) => ({ x: -0.7 + index * 0.28, y: index % 2 === 0 ? 0.25 : -0.25 })),
  spiral: around(2, 17, (t) => 0.6 * (1 - t)),
}

/** Preview of a ready-made path in a box of 100 by 60. */
export function pathPresetPreview(id: PathPresetId): string {
  const layer = withPath({ x: 0, y: 0, animation: { tracks: {} } } as unknown as Layer, SHAPES[id].map(({ x, y }) => ({ x: x * 46, y: y * 46 })), 0, 100, id !== 'zigzag')
  return pathLine(layer, { x: 50, y: 30 })
}

/** Sends a layer along points, evenly fast, in place of the movement it had. */
export function withPath<T extends Layer>(layer: T, points: readonly Point[], from: number, to: number, smooth = true): T {
  if (points.length < 2 || to <= from) return layer
  const lengths = points.map((point, index) => (index === 0 ? 0 : Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y)))
  const total = lengths.reduce((sum, length) => sum + length, 0) || 1
  let travelled = 0
  const tracks = { ...layer.animation.tracks }
  delete tracks.x
  delete tracks.y
  let next: T = { ...layer, animation: { tracks } }
  let last = from - 1
  points.forEach((point, index) => {
    travelled += lengths[index]
    const frame = index === points.length - 1 ? to : Math.max(last + 1, Math.round(from + ((to - from) * travelled) / total))
    if (frame > to || (frame === to && index < points.length - 1)) return
    last = frame
    next = upsertKeyframe(upsertKeyframe(next, 'x', frame, roundTo(point.x)), 'y', frame, roundTo(point.y))
  })
  return smooth ? smoothPath(next, true) : next
}

export function applyPathPreset<T extends Layer>(layer: T, id: PathPresetId, canvas: { width: number; height: number }, from: number, to: number): T {
  const half = Math.min(canvas.width, canvas.height) / 2
  const { x, y } = place(layer, from)
  return withPath(layer, SHAPES[id].map((point) => ({ x: x + point.x * half, y: y + point.y * half })), from, to, id !== 'zigzag')
}

/** Leaves out the points of a drawn line that change it by less than `tolerance`. */
export function simplifyLine<P extends Point>(points: readonly P[], tolerance: number): P[] {
  if (points.length < 3) return [...points]
  const [first, last] = [points[0], points[points.length - 1]]
  const [dx, dy] = [last.x - first.x, last.y - first.y]
  const length = Math.hypot(dx, dy)
  let [far, most] = [0, 0]
  for (let index = 1; index < points.length - 1; index += 1) {
    const { x, y } = points[index]
    const distance = length < 1e-6 ? Math.hypot(x - first.x, y - first.y) : Math.abs(dy * (x - first.x) - dx * (y - first.y)) / length
    if (distance > most) [far, most] = [index, distance]
  }
  if (most <= tolerance) return [first, last]
  return [...simplifyLine(points.slice(0, far + 1), tolerance).slice(0, -1), ...simplifyLine(points.slice(far), tolerance)]
}
