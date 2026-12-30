import { createId } from '../utils/id'
import { clamp } from '../utils/math'
import { resolveLayerAtFrame, sampleTrack } from './animation'
import { captionBoxHeight, cropBox, NEUTRAL_ADJUST } from './layer-looks'
import { sortByZIndex } from './layer-operations'
import { resizeTransitions } from './layer-transitions'
import { LIMITS } from './types'
import type { ImageLayer, KeyframeTracks, Layer, Project, Scene, TextLayer, VideoLayer } from './types'

/**
 * Turns a finished project into another shape, such as a landscape video into a Reel.
 *
 * - Pictures that fill the canvas fill the new one (or are shown whole on a blurred copy).
 * - Bars, shades and transitions that span the canvas are stretched with it.
 * - Everything else is moved in clusters: things that touch, such as a name on its bar,
 *   stay together and are only made larger or smaller as one.
 *
 * Animations are moved along with their layer, so nothing has to be redone.
 */

export const OUTPUT_SIZES = [
  { id: 'reel', name: 'Reel', hint: 'Reels, TikTok, Shorts, stories', width: 1080, height: 1920 },
  { id: 'portrait', name: 'Portrait', hint: 'Facebook and Instagram feed', width: 1080, height: 1350 },
  { id: 'square', name: 'Square', hint: 'Any feed, WhatsApp', width: 1080, height: 1080 },
  { id: 'wide', name: 'Wide', hint: 'YouTube, TV, projector', width: 1920, height: 1080 },
] as const
export type OutputSize = (typeof OUTPUT_SIZES)[number]

export type PictureFit = 'fill' | 'whole'

interface Size {
  width: number
  height: number
}

interface Box extends Size {
  x: number
  y: number
}

/** A layer with where it is once its entrance is over and before its exit starts. */
interface Placed {
  layer: Layer
  /** What is seen of it, in canvas pixels. */
  box: Box
  from: number
  to: number
}

const MARGIN = 0.03
/** Counts as filling the canvas from this share on. */
const FULL = 0.95

function place(layer: Layer, durationFrames: number): Placed {
  const to = Math.min(layer.outFrame ?? durationFrames, durationFrames)
  const rest = resolveLayerAtFrame(layer, Math.floor((layer.inFrame + Math.max(layer.inFrame, to - 1)) / 2))
  const seen = cropBox(rest.crop, rest.width, rest.height)
  const centre = { x: rest.x + rest.width / 2, y: rest.y + rest.height / 2 }
  const width = seen.width * rest.scale
  const height = seen.height * rest.scale
  const middle = { x: centre.x + (rest.x + seen.x + seen.width / 2 - centre.x) * rest.scale, y: centre.y + (rest.y + seen.y + seen.height / 2 - centre.y) * rest.scale }
  return { layer, box: { x: middle.x - width / 2, y: middle.y - height / 2, width, height }, from: layer.inFrame, to }
}

function mapTracks(layer: Layer, map: Partial<Record<keyof KeyframeTracks, (value: number, frame: number) => number>>): KeyframeTracks {
  return Object.fromEntries(
    Object.entries(layer.animation.tracks).map(([property, track]) => {
      const change = map[property as keyof KeyframeTracks]
      return [property, change
          ? track?.map((key) => {
              const value = change(key.value, key.frame)
              const bent = (reach: number | undefined) => (reach === undefined ? undefined : change(key.value + reach, key.frame) - value)
              return { ...key, value, ...(key.bendIn === undefined ? {} : { bendIn: bent(key.bendIn) }), ...(key.bendOut === undefined ? {} : { bendOut: bent(key.bendOut) }) }
            })
          : track]
    }),
  )
}

const sizeAt = (layer: Layer, side: 'width' | 'height', frame: number) => sampleTrack(layer.animation.tracks[side], frame) ?? layer[side]

/** Moves what is seen of a layer into `target`, which has the same shape as its box, and scales everything about it. */
function moveTo({ layer, box }: Placed, target: Box, from: Size, to: Size, covers = false): Layer {
  const k = target.width / box.width
  const along = (axis: 'x' | 'y', side: 'width' | 'height') => (value: number, frame: number) => {
    const size = sizeAt(layer, side, frame)
    // Something waiting just outside the canvas waits just outside the new one.
    if (value + size <= 0) return (value + size) * k - size * k
    if (value >= from[side]) return to[side] + (value - from[side]) * k
    const next = target[axis] + (value - box[axis]) * k
    // A picture that covered the canvas while moving still does.
    if (covers && value <= 0 && value + size >= from[side]) return clamp(next, to[side] - size * k, 0)
    return next
  }
  const x = along('x', 'width')
  const y = along('y', 'height')
  const scale = (value: number) => value * k
  const moved = {
    ...layer,
    x: x(layer.x, layer.inFrame),
    y: y(layer.y, layer.inFrame),
    width: Math.max(1, layer.width * k),
    height: Math.max(1, layer.height * k),
    strokeWidth: layer.strokeWidth * k,
    ...(layer.fire ? { fire: { ...layer.fire, height: clamp(layer.fire.height * k, 1, LIMITS.maxFireHeight) } } : {}),
    ...(layer.solid ? { solid: { ...layer.solid, depth: clamp(layer.solid.depth * k, 1, LIMITS.maxSolidDepth), edge: clamp(layer.solid.edge * k, 0, LIMITS.maxSolidDepth / 4) } } : {}),
    ...(layer.tiltAround ? { tiltAround: { x: layer.tiltAround.x * k, y: layer.tiltAround.y * k } } : {}),
    shadow: layer.shadow && { ...layer.shadow, blur: layer.shadow.blur * k, offsetX: layer.shadow.offsetX * k, offsetY: layer.shadow.offsetY * k },
    animation: { tracks: mapTracks(layer, { x, y, width: scale, height: scale }) },
  } as Layer
  if (moved.type === 'text') return { ...moved, fontSize: moved.fontSize * k }
  if (moved.type === 'rectangle') return { ...moved, cornerRadius: moved.cornerRadius * k }
  return moved
}

function stretch(layer: Layer, from: Size, to: Size): Layer {
  const sx = to.width / from.width
  const sy = to.height / from.height
  const horizontal = (value: number) => value * sx
  const vertical = (value: number) => value * sy
  return {
    ...layer,
    x: layer.x * sx,
    y: layer.y * sy,
    width: Math.max(1, layer.width * sx),
    height: Math.max(1, layer.height * sy),
    animation: { tracks: mapTracks(layer, { x: horizontal, width: horizontal, y: vertical, height: vertical }) },
  }
}

function captionsTo(layer: TextLayer, from: Size, to: Size): TextLayer {
  const fontSize = (layer.fontSize * Math.min(to.width, to.height)) / Math.min(from.width, from.height)
  const height = captionBoxHeight(fontSize)
  const sx = to.width / from.width
  const bottom = ((layer.y + layer.height) * to.height) / from.height
  return { ...layer, x: layer.x * sx, width: layer.width * sx, fontSize, height, y: bottom - height, strokeWidth: (layer.strokeWidth * fontSize) / layer.fontSize }
}

type Picture = ImageLayer | VideoLayer

function fill(item: Placed, from: Size, to: Size): Layer {
  const { box } = item
  const zoom = clamp(Math.min(box.width / from.width, box.height / from.height), 1, 1.5)
  const k = Math.max(to.width / box.width, to.height / box.height) * zoom
  /** Keeps showing the same part; where nothing was hidden before, a little above the middle, where faces are. */
  const start = (position: number, size: number, canvas: number, next: number, middle: number) => {
    const hidden = size - canvas
    return -(hidden > canvas * 0.02 ? clamp(-position / hidden, 0, 1) : middle) * (size * k - next)
  }
  return moveTo(item, { x: start(box.x, box.width, from.width, to.width, 0.5), y: start(box.y, box.height, from.height, to.height, 0.4), width: box.width * k, height: box.height * k }, from, to, true)
}

function whole(item: Placed, from: Size, to: Size): Layer {
  const { box } = item
  const k = Math.min(to.width / box.width, to.height / box.height)
  return moveTo(item, { x: (to.width - box.width * k) / 2, y: (to.height - box.height * k) / 2, width: box.width * k, height: box.height * k }, from, to)
}

/** The same picture behind itself, filling the canvas, blurred and darker. */
export function backdropOf(layer: Picture): Picture {
  const copy = { ...layer, id: createId(), name: `${layer.name} (backdrop)`.slice(0, 120), groupId: null, adjust: { ...(layer.adjust ?? NEUTRAL_ADJUST), blur: 60, brightness: -35 } }
  return copy.type === 'video' ? { ...copy, muted: true } : copy
}

const touches = (a: Box, b: Box, gap: number) => a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap
const together = (a: Placed, b: Placed) => a.from < b.to && b.from < a.to

function union(items: readonly Placed[]): Box {
  const x = Math.min(...items.map(({ box }) => box.x))
  const y = Math.min(...items.map(({ box }) => box.y))
  return { x, y, width: Math.max(...items.map(({ box }) => box.x + box.width)) - x, height: Math.max(...items.map(({ box }) => box.y + box.height)) - y }
}

function clusters(items: readonly Placed[], gap: number): Placed[][] {
  const groups: Placed[][] = []
  for (const item of items) {
    const joined = groups.filter((group) => group.some((other) => (item.layer.groupId !== null && other.layer.groupId === item.layer.groupId) || (together(item, other) && touches(item.box, other.box, gap))))
    for (const group of joined) groups.splice(groups.indexOf(group), 1)
    groups.push([...joined.flat(), item])
  }
  return groups
}

function moveClusters(items: readonly Placed[], from: Size, to: Size): Map<string, Layer> {
  const groups = clusters(items, Math.min(from.width, from.height) * MARGIN).map((members) => ({ members, box: union(members) }))
  const sx = to.width / from.width
  const sy = to.height / from.height
  const smallest = Math.min(sx, sy)
  const targets = (largest: number) =>
    groups.map(({ box }) => {
      const room = 1 - 2 * MARGIN
      const k = Math.min(largest, Math.max(box.width / from.width, box.height / from.height) > 1 ? largest : Infinity, (to.width * room) / box.width, (to.height * room) / box.height)
      const width = box.width * k
      const height = box.height * k
      const inside = (centre: number, size: number, canvas: number) => clamp(centre - size / 2, canvas * MARGIN, Math.max(canvas * MARGIN, canvas * (1 - MARGIN) - size))
      return { x: inside((box.x + box.width / 2) * sx, width, to.width), y: inside((box.y + box.height / 2) * sy, height, to.height), width, height }
    })
  const collide = (boxes: Box[]) => boxes.some((box, i) => boxes.some((other, j) => j > i && touches(box, other, 0) && groups[i].members.some((a) => groups[j].members.some((b) => together(a, b)))))
  // As large as the new shape allows without anything running into something else.
  let largest = Math.sqrt(sx * sy)
  let result = targets(largest)
  while (largest > smallest && collide(result)) {
    largest = Math.max(smallest, largest * 0.94)
    result = targets(largest)
  }
  const moved = new Map<string, Layer>()
  groups.forEach(({ members, box }, index) => {
    const target = result[index]
    const k = target.width / box.width
    for (const item of members) {
      moved.set(item.layer.id, moveTo(item, { x: target.x + (item.box.x - box.x) * k, y: target.y + (item.box.y - box.y) * k, width: item.box.width * k, height: item.box.height * k }, from, to))
    }
  })
  return moved
}

export function resizeScene(scene: Scene, from: Size, to: Size, fit: PictureFit): Scene {
  const items = sortByZIndex(scene.layers).map((layer) => place(layer, scene.durationFrames))
  const done = new Map<string, Layer[]>()
  const loose: Placed[] = []
  for (const item of items) {
    const { layer, box } = item
    const wide = box.width >= from.width * FULL
    const high = box.height >= from.height * FULL
    const outside = box.x < -from.width * 0.02 || box.y < -from.height * 0.02 || box.x + box.width > from.width * 1.02 || box.y + box.height > from.height * 1.02
    if (layer.type === 'text' && layer.captions) done.set(layer.id, [captionsTo(layer, from, to)])
    else if (layer.type === 'image' || layer.type === 'video') {
      const backdrop = wide && high && (layer.adjust?.blur ?? 0) > 0
      if (wide && high && (fit === 'fill' || backdrop)) done.set(layer.id, [fill(item, from, to)])
      else if (wide && high) done.set(layer.id, [fill({ ...item, layer: backdropOf(layer) }, from, to), whole(item, from, to)])
      else if (wide || high) done.set(layer.id, [whole(item, from, to)])
      else loose.push(item)
    } else if (layer.type === 'rectangle' && layer.rotation === 0 && (wide || high)) done.set(layer.id, [stretch(layer, from, to)])
    else if (outside) {
      // Decoration that runs off the canvas, and circles that cover it.
      const covers = wide && high
      const k = covers ? Math.hypot(to.width, to.height) / Math.hypot(from.width, from.height) : Math.sqrt((to.width * to.height) / (from.width * from.height))
      const centre = { x: ((box.x + box.width / 2) * to.width) / from.width, y: ((box.y + box.height / 2) * to.height) / from.height }
      done.set(layer.id, [moveTo(item, { x: centre.x - (box.width * k) / 2, y: centre.y - (box.height * k) / 2, width: box.width * k, height: box.height * k }, from, to)])
    } else loose.push(item)
  }
  const moved = moveClusters(loose, from, to)
  const layers = items.flatMap(({ layer }) => done.get(layer.id) ?? [moved.get(layer.id) ?? layer]).map((layer, zIndex) => ({ ...resizeTransitions(layer, to.width / from.width, to.height / from.height), zIndex }))
  return { ...scene, layers }
}

/** A new project of another size; the original is not touched. */
export function resizeProject(project: Project, size: OutputSize, fit: PictureFit): Project {
  const to = { width: size.width, height: size.height }
  const now = new Date().toISOString()
  return {
    ...project,
    ...to,
    id: createId(),
    name: `${project.name.slice(0, 100)} (${size.name})`,
    createdAt: now,
    updatedAt: now,
    scenes: project.scenes.map((scene) => ({ ...resizeScene(scene, project, to, fit), id: createId() })),
  }
}
