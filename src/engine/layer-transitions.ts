import { pathDirection } from './motion-path'
import { cubicBezier } from '../utils/bezier'
import { clamp } from '../utils/math'
import { resolveLayerAtFrame } from './animation'
import { cropBox } from './layer-looks'
import { isPro, proTransition } from './pro-transitions'
import { LIMITS } from './types'
import type { ProTransitionId } from './pro-transitions'
import type { HiddenState, Layer, LayerTransition, TransitionCurve, TransitionKind } from './types'

/**
 * How a layer arrives and leaves. A transition is a setting on the layer, not
 * keyframes: it is laid over whatever the keyframes say while the frame is
 * drawn, so removing it gives back exactly what was there before.
 *
 * Everything is measured from the hidden end: `presence` goes from 0 (hidden)
 * to 1 (in place). An entrance runs it forwards and an exit backwards, which
 * makes entrances slow down as they land and exits gather speed as they go.
 *
 * The canvas, previews, the share page and every export draw layers through
 * `layerOnCanvas`. Editing uses `resolveLayerAtFrame`, which leaves transitions out.
 */

export type TransitionSide = 'enter' | 'exit'

export type BasicTransition = Exclude<TransitionKind, ProTransitionId>

export const LAYER_TRANSITIONS: readonly { id: BasicTransition; label: string }[] = [
  { id: 'fade', label: 'Fade' },
  { id: 'crossfade', label: 'Crossfade' },
  { id: 'slideLeft', label: 'Slide left' },
  { id: 'slideRight', label: 'Slide right' },
  { id: 'slideUp', label: 'Slide up' },
  { id: 'slideDown', label: 'Slide down' },
  { id: 'zoomIn', label: 'Zoom in' },
  { id: 'zoomOut', label: 'Zoom out' },
  { id: 'scale', label: 'Scale' },
  { id: 'rotate', label: 'Rotate' },
]

export const CURVE_LABELS: Record<TransitionCurve, string> = { smooth: 'Smooth', gentle: 'Gentle', snappy: 'Snappy', spring: 'Spring', even: 'Even' }

export const TRANSITION_SECONDS = { min: 0.1, max: 3 }

const CURVES: Record<TransitionCurve, (t: number) => number> = {
  smooth: (t) => cubicBezier([0.22, 1, 0.36, 1], t),
  gentle: (t) => cubicBezier([0.65, 0, 0.35, 1], t),
  snappy: (t) => cubicBezier([0.16, 1, 0.3, 1], t),
  // A damped spring that has come to rest exactly at the end. It passes its goal by about 5%.
  spring: (t) => 1 - Math.exp(-5 * t) * Math.cos(1.8 * Math.PI * t) * (1 - t),
  even: (t) => t,
}

/** With movement, the fade is over early so that the movement can be seen. */
const FADE_SHARE = 0.6

const isStill = ({ x, y, scale, rotation }: HiddenState) => x === 0 && y === 0 && scale === 1 && rotation === 0

/** Share of the way from hidden to in place, for movement and for opacity. */
export function presence(transition: LayerTransition, progress: number): { move: number; fade: number } {
  const t = clamp(progress, 0, 1)
  const faded = isStill(transition.state) ? t : Math.min(1, t / FADE_SHARE)
  // Opacity eases at both ends: a fade that starts or stops at full speed looks like a jump.
  return { move: CURVES[transition.curve](t), fade: (1 - Math.cos(Math.PI * faded)) / 2 }
}

export function layerEnd(layer: Pick<Layer, 'outFrame'>, durationFrames: number): number {
  return Math.min(layer.outFrame ?? durationFrames, durationFrames)
}

/** Lengths in frames. If both don't fit in the layer's time on screen, they share it. */
export function transitionLengths(layer: Layer, durationFrames: number): { enter: number; exit: number } {
  const enter = layer.enter?.frames ?? 0
  const exit = layer.exit?.frames ?? 0
  const span = Math.max(1, layerEnd(layer, durationFrames) - layer.inFrame)
  const fit = Math.min(1, span / Math.max(1, enter + exit))
  return { enter: enter * fit, exit: exit * fit }
}

function mixScale(from: number, share: number): number {
  // Zooming by equal factors looks even; by equal amounts it seems to slow down or speed up. Zero has no factor.
  return from >= 0.1 ? from ** (1 - share) : from + (1 - from) * share
}

function apply<T extends Layer>(layer: T, transition: LayerTransition, progress: number): T {
  // Drawn by the graphics card, over the layer as it is.
  if (isPro(transition.kind)) return layer
  const { state } = transition
  const { move, fade } = presence(transition, progress)
  const away = 1 - move
  const scale = layer.scale * mixScale(state.scale, move)
  const rotation = layer.rotation + state.rotation * away
  let x = layer.x + state.x * away
  let y = layer.y + state.y * away
  if (layer.pivot === 'topLeft' && (scale !== layer.scale || rotation !== layer.rotation)) {
    // Older layers turn around their corner, but a transition always happens around the middle.
    const middle = (degrees: number, factor: number) => {
      const turn = (degrees * Math.PI) / 180
      const [w, h] = [(layer.width / 2) * factor, (layer.height / 2) * factor]
      return { x: w * Math.cos(turn) - h * Math.sin(turn), y: w * Math.sin(turn) + h * Math.cos(turn) }
    }
    const before = middle(layer.rotation, layer.scale)
    const after = middle(rotation, scale)
    x += before.x - after.x
    y += before.y - after.y
  }
  return {
    ...layer,
    x,
    y,
    rotation,
    scale: clamp(scale, LIMITS.minScale, LIMITS.maxScale),
    // Too small to draw must not leave a dot behind.
    opacity: scale < LIMITS.minScale ? 0 : clamp(layer.opacity * (state.opacity + (1 - state.opacity) * fade), 0, 1),
  }
}

/** Turned to face the way it is going. Only how it is drawn; its own rotation stays what it was set to. */
function withPathTurn<T extends Layer>(layer: T, frame: number): T {
  const turn = pathDirection(layer, frame)
  return turn === null ? layer : { ...layer, rotation: layer.rotation + turn }
}

/** Lays the layer's transitions over a layer already resolved for `frame`. */
export function withTransitions<T extends Layer>(source: T, frame: number, durationFrames: number): T {
  // Text that moves letter by letter needs to know how long it has been there.
  const turned = source.followPath ? withPathTurn(source, frame) : source
  const resolved = turned.type === 'text' && turned.motion ? { ...turned, played: { since: frame - source.inFrame, left: turned.motion.leave ? layerEnd(source, durationFrames) - frame : null } } : turned
  const { enter, exit } = resolved
  if (!enter && !exit) return resolved
  const lengths = transitionLengths(resolved, durationFrames)
  let layer = resolved
  if (enter && frame < layer.inFrame + lengths.enter) layer = apply(layer, enter, (frame - layer.inFrame) / lengths.enter)
  const end = layerEnd(layer, durationFrames)
  if (exit && frame > end - lengths.exit) layer = apply(layer, exit, (end - frame) / lengths.exit)
  return layer
}

/** The pro transition a layer is in at `frame`. `now` goes from the old picture (0) to the new one (1), alike for both clips. */
export function proCutAt(layer: Layer, frame: number, durationFrames: number): { transition: LayerTransition; kind: ProTransitionId; now: number; arriving: boolean } | null {
  const { enter, exit } = layer
  if (!(enter && isPro(enter.kind)) && !(exit && isPro(exit.kind))) return null
  const lengths = transitionLengths(layer, durationFrames)
  if (enter && isPro(enter.kind) && frame < layer.inFrame + lengths.enter) return { transition: enter, kind: enter.kind, now: clamp(CURVES[enter.curve]((frame - layer.inFrame) / lengths.enter), 0, 1), arriving: true }
  const start = layerEnd(layer, durationFrames) - lengths.exit
  if (exit && isPro(exit.kind) && frame > start) return { transition: exit, kind: exit.kind, now: clamp(CURVES[exit.curve]((frame - start) / lengths.exit), 0, 1), arriving: false }
  return null
}

/** The layer as it is drawn at `frame`: its keyframes and, on top, its transitions. */
export function layerOnCanvas<T extends Layer>(layer: T, frame: number, durationFrames: number): T {
  return withTransitions(resolveLayerAtFrame(layer, frame), frame, durationFrames)
}

// ---- Making transitions ----

export interface TransitionStage {
  width: number
  height: number
  fps: number
  durationFrames: number
}

const REST: HiddenState = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 0 }

/** What a layer covers at a frame, or null when it is turned and its edges are not straight. */
function boxAt(layer: Layer, frame: number) {
  const at = resolveLayerAtFrame(layer, frame)
  if (at.rotation % 360 !== 0) return null
  const seen = cropBox(at.crop, at.width, at.height)
  const about = at.pivot === 'center' ? { x: at.width / 2, y: at.height / 2 } : { x: 0, y: 0 }
  return {
    left: at.x + about.x + (seen.x - about.x) * at.scale,
    top: at.y + about.y + (seen.y - about.y) * at.scale,
    right: at.x + about.x + (seen.x + seen.width - about.x) * at.scale,
    bottom: at.y + about.y + (seen.y + seen.height - about.y) * at.scale,
  }
}

type Box = NonNullable<ReturnType<typeof boxAt>>
const contains = (outer: Box, inner: Box, slack: number) => outer.left <= inner.left + slack && outer.top <= inner.top + slack && outer.right >= inner.right - slack && outer.bottom >= inner.bottom - slack

/** Whether a photo or video fills the canvas, which makes it a scene rather than an object. */
export function coversCanvas(layer: Layer, stage: Pick<TransitionStage, 'width' | 'height'>, frame = layer.inFrame): boolean {
  if (layer.type !== 'image' && layer.type !== 'video') return false
  const box = boxAt(layer, frame)
  return box !== null && contains(box, { left: 0, top: 0, right: stage.width, bottom: stage.height }, Math.max(stage.width, stage.height) * 0.02)
}

/** A transition with settings that suit an object, or a picture that fills the canvas. */
export function createLayerTransition(kind: TransitionKind, side: TransitionSide, stage: Pick<TransitionStage, 'width' | 'height' | 'fps'>, covers = false): LayerTransition {
  // It starts and ends slowly, so that the old picture leaves and the new one lands softly.
  if (isPro(kind)) return { kind, frames: Math.max(2, Math.round(proTransition(kind).seconds * stage.fps)), curve: 'gentle', state: { ...REST, opacity: 1 }, overlap: 0 }
  const entering = side === 'enter'
  const slide = (x: number, y: number): HiddenState => {
    // Objects drift into place while they fade; whole pictures push in from the edge.
    const reach = covers ? 1 : 0.18
    const sign = entering ? -1 : 1
    return { ...REST, x: Math.round(x * sign * reach * stage.width) || 0, y: Math.round(y * sign * reach * stage.height) || 0, opacity: covers ? 1 : 0 }
  }
  const small = covers ? 0.8 : 0.6
  const large = covers ? 1.3 : 1.5
  const states: Record<BasicTransition, HiddenState> = {
    fade: REST,
    crossfade: REST,
    slideLeft: slide(-1, 0),
    slideRight: slide(1, 0),
    slideUp: slide(0, -1),
    slideDown: slide(0, 1),
    // Named for the way it moves: zooming in grows, whether it arrives or leaves.
    zoomIn: { ...REST, scale: entering ? small : large },
    zoomOut: { ...REST, scale: entering ? large : small },
    scale: { ...REST, scale: 0, opacity: 1 },
    // A turned picture is enlarged enough that its corners stay outside the canvas.
    rotate: covers ? { ...REST, rotation: entering ? -8 : 8, scale: 1.35 } : { ...REST, rotation: entering ? -90 : 90, scale: 0.6 },
  }
  const curve: TransitionCurve = kind === 'scale' ? 'spring' : covers && kind.startsWith('slide') ? 'gentle' : 'smooth'
  return { kind, frames: Math.max(1, Math.round(0.6 * stage.fps)), curve, state: states[kind], overlap: 0 }
}

export function sanitizeTransition(transition: LayerTransition): LayerTransition {
  const number = (value: number, fallback: number, min: number, max: number) => clamp(Number.isFinite(value) ? value : fallback, min, max)
  const { state } = transition
  return {
    ...transition,
    frames: Math.round(number(transition.frames, 1, 1, LIMITS.maxDurationFrames)),
    overlap: Math.round(number(transition.overlap, 0, 0, LIMITS.maxDurationFrames)),
    state: {
      x: number(state.x, 0, -LIMITS.maxCoordinate, LIMITS.maxCoordinate),
      y: number(state.y, 0, -LIMITS.maxCoordinate, LIMITS.maxCoordinate),
      scale: number(state.scale, 1, 0, LIMITS.maxTransitionScale),
      rotation: number(state.rotation, 0, -LIMITS.maxTransitionTurn, LIMITS.maxTransitionTurn),
      opacity: number(state.opacity, 0, 0, 1),
    },
  }
}

/** The same movement seen from the other clip: what arrives from the right leaves to the left. */
function mirrored(transition: LayerTransition): LayerTransition {
  const { x, y, scale, rotation, opacity } = transition.state
  return { ...transition, state: { x: -x || 0, y: -y || 0, rotation: -rotation || 0, scale: transition.kind !== 'scale' && scale >= 0.1 ? 1 / scale : scale, opacity } }
}

// ---- Between two clips ----

/**
 * Where one clip follows another, the earlier one stays on a little longer so
 * that there is a picture under the transition instead of an empty canvas. The
 * upper clip moves; `overlap` remembers how many frames the earlier one got, so
 * they can be taken away again.
 */
export interface Join {
  early: Layer
  late: Layer
  /** The layer that holds the transition, and on which side. */
  owner: Layer
  side: TransitionSide
  transition: LayerTransition
}

/** Largest gap between two clips that still counts as one following the other. */
const GAP_SECONDS = 0.25

/** The join on this side of a layer, if there is one. */
export function joinOf(layers: readonly Layer[], layer: Layer, side: TransitionSide): Join | null {
  const matches = (early: Layer, late: Layer): Join | null => {
    for (const [owner, at] of [[late, 'enter'], [early, 'exit']] as const) {
      const transition = owner[at]
      if (transition && transition.overlap > 0 && early.outFrame === late.inFrame + transition.frames) return { early, late, owner, side: at, transition }
    }
    return null
  }
  for (const other of layers) {
    if (other.id === layer.id) continue
    const join = side === 'enter' ? matches(other, layer) : matches(layer, other)
    if (join) return join
  }
  return null
}

/** The clip that ends where this one starts (or starts where it ends) and can be blended with it. */
export function neighbourOf(layers: readonly Layer[], layer: Layer, side: TransitionSide, fps: number): Layer | null {
  const joined = joinOf(layers, layer, side)
  if (joined) return side === 'enter' ? joined.early : joined.late
  const media = (candidate: Layer) => candidate.type === 'image' || candidate.type === 'video'
  const gap = Math.round(GAP_SECONDS * fps)
  const candidates = layers.filter((other) => {
    if (other.id === layer.id || other.locked || !other.visible || media(other) !== media(layer)) return false
    const [early, late] = side === 'enter' ? [other, layer] : [layer, other]
    if (early.outFrame === null || early.inFrame >= late.inFrame) return false
    return late.inFrame >= early.outFrame - gap && late.inFrame - early.outFrame <= gap
  })
  const box = boxAt(layer, layer.inFrame)
  // Over the same place first, then the closest in the stack.
  const apart = (other: Layer) => {
    const its = boxAt(other, other.inFrame)
    return box && its && its.left < box.right && box.left < its.right && its.top < box.bottom && box.top < its.bottom ? 0 : 1000
  }
  const order = (other: Layer) => apart(other) + Math.abs(other.zIndex - layer.zIndex)
  return candidates.sort((a, b) => order(a) - order(b))[0] ?? null
}

/** The name people see. */
export const transitionLabel = (kind: TransitionKind): string => (isPro(kind) ? proTransition(kind).label : LAYER_TRANSITIONS.find(({ id }) => id === kind)?.label ?? kind)

/** Whether a pro transition can run between these two: photos or videos in the same place. */
function meets(a: Layer, b: Layer, frame: number): boolean {
  if (![a, b].every(({ type }) => type === 'image' || type === 'video')) return false
  const [one, two] = [boxAt(a, frame), boxAt(b, frame)]
  return one !== null && two !== null && one.left < two.right && two.left < one.right && one.top < two.bottom && two.top < one.bottom
}

/** Every place where one clip follows another, as the clip that begins there, in order. */
export function cutsIn(layers: readonly Layer[], { width, height, fps }: Pick<TransitionStage, 'width' | 'height' | 'fps'>): Layer[] {
  return layers
    .filter((layer) => {
      if (layer.locked || !layer.visible) return false
      const before = neighbourOf(layers, layer, 'enter', fps)
      return before !== null && ((coversCanvas(layer, { width, height }) && coversCanvas(before, { width, height })) || meets(before, layer, layer.inFrame))
    })
    .sort((a, b) => a.inFrame - b.inFrame)
}

/** Nothing shows through it. */
const isSolid = (layer: Layer) => layer.type === 'video' || layer.type === 'image' ? !layer.original && !layer.key && !layer.blend && !(layer.crop?.radius) && layer.opacity === 1 : false

const replace = (layers: readonly Layer[], changed: readonly Layer[]): Layer[] => layers.map((layer) => changed.find(({ id }) => id === layer.id) ?? layer)

function withoutJoin(layers: readonly Layer[], layer: Layer, side: TransitionSide): Layer[] {
  const join = joinOf(layers, layer, side)
  if (!join) return [...layers]
  const { early, late, transition } = join
  return replace(layers, [
    { ...early, outFrame: Math.max(early.inFrame + 1, (early.outFrame ?? 0) - transition.overlap), exit: early.exit?.overlap ? null : early.exit },
    { ...late, enter: late.enter?.overlap ? null : late.enter },
  ])
}

/**
 * Sets, changes or (with null) removes the transition on one side of a layer.
 * Only the transition and, between two clips, the end of the earlier clip
 * change. Keyframes never do.
 */
export function setLayerTransition(current: readonly Layer[], id: string, side: TransitionSide, wanted: LayerTransition | null, stage: TransitionStage): Layer[] {
  const target = current.find((layer) => layer.id === id)
  if (!target || (!wanted && !target[side] && !joinOf(current, target, side))) return current as Layer[]
  const layers = withoutJoin(current, target, side)
  const layer = layers.find((candidate) => candidate.id === id)!
  const plain = wanted && { ...sanitizeTransition(wanted), overlap: 0, under: undefined }
  const alone = () => replace(layers, [{ ...layer, [side]: plain }])
  if (!plain) return alone()

  const other = neighbourOf(layers, layer, side, stage.fps)
  const blends = plain.kind === 'crossfade' || (other !== null && ((coversCanvas(layer, stage) && coversCanvas(other, stage)) || (isPro(plain.kind) && meets(layer, other, Math.max(layer.inFrame, other.inFrame)))))
  if (!other || !blends) return plain.kind === 'crossfade' ? (current as Layer[]) : alone()

  const [early, late] = side === 'enter' ? [other, layer] : [layer, other]
  const frames = Math.max(1, Math.min(plain.frames, layerEnd(late, stage.durationFrames) - late.inFrame))
  const outFrame = late.inFrame + frames
  const overlap = outFrame - (early.outFrame ?? outFrame)
  if (overlap <= 0) return alone()
  const transition = { ...plain, frames, overlap }
  const drawn = isPro(plain.kind)
  const own: TransitionSide = late.zIndex > early.zIndex ? 'enter' : 'exit'
  const [upper, lower] = own === 'enter' ? [late, early] : [early, late]
  const upperBox = boxAt(upper, late.inFrame)
  const lowerBox = boxAt(lower, late.inFrame)
  // Fading one over the other keeps the brightness even. If the lower one would still show around it, both have to fade.
  const hides = Boolean(upperBox && lowerBox && contains(upperBox, lowerBox, 1))
  const both = plain.kind === 'crossfade' && !(isSolid(upper) && hides)
  if (drawn) {
    // Both clips take part. The lower one is whole, so that nothing shines through where they meet.
    const covering = [upper, lower].filter((clip) => coversCanvas(clip, stage)).length
    const below = isSolid(lower) && (covering === 2 || (covering === 0 && hides)) ? { ...transition, under: true } : transition
    return replace(layers, [
      { ...early, outFrame, exit: own === 'exit' ? transition : below },
      { ...late, enter: own === 'enter' ? transition : below },
    ])
  }
  const moving = own === side ? transition : mirrored(transition)
  return replace(layers, [
    { ...early, outFrame, exit: both || own === 'exit' ? moving : null },
    { ...late, enter: both || own === 'enter' ? moving : null },
  ])
}

/**
 * Tidies up after an edit that pulled two blended clips apart: one was deleted,
 * moved or trimmed. The earlier clip gives back the frames it only got for the
 * transition, which the user had cut away, and what is left moves on its own.
 */
export function closeBrokenJoins(before: readonly Layer[], after: Layer[]): Layer[] {
  if (before === after || !before.some((layer) => layer.enter?.overlap || layer.exit?.overlap)) return after
  const now = new Map(after.map((layer) => [layer.id, layer]))
  const changed = new Map<string, Layer>()
  const current = (id: string) => changed.get(id) ?? now.get(id)
  // A crossfade is nothing without its other clip.
  const alone = (transition: LayerTransition | null) => (!transition || transition.overlap === 0 ? transition : transition.kind === 'crossfade' ? null : { ...transition, overlap: 0, under: undefined })
  for (const layer of before) {
    const join = joinOf(before, layer, 'enter')
    if (!join) continue
    const early = current(join.early.id)
    const late = current(join.late.id)
    if (late && !joinOf(after, late, 'enter') && late.enter) changed.set(late.id, { ...late, enter: alone(late.enter) })
    if (!early || early.outFrame === null || joinOf(after, early, 'exit')) continue
    // Trimmed or cut by the user: that end is the one they want.
    const untouched = early.outFrame - early.inFrame === join.early.outFrame! - join.early.inFrame
    // A pro transition is on both clips; its half on this one came from the cut.
    const half = early.exit !== null && early.exit.overlap > 0 && isPro(early.exit.kind)
    changed.set(early.id, { ...early, exit: half ? null : alone(early.exit), outFrame: untouched ? Math.max(early.inFrame + 1, early.outFrame - join.transition.overlap) : early.outFrame })
  }
  return changed.size === 0 ? after : after.map((layer) => changed.get(layer.id) ?? layer)
}

/** The transition someone sees on this side of a layer, also when the neighbouring clip holds it. */
export function transitionOn(layers: readonly Layer[], layer: Layer, side: TransitionSide): LayerTransition | null {
  const join = joinOf(layers, layer, side)
  if (!join) return layer[side]
  return join.side === side ? join.transition : mirrored(join.transition)
}

/** Frames over which a clip's own sound rises and falls, so that it goes with the picture. */
export function soundFades(layers: readonly Layer[], layer: Layer, durationFrames: number): { enter: number; exit: number } {
  const lengths = transitionLengths(layer, durationFrames)
  const fades = (side: TransitionSide) => {
    const join = joinOf(layers, layer, side)
    if (join) return join.transition.frames
    const own = layer[side]
    return own && (own.state.opacity < 1 || isPro(own.kind)) ? lengths[side] : 0
  }
  return { enter: fades('enter'), exit: fades('exit') }
}

/** Keeps distances in proportion when the canvas gets another size. */
export function resizeTransitions(layer: Layer, sx: number, sy: number): Layer {
  const resize = (transition: LayerTransition | null) => transition && { ...transition, state: { ...transition.state, x: transition.state.x * sx, y: transition.state.y * sy } }
  return layer.enter || layer.exit ? { ...layer, enter: resize(layer.enter), exit: resize(layer.exit) } : layer
}

const BAKED = ['x', 'y', 'scale', 'rotation', 'opacity'] as const

/** The same movement as plain keyframes, one for each frame, for formats that only know keyframes. */
export function bakeTransitions<T extends Layer>(source: T, durationFrames: number): T {
  const plain = (transition: LayerTransition | null) => (transition && isPro(transition.kind) ? { ...transition, kind: 'fade' as const, state: REST } : transition)
  const layer = { ...source, enter: plain(source.enter), exit: plain(source.exit) }
  const { x, y } = layer.animation.tracks
  const curved = [...(x ?? []), ...(y ?? [])].some((key) => key.bendIn !== undefined || key.bendOut !== undefined)
  if (!layer.enter && !layer.exit && !curved && !layer.followPath) return source
  const lengths = transitionLengths(layer, durationFrames)
  const end = layerEnd(layer, durationFrames)
  const all: number[] = []
  for (let frame = layer.inFrame; frame <= end; frame += 1) all.push(frame)
  const busy = all.filter((frame) => frame <= layer.inFrame + Math.ceil(lengths.enter) || frame >= end - Math.ceil(lengths.exit))
  const at = new Map(all.map((frame) => [frame, layerOnCanvas(layer, frame, durationFrames)]))
  const tracks = { ...layer.animation.tracks }
  for (const property of BAKED) {
    const animated = (tracks[property]?.length ?? 0) > 0
    if (!animated && all.every((frame) => at.get(frame)![property] === layer[property])) continue
    tracks[property] = (animated || layer.followPath ? all : busy).map((frame) => ({ id: `${property}-${frame}`, frame, value: at.get(frame)![property], easing: 'linear' as const }))
  }
  return { ...layer, enter: null, exit: null, followPath: undefined, animation: { tracks } }
}

