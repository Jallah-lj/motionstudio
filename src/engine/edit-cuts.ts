import { createId } from '../utils/id'
import { clamp } from '../utils/math'
import { animate, inFrames, plate, scatter, strip } from './edit-parts'
import type { Canvas, Key, Picture, Times, Tracks } from './edit-parts'
import type { Cut, EditStyle } from './edit-styles'
import { NEUTRAL_ADJUST } from './layer-looks'
import { createShapeLayer } from './project-factory'
import { build } from './template-parts'
import { LIMITS } from './types'
import type { Layer } from './types'

/** Arrivals that need more than moving one layer: strips, openings, doors, echoes and glitches. */

/** They take the picture apart, so every piece would need its own copy of a playing video. */
const IN_PIECES: ReadonlySet<Cut> = new Set(['slices', 'bands', 'echo', 'doors', 'glitch'])
const OPENINGS: Partial<Record<Cut, 'ellipse' | 'diamond' | 'heart'>> = { iris: 'ellipse', diamond: 'diamond', heart: 'heart' }

/** The cut that can really be made between these two pictures. */
export function possibleCut(cut: Cut, before: Picture['type'], after: Picture['type']): Cut {
  return IN_PIECES.has(cut) && (after === 'video' || (cut === 'doors' && before === 'video')) ? 'whipLeft' : cut
}

/** While this is so, the picture itself waits in its place and does not move in. */
export const staysPut = (cut: Cut) => IN_PIECES.has(cut) || cut in OPENINGS || cut === 'wipe'
/** Whether the picture is hidden until its pieces have come together. */
export const comesInPieces = (cut: Cut) => cut === 'slices' || cut === 'bands' || cut === 'echo'

export interface Arrival {
  /** Under the picture. */
  under: Layer[]
  parts: Picture[]
  /** Over the picture. */
  over: Layer[]
}

interface ArrivalContext {
  cut: Cut
  /** The picture's layers: a blurred one behind it when it is shown whole. */
  parts: Picture[]
  /** The same for the picture before, made for the frames of this arrival. */
  before: () => Picture[]
  /** Where the picture stands when it lands, and where the one before stood when it left. */
  tracks: Tracks
  tracksBefore: Tracks
  times: Times
  style: EditStyle
  canvas: Canvas
  index: number
}

/** In layer sizes; enough to clear the canvas also for a wide picture on a tall one. */
const MOST_MASK = LIMITS.maxMaskReach * 0.98
const SWIFT: Key[2] = [0.7, 0, 0.12, 1]
const at = (keys: Key[] | undefined, frame: number, otherwise: number) => keys?.find((key) => key[0] === frame)?.[1] ?? otherwise

export function arrive({ cut, parts, before, tracks, tracksBefore, times, style, canvas, index }: ArrivalContext): Arrival {
  const { from, land } = times
  const { width, height } = canvas
  const far = Math.hypot(width, height)
  const none: Arrival = { under: [], parts, over: [] }
  const scale = at(tracks.scale, land, 1)
  const away = at(tracks.x, land, 0)
  if (cut === 'glitch') return { ...none, over: glitch(parts[parts.length - 1], tracks, land, times.to, canvas, index) }
  if (from >= land) return none
  const length = land - from

  if (cut === 'slices' || cut === 'bands') {
    const upright = cut === 'slices'
    const groupId = createId()
    const pieces = parts.flatMap((part) => {
      // A strip can't be narrower than what cropping allows.
      const seen = upright ? 1 - (part.crop?.left ?? 0) - (part.crop?.right ?? 0) : 1 - (part.crop?.top ?? 0) - (part.crop?.bottom ?? 0)
      const count = clamp(Math.floor(seen / (1.1 * (1 - LIMITS.maxCrop))), 2, 5)
      return Array.from({ length: count }, (_, piece) => {
        const late = Math.floor((length * 0.4 * piece) / (count - 1))
        const early = Math.floor((length * 0.4 * (count - 1 - piece)) / (count - 1))
        const side = (piece + index) % 2 === 0 ? 1 : -1
        const start = from + late
        const travel: Key[] = [[start, side * (upright ? height : width) * scale * 1.02, SWIFT], [land - early, 0]]
        const still: Key[] = [[start, 0]]
        const moved = animate({ ...strip(part, piece, count, upright), scale, x: part.x + away, motionBlur: 35, groupId } as Picture, upright ? { x: still, y: travel } : { x: travel, y: still })
        return inFrames(moved, start, land)
      })
    })
    return { ...none, under: pieces }
  }

  if (cut === 'echo') {
    const groupId = createId()
    const pieces = [0, 1, 2].flatMap((copy) =>
      parts.map((part) => {
        const start = from + Math.floor(length * 0.16 * copy)
        const grow: Key[] = [[start, 0.04, [0.6, 0, 0.1, 1]], [Math.max(start + 1, land - Math.floor(length * 0.16 * (2 - copy))), scale]]
        return inFrames(animate({ ...part, id: createId(), name: `${part.name} (echo)`.slice(0, 120), groupId, x: part.x + away, strokeColor: copy === 1 ? style.accent : '#ffffff', strokeWidth: Math.min(width, height) * 0.012 }, { scale: grow }), start, land)
      }),
    )
    return { ...none, under: pieces }
  }

  if (cut === 'doors') {
    const upright = index % 2 === 0
    const groupId = createId()
    const leftScale = at(tracksBefore.scale, from, 1)
    const leftAway = at(tracksBefore.x, from, 0)
    const halves = before().flatMap((part) =>
      [0, 1].map((side) => {
        const travel: Key[] = [[from, 0, SWIFT], [land, (side === 0 ? -1 : 1) * (upright ? width : height) * 0.56 * leftScale]]
        const moved = animate({ ...strip(part, side, 2, upright), scale: leftScale, x: part.x + leftAway, groupId, shadow: { color: '#000000', blur: Math.min(width, height) * 0.06, offsetX: 0, offsetY: 0 } } as Picture, upright ? { x: travel } : { y: travel })
        return inFrames(moved, from, land)
      }),
    )
    return { ...none, over: halves }
  }

  const opening = OPENINGS[cut]
  if (opening) {
    // Large enough to clear the corners of the canvas.
    const size = opening === 'ellipse' ? far * 1.04 : opening === 'diamond' ? (width + height) * 1.04 : far * 2.3
    const open = parts.map((part) => {
      const crop = part.crop ?? { left: 0, right: 0, top: 0, bottom: 0 }
      const mask = { shape: opening, x: (1 + crop.left - crop.right) / 2, y: (1 + crop.top - crop.bottom) / 2, width: 0.01, height: 0.01, rotation: 0, feather: 0, round: 0, invert: false }
      return animate({ ...part, mask }, { maskWidth: [[from, 0.01, 'easeInOut'], [land, Math.min(MOST_MASK, size / part.width)]], maskHeight: [[from, 0.01, 'easeInOut'], [land, Math.min(MOST_MASK, size / part.height)]] })
    })
    const name = 'Opening'
    const spec = { x: (width - size) / 2, y: (height - size) / 2, width: size, height: size, fill: style.accent }
    const ahead = opening === 'ellipse' ? build('circle', name, spec) : createShapeLayer(opening, { name, ...spec })
    return { ...none, under: [inFrames(animate(ahead, { scale: [[from, 0.02, 'easeInOut'], [Math.max(from + 1, land - 3), scale]] }), from, land)], parts: open }
  }

  if (cut === 'wipe') {
    const side = index % 2 === 0 ? 1 : -1
    const slant = 16
    const cos = Math.cos((slant * Math.PI) / 180)
    const size = far * 2.4
    const half = (far * 0.52) / cos
    const wiped = parts.map((part) => {
      const crop = part.crop ?? { left: 0, right: 0, top: 0, bottom: 0 }
      const middle = (1 + crop.left - crop.right) / 2
      const edge = (place: number) => middle + (side * (place - size / 2 / cos)) / part.width
      const mask = { shape: 'rectangle' as const, x: middle, y: (1 + crop.top - crop.bottom) / 2, width: Math.min(MOST_MASK, size / part.width), height: Math.min(MOST_MASK, size / part.height), rotation: slant, feather: 0, round: 0, invert: false }
      return animate({ ...part, mask }, { maskX: [[from, edge(-half), SWIFT], [land, edge(half)]] })
    })
    const bars = [style.accent, style.textColor].map((fill, bar) => {
      const wide = width * [0.16, 0.05][bar]
      const lead = width * [0.05, 0.2][bar]
      const middle = (place: number) => side * (place * scale + lead) - wide / 2 + width / 2
      const start = middle(-half)
      return inFrames(animate(plate('Wipe', { x: start, y: height / 2 - far * 0.8, width: wide, height: far * 1.6 }, { fill, rotation: slant, motionBlur: 30 }), { x: [[from, 0, SWIFT], [land, middle(half) - start]] }), from, land)
    })
    return { under: [], parts: wiped, over: bars }
  }
  return none
}

/** Copies that hold only one colour of light, drawn apart for a moment. */
export function splitColours(part: Picture, tracks: Tracks, land: number, to: number, reach: number, frames = 8): Layer[] {
  if (part.type === 'video') return []
  const end = Math.min(to, land + frames)
  if (end - land < 3) return []
  const off: [number, number][] = [[0, 0], [1, 0]]
  const only = [{ green: off, blue: off }, { red: off, green: off }]
  const groupId = createId()
  return only.map((curves, copy) => {
    const ghost: Picture = {
      ...part, id: createId(), name: 'Colour split', groupId, mask: undefined, motionBlur: undefined, x: part.x + (copy === 0 ? -reach : reach),
      adjust: { ...(part.adjust ?? NEUTRAL_ADJUST), grain: 0, grade: { curves } }, blend: { side: 'around', amount: 0, color: null, mode: 'screen' },
    }
    return inFrames(animate(ghost, { ...tracks, opacity: [[land, 0.95, 'easeIn'], [end - 1, 0]] }), land, end)
  })
}

function glitch(part: Picture, tracks: Tracks, land: number, to: number, canvas: Canvas, index: number): Layer[] {
  const end = Math.min(to, land + 9)
  if (part.type === 'video' || end - land < 3) return []
  const groupId = createId()
  const bands = [0, 1, 2, 3].map((band) => {
    const piece = strip(part, (index * 3 + band * 3 + 1) % 9, 9, false)
    const x: Key[] = []
    for (let frame = land; frame < end; frame += 2) x.push([frame, at(tracks.x, land, 0) + scatter(index * 7 + band, frame - land + 20) * canvas.width * 0.16 * (1 - (frame - land) / 10), 'hold'])
    return inFrames(animate({ ...piece, name: 'Glitch', groupId } as Picture, { ...tracks, x }), land, end)
  })
  return [...splitColours(part, tracks, land, to, canvas.width * 0.03, 10), ...bands]
}
