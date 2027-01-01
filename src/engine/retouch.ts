import { clamp, roundTo } from '../utils/math'
import { createId } from '../utils/id'
import { LIMITS } from './types'
import type { Layer, RetouchKind, RetouchPoint, RetouchSpot } from './types'

/**
 * Touching up one place of a photo or video: an oval that smooths, brightens or
 * reshapes what lies in it. In a video it can follow that place, so a face
 * stays retouched while it moves. Places and sizes are shares of the layer's box.
 */

export interface RetouchTool {
  kind: RetouchKind
  name: string
  hint: string
  group: 'skin' | 'shape' | 'detail'
  /** Goes both ways from the middle, with names for both ends. */
  ends?: readonly [less: string, more: string]
  /** What it starts with. */
  amount: number
  /** Width and height, as shares of the picture's shorter side. */
  size: readonly [number, number]
}

export const RETOUCH_TOOLS: readonly RetouchTool[] = [
  { kind: 'smooth', name: 'Smooth', hint: 'Evens out skin in one place', group: 'skin', amount: 60, size: [0.36, 0.46] },
  { kind: 'heal', name: 'Blemish', hint: 'Covers a spot or mark with the skin around it', group: 'skin', amount: 100, size: [0.07, 0.07] },
  { kind: 'light', name: 'Light', hint: 'Brightens a face, or shades it', group: 'skin', ends: ['Darker', 'Lighter'], amount: 35, size: [0.4, 0.5] },
  { kind: 'tone', name: 'Skin tone', hint: 'Warmer or cooler skin', group: 'skin', ends: ['Cooler', 'Warmer'], amount: 30, size: [0.4, 0.5] },
  { kind: 'eyes', name: 'Eyes', hint: 'Clearer, brighter eyes', group: 'skin', amount: 55, size: [0.12, 0.07] },
  { kind: 'teeth', name: 'Teeth', hint: 'Takes the yellow out of a smile', group: 'skin', amount: 60, size: [0.16, 0.08] },
  { kind: 'slim', name: 'Waist and face', hint: 'Narrower or wider, from both sides', group: 'shape', ends: ['Narrower', 'Wider'], amount: -30, size: [0.5, 0.4] },
  { kind: 'size', name: 'Size', hint: 'Makes one part smaller or larger', group: 'shape', ends: ['Smaller', 'Larger'], amount: 25, size: [0.3, 0.3] },
  { kind: 'length', name: 'Length', hint: 'Shorter or longer, such as legs', group: 'shape', ends: ['Shorter', 'Longer'], amount: 25, size: [0.6, 0.7] },
  { kind: 'detail', name: 'Sharpen', hint: 'Brings out detail in one place', group: 'detail', amount: 60, size: [0.3, 0.3] },
  { kind: 'blur', name: 'Hide', hint: 'Blurs a face, a number plate or a screen', group: 'detail', amount: 80, size: [0.3, 0.3] },
]
export const retouchTool = (kind: RetouchKind): RetouchTool => RETOUCH_TOOLS.find((tool) => tool.kind === kind)!
export const goesBothWays = (kind: RetouchKind): boolean => retouchTool(kind).ends !== undefined

/** A new spot in the middle of the picture, a little above, where faces are. */
export function createSpot(kind: RetouchKind, layer: Pick<Layer, 'width' | 'height'>): RetouchSpot {
  const { amount, size } = retouchTool(kind)
  const side = Math.min(layer.width, layer.height)
  return { id: createId(), kind, amount, x: 0.5, y: kind === 'length' ? 0.65 : 0.42, width: (size[0] * side) / layer.width, height: (size[1] * side) / layer.height, rotation: 0 }
}

const share = (value: number, least: number, most: number, fallback: number) => roundTo(clamp(Number.isFinite(value) ? value : fallback, least, most), 5)

export function sanitizeRetouch(spots: readonly RetouchSpot[] | undefined): RetouchSpot[] | undefined {
  if (!spots || spots.length === 0) return undefined
  return spots.slice(0, LIMITS.retouchSpots).map(({ id, kind, x, y, width, height, rotation, amount, path }) => ({
    id,
    kind,
    x: share(x, -0.5, 1.5, 0.5),
    y: share(y, -0.5, 1.5, 0.5),
    width: share(width, 0.005, 3, 0.2),
    height: share(height, 0.005, 3, 0.2),
    rotation: roundTo(clamp(Number.isFinite(rotation) ? rotation : 0, -36_000, 36_000), 2),
    amount: Math.round(clamp(Number.isFinite(amount) ? amount : 0, goesBothWays(kind) ? -100 : 0, 100)),
    ...(path && path.length > 1 ? { path: path.slice(0, LIMITS.retouchPoints) } : {}),
  }))
}

/** Where a spot is at a moment, counted in frames from where the clip's first picture would be. */
export function pathAt(path: readonly RetouchPoint[], at: number): RetouchPoint {
  const [first, last] = [path[0], path[path.length - 1]]
  if (at <= first.at) return first
  if (at >= last.at) return last
  const next = path.findIndex((point) => point.at > at)
  const [a, b] = [path[next - 1], path[next]]
  const part = (at - a.at) / (b.at - a.at)
  return { at, x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part, scale: a.scale + (b.scale - a.scale) * part }
}

export const originOf = (layer: Layer): number => (layer.type === 'video' ? layer.startFrame : layer.inFrame)

/** The spots as they lie at a frame, without their paths. */
export function spotsAtFrame(layer: Layer, frame: number): RetouchSpot[] | undefined {
  return layer.retouch?.map((spot) => {
    if (!spot.path) return spot
    const { path, ...rest } = spot
    const { x, y, scale } = pathAt(path, frame - originOf(layer))
    return { ...rest, x, y, width: spot.width * scale, height: spot.height * scale }
  })
}

/** Moves or resizes a spot as it is seen now; a path goes along as a whole. `shown` is the spot at the current frame. */
export function changeSpot(spot: RetouchSpot, shown: RetouchSpot, change: Partial<Omit<RetouchSpot, 'id' | 'path'>>): RetouchSpot {
  const next = { ...spot, ...change }
  if (!spot.path) return next
  const [dx, dy] = [(change.x ?? shown.x) - shown.x, (change.y ?? shown.y) - shown.y]
  return {
    ...next,
    x: spot.x + dx,
    y: spot.y + dy,
    width: change.width === undefined ? spot.width : spot.width * (change.width / shown.width),
    height: change.height === undefined ? spot.height : spot.height * (change.height / shown.height),
    path: spot.path.map((point) => ({ ...point, x: point.x + dx, y: point.y + dy })),
  }
}

/** Same spots for a clip that became longer or shorter by a change of speed. */
export const retimeSpots = (spots: readonly RetouchSpot[] | undefined, by: number): RetouchSpot[] | undefined => spots?.map((spot) => (spot.path ? { ...spot, path: spot.path.map((point) => ({ ...point, at: point.at * by })) } : spot))
