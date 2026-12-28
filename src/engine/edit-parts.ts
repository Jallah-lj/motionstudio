import type { BezierCurve } from '../utils/bezier'
import { createId } from '../utils/id'
import { clamp } from '../utils/math'
import { upsertKeyframe } from './animation'
import type { Cut } from './edit-styles'
import { build } from './template-parts'
import type { LayerSpec } from './template-parts'
import type { AnimatableProperty, EasingName, ImageLayer, Layer, Project, VideoLayer } from './types'

/** What the shots, overlays and titles of an automatic edit are put together from. */

export type Picture = (ImageLayer | VideoLayer) & {
  /** Middle of the subject, in shares of the picture. Only while laying out, never stored. */
  focus?: { x: number; y: number }
}

export function withoutFocus(layer: Layer): Layer {
  const { focus, ...rest } = layer as Layer & { focus?: unknown }
  return focus === undefined && !('focus' in layer) ? layer : (rest as Layer)
}
export type Canvas = Pick<Project, 'width' | 'height' | 'fps'>
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** One picture between two cuts. */
export interface Shot {
  /** Makes the picture's layer for these frames, with nothing placed yet. */
  picture: (from: number, to: number) => Picture
  /** The picture after it, for pages that show two. */
  next: (from: number, to: number) => Picture
  start: number
  end: number
}

export type Ease = EasingName | BezierCurve
export type Key = [frame: number, value: number, ease?: Ease]
export type Tracks = Partial<Record<Exclude<AnimatableProperty, 'fill'>, Key[]>>

/** Leaves at once and settles gently. */
export const GLIDE: BezierCurve = [0.16, 1, 0.3, 1]
/** Slow, very fast, slow: hides the cut in the movement. */
export const WHIP: BezierCurve = [0.75, 0, 0.18, 1]

/** Adds keyframes. Positions are given as distances from where the layer is. */
export function animate<T extends Layer>(layer: T, tracks: Tracks): T {
  let next = layer
  for (const [property, keys] of Object.entries(tracks) as [AnimatableProperty, Key[]][]) {
    const base = property === 'x' ? layer.x : property === 'y' ? layer.y : 0
    for (const [frame, value, ease = 'linear'] of keys) {
      const curve = Array.isArray(ease)
      next = upsertKeyframe(next, property, frame, base + value, curve ? 'custom' : (ease as EasingName), curve ? (ease as BezierCurve) : undefined)
    }
  }
  return next
}

/** Repeatable, so the same pictures always give the same video. */
export function scatter(index: number, salt: number): number {
  const value = Math.sin((index + 1) * 127.1 + salt * 311.7) * 43_758.5453
  return (value - Math.floor(value)) * 2 - 1
}

/** Covers `box` with the picture and hides what sticks out, so nothing shows when it is moved. */
export function cover(layer: Picture, box: Box, focus = 0.5): Picture {
  const scale = Math.max(box.width / layer.width, box.height / layer.height)
  const width = layer.width * scale
  const height = layer.height * scale
  // With the subject known, it goes to the middle, as far as the picture reaches.
  const share = (middle: number, whole: number, part: number) => (whole - part < 0.5 ? 0.5 : clamp((middle * whole - part / 2) / (whole - part), 0, 1))
  const across = layer.focus ? share(layer.focus.x, width, box.width) : 0.5
  const down = layer.focus ? share(layer.focus.y, height, box.height) : focus
  const left = Math.max(0, ((width - box.width) * across) / width)
  const right = Math.max(0, ((width - box.width) * (1 - across)) / width)
  const above = Math.max(0, ((height - box.height) * down) / height)
  const below = Math.max(0, ((height - box.height) * (1 - down)) / height)
  const crop = left + right + above + below > 0.0005 ? { left, right, top: above, bottom: below, radius: 0 } : null
  return { ...layer, x: box.x - left * width, y: box.y - above * height, width, height, crop }
}

export function contain(layer: Picture, box: Box): Picture {
  const scale = Math.min(box.width / layer.width, box.height / layer.height)
  const width = layer.width * scale
  const height = layer.height * scale
  return { ...layer, x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height }
}

export const PUSH: Partial<Record<Cut, [x: number, y: number]>> = { pushLeft: [1, 0], pushRight: [-1, 0], pushUp: [0, 1], pushDown: [0, -1], whipLeft: [1, 0], whipRight: [-1, 0], whipUp: [0, 1], whipDown: [0, -1] }
export const isWhip = (cut: Cut | null) => cut !== null && cut.startsWith('whip')

export interface Times {
  /** The movement in begins. */
  from: number
  /** It has landed: the beat. */
  land: number
  /** The next picture begins to push it away. */
  leave: number
  to: number
}

export const inFrames = <T extends Layer>(layer: T, inFrame: number, outFrame: number): T => ({ ...layer, inFrame, outFrame })
export const plate = (name: string, box: Box, spec: LayerSpec): Layer => build('rectangle', name, { ...box, ...spec })

/** The part of a layer's box that cropping leaves, in shares of it. */
const shown = ({ crop }: Layer) => ({ left: crop?.left ?? 0, top: crop?.top ?? 0, width: 1 - (crop?.left ?? 0) - (crop?.right ?? 0), height: 1 - (crop?.top ?? 0) - (crop?.bottom ?? 0) })

export type BoxKey = [frame: number, box: Box, ease?: Ease]

/** Makes what is seen of a layer fill one box after another. Boxes may change their proportions, which looks like a card turning. */
export function moveBetween<T extends Layer>(layer: T, keys: readonly BoxKey[]): T {
  const part = shown(layer)
  const tracks: Tracks = { x: [], y: [], width: [], height: [] }
  for (const [frame, box, ease] of keys) {
    const width = Math.max(1, box.width) / part.width
    const height = Math.max(1, box.height) / part.height
    tracks.x!.push([frame, box.x - part.left * width - layer.x, ease])
    tracks.y!.push([frame, box.y - part.top * height - layer.y, ease])
    tracks.width!.push([frame, width, ease])
    tracks.height!.push([frame, height, ease])
  }
  return animate(layer, tracks)
}

/** One of `count` strips of a picture, upright or level, still in its place. */
export function strip(layer: Picture, index: number, count: number, upright: boolean): Picture {
  const part = shown(layer)
  // A hair of overlap, so that no line shows between two strips.
  const spare = 0.6 / (upright ? layer.width : layer.height)
  const from = (upright ? part.left : part.top) + ((upright ? part.width : part.height) * index) / count
  const to = from + (upright ? part.width : part.height) / count + (index < count - 1 ? spare : 0)
  const crop = { left: part.left, right: 1 - part.left - part.width, top: part.top, bottom: 1 - part.top - part.height, radius: 0 }
  const cut = upright ? { ...crop, left: from, right: Math.max(0, 1 - to) } : { ...crop, top: from, bottom: Math.max(0, 1 - to) }
  return { ...layer, id: createId(), name: `${layer.name} (strip)`.slice(0, 120), crop: cut }
}

export const boxAround = (x: number, y: number, width: number, height: number): Box => ({ x: x - width / 2, y: y - height / 2, width, height })
export const shifted = (box: Box, x: number, y: number): Box => ({ ...box, x: box.x + x, y: box.y + y })
export const grown = ({ x, y, width, height }: Box, across: number, down = across): Box => boxAround(x + width / 2, y + height / 2, width * across, height * down)
