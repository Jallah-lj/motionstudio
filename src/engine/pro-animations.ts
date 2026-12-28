import type { BezierCurve } from '../utils/bezier'
import { clamp } from '../utils/math'
import { keyframeValueOf, resolveLayerAtFrame, upsertKeyframe, withKeyframeValue } from './animation'
import { withPivot } from './geometry'
import { LIMITS } from './types'
import type { AnimatableProperty, EasingName, Layer, LayerFire, LayerMask, TextMotion } from './types'

/** Finished moves that go where they belong by themselves: at the start, at the end or for as long as something is shown. They write ordinary keyframes. */

export const ANIMATION_CATEGORIES = [
  { id: 'in', label: 'In', hint: 'How it arrives' },
  { id: 'out', label: 'Out', hint: 'How it leaves' },
  { id: 'depth', label: '3D', hint: 'Turns in depth' },
  { id: 'loop', label: 'Loops', hint: 'Keeps going while it is shown' },
  { id: 'attention', label: 'Attention', hint: 'One accent, from the playhead' },
  { id: 'camera', label: 'Camera', hint: 'Slow moves for photos and videos' },
  { id: 'words', label: 'Words', hint: 'Letter by letter, for text' },
] as const
export type AnimationCategory = (typeof ANIMATION_CATEGORIES)[number]['id']
/** Where on the timeline it goes. */
export type AnimationPlace = 'start' | 'end' | 'whole' | 'playhead'

type Ease = EasingName | BezierCurve
/** Moment (0..1), change from the layer's own look, and the way to the next key. */
type Step = [at: number, value: number, ease?: Ease]
type Moves = Partial<Record<AnimatableProperty, Step[]>>
interface Space {
  /** Canvas. */
  W: number
  H: number
  /** The layer. */
  w: number
  h: number
}

export interface ProAnimation {
  id: string
  label: string
  category: AnimationCategory
  place: AnimationPlace
  /** One pass, or one round of a loop. A camera move takes all the time there is. */
  seconds: number
  /** Goes round until the layer leaves. */
  repeats?: boolean
  moves?: (space: Space) => Moves
  /** Needs a mask that uncovers it. */
  masks?: Pick<LayerMask, 'shape' | 'feather'>
  blur?: number
  fire?: LayerFire
  words?: Omit<TextMotion, 'frames' | 'stagger' | 'color'> & { seconds: number; apart: number }
}

const FLY: BezierCurve = [0.16, 1, 0.3, 1]
const BACK: BezierCurve = [0.34, 1.56, 0.64, 1]
const RUSH: BezierCurve = [0.7, 0, 0.84, 0]
const WIND_UP: BezierCurve = [0.36, 0, 0.66, -0.56]
const SMOOTH: BezierCurve = [0.65, 0, 0.35, 1]
const S = 'easeInOut'

/** Evenly spaced changes, one after another. */
const steps = (values: readonly number[], ease: Ease = S, from = 0, to = 1): Step[] => values.map((value, index) => [from + ((to - from) * index) / (values.length - 1), value, ease])
/** Swings past its place, less every time. */
const settle = (from: number, over = 0.3): Step[] => [[0, from, FLY], [0.36, -from * over, S], [0.58, from * over * 0.4, S], [0.78, -from * over * 0.14, S], [1, 0]]
const seen = (until = 0.3): Step[] => [[0, 0, 'easeOut'], [until, 1]]
const gone = (from = 0.7): Step[] => [[0, 1], [from, 1, 'easeIn'], [1, 0]]
/** A whole circle, or a part of one, as points along the way. */
const round = (reach: number, turn: (angle: number) => number, points = 8): Step[] => steps(Array.from({ length: points + 1 }, (_, index) => turn((index / points) * Math.PI * 2) * reach), 'linear')

const OPEN = 1.6
const EDGE = (1 - OPEN) / 2
const entrance = (id: string, label: string, seconds: number, moves: ProAnimation['moves'], more: Partial<ProAnimation> = {}): ProAnimation => ({ id, label, category: 'in', place: 'start', seconds, moves, ...more })
const farewell = (id: string, label: string, seconds: number, moves: ProAnimation['moves'], more: Partial<ProAnimation> = {}): ProAnimation => ({ id, label, category: 'out', place: 'end', seconds, moves, ...more })
const loop = (id: string, label: string, seconds: number, moves: ProAnimation['moves'], more: Partial<ProAnimation> = {}): ProAnimation => ({ id, label, category: 'loop', place: 'whole', repeats: true, seconds, moves, ...more })
const accent = (id: string, label: string, seconds: number, moves: ProAnimation['moves'], more: Partial<ProAnimation> = {}): ProAnimation => ({ id, label, category: 'attention', place: 'playhead', seconds, moves, ...more })
const camera = (id: string, label: string, moves: ProAnimation['moves'], more: Partial<ProAnimation> = {}): ProAnimation => ({ id, label, category: 'camera', place: 'whole', seconds: 4, moves, ...more })
const words = (id: string, label: string, kind: TextMotion['kind'], by: TextMotion['by'], seconds: number, apart: number, more: Partial<TextMotion> = {}): ProAnimation => ({ id, label, category: 'words', place: 'start', seconds: 1.2, words: { kind, by, seconds, apart, leave: false, ...more } })
const depth = { category: 'depth' } as const
const wipe = { masks: { shape: 'rectangle', feather: 6 } } as const

export const PRO_ANIMATIONS: readonly ProAnimation[] = [
  entrance('whip-in', 'Whip in', 0.5, ({ W }) => ({ x: [[0, -W, FLY], [1, 0]] }), { blur: 60 }),
  entrance('whip-down', 'Whip down', 0.5, ({ H }) => ({ y: [[0, -H, FLY], [1, 0]] }), { blur: 60 }),
  entrance('soft-rise', 'Soft rise', 0.9, ({ H }) => ({ y: [[0, H * 0.06, FLY], [1, 0]], scale: [[0, 0.94, FLY], [1, 1]], opacity: seen(0.5) })),
  entrance('elastic-pop', 'Elastic pop', 1, () => ({ scale: [[0, 0, FLY], [0.34, 1.18, S], [0.56, 0.93, S], [0.78, 1.03, S], [1, 1]] })),
  entrance('stamp-in', 'Stamp', 0.45, () => ({ scale: [[0, 3, RUSH], [0.6, 0.94, 'easeOut'], [1, 1]], rotation: [[0, -14, RUSH], [0.6, 0]], opacity: seen(0.3) })),
  entrance('roll-in', 'Roll in', 0.9, ({ W }) => ({ x: [[0, -W * 0.8, FLY], [1, 0]], rotation: [[0, -360, FLY], [1, 0]], opacity: seen(0.2) })),
  entrance('slingshot', 'Slingshot', 0.9, ({ W }) => ({ x: [[0, W, FLY], [0.45, -W * 0.06, S], [0.75, W * 0.015, S], [1, 0]], rotation: [[0, 10, FLY], [0.45, -4, S], [1, 0]] }), { blur: 40 }),
  entrance('swoop', 'Swoop', 1, ({ W, H }) => ({ x: [[0, -W * 0.7, 'easeOut'], [1, 0]], y: [[0, -H * 0.4, S], [0.6, H * 0.05, S], [1, 0]], scale: [[0, 1.8, 'easeOut'], [1, 1]], opacity: seen(0.2) })),
  entrance('ball-drop', 'Ball drop', 1.1, ({ H }) => ({ y: [[0, -H, 'easeIn'], [0.38, 0, 'easeOut'], [0.56, -H * 0.12, 'easeIn'], [0.74, 0, 'easeOut'], [0.87, -H * 0.03, 'easeIn'], [1, 0]] })),
  entrance('hang-drop', 'Swing down', 1.3, ({ H }) => ({ y: [[0, -H * 0.7, FLY], [0.4, 0]], rotation: settle(-28, 0.6) })),
  entrance('spiral-in', 'Spiral', 1.1, ({ W, H }) => ({ x: [[0, W * 0.4, S], [0.35, -W * 0.22, S], [0.68, W * 0.07, S], [1, 0]], y: [[0, -H * 0.1, S], [0.35, H * 0.12, S], [0.68, -H * 0.04, S], [1, 0]], scale: [[0, 0.05, 'easeOut'], [1, 1]], rotation: [[0, -540, 'easeOut'], [1, 0]] })),
  entrance('glitch-in', 'Glitch in', 0.6, ({ W }) => ({ x: steps([-0.09, 0.07, -0.04, 0.1, -0.03, 0.02, 0].map((part) => part * W), 'hold'), opacity: steps([0, 1, 0.2, 1, 0.4, 1, 1], 'hold'), scale: steps([1.2, 0.95, 1.08, 1, 1.04, 1, 1], 'hold') })),
  entrance('flicker-on', 'Light up', 1.1, () => ({ opacity: [[0, 0, 'hold'], [0.12, 0.9, 'hold'], [0.18, 0.1, 'hold'], [0.34, 0.7, 'hold'], [0.4, 0.15, 'hold'], [0.62, 1, 'hold'], [0.68, 0.35, 'hold'], [0.76, 1]] })),
  entrance('focus-pull', 'Fall into place', 1.2, () => ({ scale: [[0, 1.7, FLY], [1, 1]], opacity: seen(0.5) })),
  entrance('wipe-in', 'Wipe across', 0.8, () => ({ maskX: [[0, EDGE, SMOOTH], [1, 0.5]], maskWidth: [[0, 0, SMOOTH], [1, OPEN]] }), wipe),
  entrance('wipe-up', 'Wipe up', 0.8, () => ({ maskY: [[0, 1 - EDGE, SMOOTH], [1, 0.5]], maskHeight: [[0, 0, SMOOTH], [1, OPEN]] }), wipe),
  entrance('curtain-in', 'Curtains open', 0.9, () => ({ maskWidth: [[0, 0, SMOOTH], [1, OPEN]] }), wipe),
  entrance('iris-in', 'Iris open', 0.9, () => ({ maskWidth: [[0, 0, SMOOTH], [1, 2.4]], maskHeight: [[0, 0, SMOOTH], [1, 2.4]] }), { masks: { shape: 'ellipse', feather: 4 } }),

  farewell('whip-out', 'Whip out', 0.45, ({ W }) => ({ x: [[0, 0, RUSH], [1, W * 1.1]] }), { blur: 60 }),
  farewell('fly-up', 'Fly up', 0.6, ({ H }) => ({ y: [[0, 0, WIND_UP], [1, -H * 1.1]] }), { blur: 40 }),
  farewell('drop-away', 'Lose its grip', 1, ({ H }) => ({ rotation: [[0, 0, S], [0.35, 24, S], [0.5, 17, 'easeIn'], [1, 50]], y: [[0, 0], [0.45, 0, 'easeIn'], [1, H * 1.2]] })),
  farewell('zoom-through', 'Fly through', 0.6, () => ({ scale: [[0, 1, RUSH], [1, 6]], opacity: gone(0.6) })),
  farewell('implode', 'Implode', 0.6, () => ({ scale: [[0, 1, S], [0.35, 1.15, RUSH], [1, 0]], rotation: [[0.35, 0, RUSH], [1, 90]] })),
  farewell('spin-out', 'Spin away', 0.8, () => ({ scale: [[0, 1, RUSH], [1, 0]], rotation: [[0, 0, RUSH], [1, 540]] })),
  farewell('glitch-out', 'Glitch out', 0.5, ({ W }) => ({ x: steps([0, 0.05, -0.07, 0.03, -0.1, 0.12].map((part) => part * W), 'hold'), opacity: steps([1, 0.4, 1, 0.2, 0.9, 0], 'hold') })),
  farewell('lights-out', 'Lights out', 0.8, () => ({ opacity: [[0, 1, 'hold'], [0.15, 0.3, 'hold'], [0.25, 1, 'hold'], [0.5, 0.15, 'hold'], [0.58, 0.8, 'hold'], [0.8, 0.1, 'easeIn'], [1, 0]] })),
  farewell('float-away', 'Balloon away', 1.6, ({ W, H }) => ({ y: [[0, 0, 'easeIn'], [1, -H * 1.1]], x: steps([0, W * 0.03, -W * 0.03, W * 0.04]), rotation: steps([0, 4, -4, 5]) })),
  farewell('wipe-out', 'Wipe away', 0.7, () => ({ maskX: [[0, 0.5, SMOOTH], [1, 1 - EDGE]], maskWidth: [[0, OPEN, SMOOTH], [1, 0]] }), wipe),
  farewell('curtain-out', 'Curtains close', 0.8, () => ({ maskWidth: [[0, OPEN, SMOOTH], [1, 0]] }), wipe),
  farewell('iris-out', 'Iris close', 0.8, () => ({ maskWidth: [[0, 2.4, SMOOTH], [1, 0]], maskHeight: [[0, 2.4, SMOOTH], [1, 0]] }), { masks: { shape: 'ellipse', feather: 4 } }),

  entrance('card-flip', 'Card flip', 0.8, () => ({ tiltY: [[0, -90, BACK], [1, 0]], opacity: seen(0.1) }), depth),
  entrance('flip-up', 'Flip up', 0.8, () => ({ tiltX: [[0, 90, BACK], [1, 0]], opacity: seen(0.1) }), depth),
  entrance('door-open', 'Door', 1.1, ({ w }) => ({ tiltY: [[0, -86, FLY], [1, 0]], x: [[0, -w * 0.5, FLY], [1, 0]], opacity: seen(0.1) }), depth),
  entrance('laid-down', 'Stands up', 1.1, ({ h }) => ({ tiltX: [[0, -84, FLY], [0.7, 7, S], [1, 0]], y: [[0, h * 0.5, FLY], [0.7, 0]], opacity: seen(0.1) }), depth),
  entrance('card-throw', 'Thrown card', 1.1, ({ W, H }) => ({ x: [[0, W * 0.9, FLY], [1, 0]], y: [[0, H * 0.3, FLY], [1, 0]], tiltY: [[0, 70, FLY], [1, 0]], tiltX: [[0, -40, FLY], [1, 0]], rotation: [[0, 200, FLY], [1, 0]] }), depth),
  entrance('fly-over', 'Flyover', 1.2, ({ H }) => ({ tiltX: [[0, -62, FLY], [1, 0]], y: [[0, H * 0.5, FLY], [1, 0]], scale: [[0, 2.2, FLY], [1, 1]], opacity: seen(0.25) }), depth),
  farewell('flip-away', 'Flip away', 0.6, () => ({ tiltY: [[0, 0, RUSH], [1, 90]], opacity: gone(0.9) }), depth),
  farewell('fall-back', 'Fall back', 0.8, ({ h }) => ({ tiltX: [[0, 0, RUSH], [1, -88]], y: [[0, 0, RUSH], [1, h * 0.5]], opacity: gone(0.9) }), depth),
  loop('showcase', 'Showcase sway', 4, () => ({ tiltY: steps([0, 24, 0, -24, 0]) }), depth),
  loop('hologram', 'Hologram', 5, ({ H }) => ({ tiltY: steps([0, 16, 0, -16, 0]), tiltX: steps([0, -9, 0, 9, 0], S), y: steps([0, -H * 0.012, 0, H * 0.012, 0]) }), depth),
  loop('coin-spin', 'Coin spin', 3, () => ({ tiltY: [[0, 0, SMOOTH], [0.6, 360, 'hold'], [1, 360]] }), depth),

  loop('breathe', 'Breathe', 3.4, () => ({ scale: steps([1, 1.05, 1]) })),
  loop('hover', 'Hover', 3, ({ H }) => ({ y: steps([0, -H * 0.02, 0]) })),
  loop('pendulum', 'Pendulum', 2.4, () => ({ rotation: steps([0, 9, 0, -9, 0]) })),
  loop('orbit', 'Orbit', 4, ({ W }) => ({ x: round(W * 0.03, Math.sin), y: round(W * 0.03, (angle) => Math.cos(angle) - 1) })),
  loop('figure-eight', 'Figure eight', 5, ({ W }) => ({ x: round(W * 0.05, Math.sin, 12), y: round(W * 0.025, (angle) => Math.sin(angle * 2), 12) })),
  loop('at-sea', 'At sea', 4.4, ({ H }) => ({ y: steps([0, H * 0.014, 0, -H * 0.014, 0]), rotation: steps([0, 3, 0.5, -3, 0]) })),
  loop('bass', 'Bass hits', 1, () => ({ scale: [[0, 1, 'easeOut'], [0.1, 1.12, 'easeOut'], [0.45, 1, 'easeOut'], [0.55, 1.07, 'easeOut'], [1, 1]] })),
  loop('neon-buzz', 'Neon buzz', 2.6, () => ({ opacity: [[0, 1, 'hold'], [0.42, 0.45, 'hold'], [0.46, 1, 'hold'], [0.5, 0.6, 'hold'], [0.54, 1, 'hold'], [0.86, 0.75, 'hold'], [0.9, 1, 'hold'], [1, 1]] })),
  loop('hand-drawn', 'Hand-drawn', 0.6, ({ W }) => ({ rotation: [[0, 0, 'hold'], [0.25, 1.1, 'hold'], [0.5, -0.8, 'hold'], [0.75, 0.5, 'hold'], [1, 0]], x: [[0, 0, 'hold'], [0.25, W * 0.002, 'hold'], [0.5, -W * 0.002, 'hold'], [1, 0]] })),
  loop('wheel', 'Slow wheel', 8, () => ({ rotation: [[0, 0], [1, 360]] })),
  loop('on-fire', 'On fire', 0.8, ({ W }) => ({ x: [[0, 0], [0.3, W * 0.002], [0.65, -W * 0.002], [1, 0]] }), { fire: { height: 0.16, heat: 65, color: '#ff7a1a' } }),

  accent('tada', 'Ta-da', 1, () => ({ scale: [[0, 1, S], [0.14, 0.9, S], [0.32, 1.14], [0.8, 1.14, S], [1, 1]], rotation: [[0.14, 0, S], [0.28, 4, S], [0.4, -4, S], [0.52, 4, S], [0.64, -4, S], [0.8, 0]] })),
  accent('knock', 'Knock', 0.7, ({ W }) => ({ x: [[0, 0, 'easeOut'], [0.15, W * 0.04, S], [0.35, 0, 'easeOut'], [0.5, W * 0.025, S], [0.75, 0], [1, 0]] })),
  accent('earthquake', 'Earthquake', 0.8, ({ W }) => ({ x: steps([0, 0.012, -0.014, 0.01, -0.01, 0.007, -0.005, 0.002, 0].map((part) => part * W), 'linear'), y: steps([0, -0.01, 0.008, 0.01, -0.007, -0.005, 0.004, -0.001, 0].map((part) => part * W), 'linear'), rotation: steps([0, 1.4, -1.2, 1, -0.8, 0.5, 0], 'linear') })),
  accent('spin-jump', 'Jump and turn', 1, ({ H }) => ({ y: [[0, 0, 'easeOut'], [0.45, -H * 0.12, 'easeIn'], [0.9, 0], [1, 0]], rotation: [[0.08, 0, S], [0.85, 360]] })),
  accent('jelly', 'Jelly', 1, () => ({ rotation: steps([0, -7, 6, -4, 3, -1, 0]), scale: steps([1, 1.08, 0.95, 1.05, 0.98, 1.01, 1]) })),
  accent('zoom-punch', 'Zoom punch', 0.5, () => ({ scale: [[0, 1, FLY], [0.25, 1.28, S], [1, 1]] })),
  accent('look-around', 'Look around', 1.6, () => ({ tiltY: steps([0, -32, -32, 32, 32, 0]) })),
  accent('coin-flip', 'Coin flip', 1, ({ H }) => ({ tiltX: [[0, 0, SMOOTH], [1, 720]], y: [[0, 0, 'easeOut'], [0.5, -H * 0.14, 'easeIn'], [1, 0]] })),
  accent('blackout', 'Blackout', 0.6, () => ({ opacity: [[0, 1, 'hold'], [0.1, 0, 'hold'], [0.35, 1, 'hold'], [0.5, 0, 'hold'], [0.65, 1]] })),

  camera('push-in', 'Slow push in', () => ({ scale: [[0, 1], [1, 1.18]] })),
  camera('pull-out', 'Slow pull out', () => ({ scale: [[0, 1.2], [1, 1]] })),
  camera('pan-right', 'Pan right', ({ w }) => ({ scale: [[0, 1.2], [1, 1.2]], x: [[0, w * 0.09, S], [1, -w * 0.09]] })),
  camera('pan-left', 'Pan left', ({ w }) => ({ scale: [[0, 1.2], [1, 1.2]], x: [[0, -w * 0.09, S], [1, w * 0.09]] })),
  camera('crane-up', 'Crane up', ({ h }) => ({ scale: [[0, 1.2], [1, 1.2]], y: [[0, -h * 0.09, S], [1, h * 0.09]] })),
  camera('documentary', 'Documentary', ({ w, h }) => ({ scale: [[0, 1.08], [1, 1.28]], x: [[0, w * 0.03], [1, -w * 0.08]], y: [[0, h * 0.02], [1, -h * 0.06]] })),
  camera('handheld', 'Handheld', ({ w, h }) => ({ scale: [[0, 1.08], [1, 1.08]], x: steps([0, 0.012, -0.008, 0.015, -0.014, 0.006, 0].map((part) => part * w)), y: steps([0, -0.01, 0.012, 0.004, -0.012, 0.008, 0].map((part) => part * h)), rotation: steps([0, 0.5, -0.4, 0.6, -0.5, 0.2, 0]) }), { repeats: true }),
  camera('crash-zoom', 'Crash zoom', () => ({ scale: [[0, 1], [0.35, 1.02, RUSH], [0.45, 1.5, FLY], [0.62, 1.42], [1, 1.46]] })),
  camera('dutch-roll', 'Dutch roll', () => ({ scale: [[0, 1.3], [1, 1.3]], rotation: [[0, -5, S], [1, 5]] })),

  words('words-rise', 'Rising letters', 'rise', 'letter', 0.45, 0.04),
  words('words-stamp', 'Stamped words', 'stamp', 'word', 0.3, 0.16),
  words('words-whip', 'Whipped lines', 'whip', 'line', 0.4, 0.15),
  words('words-scatter', 'Letter storm', 'scatter', 'letter', 0.7, 0.03, { order: 'random' }),
  words('words-middle', 'From the middle', 'pop', 'letter', 0.4, 0.04, { order: 'middle' }),
  words('words-swing', 'Hinged letters', 'swing', 'letter', 0.8, 0.05),
  words('words-neon', 'Neon sign', 'flicker', 'letter', 0.7, 0.05, { order: 'random' }),
  words('words-wave', 'Stadium wave', 'wave', 'letter', 1.4, 0.07),
  words('words-marker', 'Marker pen', 'marker', 'word', 0.4, 0.2),
]
export type ProAnimationId = string

export const proAnimation = (id: string): ProAnimation | undefined => PRO_ANIMATIONS.find((item) => item.id === id)

export interface AnimationTiming {
  /** The playhead. */
  frame: number
  fps: number
  durationFrames: number
  canvasWidth: number
  canvasHeight: number
}

const TIMES_OWN = new Set<AnimatableProperty>(['scale', 'opacity'])
const isMask = (property: AnimatableProperty) => property.startsWith('mask')
/** An entrance or exit made before is replaced by the next one if it lies this close to the edge. */
const EDGE_SECONDS = 1.6
const MOST_ROUNDS = 60

export function animationSupports(layer: Layer, { words: moving, masks }: ProAnimation): boolean {
  if (moving) return layer.type === 'text' && layer.captions === null
  // Somebody's own mask stays as it is.
  return !masks || !layer.mask || isOpeningMask(layer.mask)
}

/** A mask that one of these animations made: larger than the layer, so it hides nothing once it is open. */
const isOpeningMask = ({ shape, x, y, width, height, invert }: LayerMask) => !invert && (shape === 'rectangle' || shape === 'ellipse') && x === 0.5 && y === 0.5 && width >= OPEN && height >= OPEN

/** Frames it fills, as a pair of first and last. */
export function animationSpan(layer: Layer, animation: ProAnimation, { frame, fps, durationFrames }: AnimationTiming): { from: number; to: number } {
  const first = clamp(layer.inFrame, 0, Math.max(0, durationFrames - 1))
  const last = Math.max(first, Math.min(durationFrames, layer.outFrame ?? durationFrames) - 1)
  if (animation.place === 'whole') return { from: first, to: last }
  const length = Math.min(last - first, Math.max(1, Math.round(animation.seconds * fps)))
  if (animation.place === 'start') return { from: first, to: first + length }
  if (animation.place === 'end') return { from: last - length, to: last }
  const from = clamp(frame, first, last - length)
  return { from, to: from + length }
}

/** Writes the animation into the layer, which keeps the look it has now. */
export function applyProAnimation<T extends Layer>(source: T, animation: ProAnimation, timing: AnimationTiming): T {
  if (!animationSupports(source, animation)) return source
  const { fps } = timing
  let { from, to } = animationSpan(source, animation, timing)
  if (animation.words) {
    if (source.type !== 'text') return source
    const { seconds, apart, ...motion } = animation.words
    return { ...source, motion: { ...motion, color: source.motion?.color ?? '#ffd21f', frames: Math.max(2, Math.round(seconds * fps)), stagger: Math.max(1, Math.round(apart * fps)) } }
  }
  if (to <= from) return source
  const edge = Math.round(EDGE_SECONDS * fps)
  let next: T = withPivot(source, 'center', from)
  if (animation.masks) next = { ...next, mask: { x: 0.5, y: 0.5, width: OPEN, height: OPEN, rotation: 0, round: 0, invert: false, ...animation.masks } }
  if (animation.blur) next = { ...next, motionBlur: Math.max(next.motionBlur ?? 0, animation.blur) }
  if (animation.fire) next = { ...next, fire: { ...animation.fire, height: Math.round(animation.fire.height * timing.canvasHeight) } }

  if (animation.place === 'start' || animation.place === 'end') {
    // What arrived or left in another way before doesn't mix with this.
    const atStart = animation.place === 'start'
    const still = atStart ? Math.min(from + edge, animationSpan(source, { ...animation, place: 'whole' }, timing).to) : Math.max(to - edge, source.inFrame)
    next = clearEdge(next, atStart ? from : still, atStart ? still : to, still)
  }
  const pose = resolveLayerAtFrame(next, animation.place === 'start' ? to : from)
  const moves = animation.moves?.({ W: timing.canvasWidth, H: timing.canvasHeight, w: pose.width * pose.scale, h: pose.height * pose.scale }) ?? {}

  if (animation.place === 'whole') {
    // Goes on between the entrance and the exit instead of over them.
    const keys = (Object.keys(moves) as AnimatableProperty[]).flatMap((property) => (next.animation.tracks[property] ?? []).map((key) => key.frame))
    const [arrived, leaves] = [Math.max(from, ...keys.filter((at) => at <= from + edge)), Math.min(to, ...keys.filter((at) => at >= to - edge && at > from + edge))]
    if (leaves - arrived > fps / 2) [from, to] = [arrived, leaves]
  }
  const base = resolveLayerAtFrame(next, animation.place === 'start' ? to : from)
  const length = to - from
  const rounds = animation.repeats ? clamp(Math.round(length / (animation.seconds * fps)), 1, MOST_ROUNDS) : 1

  for (const [property, track] of Object.entries(moves) as [AnimatableProperty, Step[]][]) {
    const own = isMask(property) ? 0 : keyframeValueOf(base, property)
    const kept = (next.animation.tracks[property] ?? []).filter((key) => key.frame < from || key.frame > to)
    next = { ...next, animation: { tracks: { ...next.animation.tracks, [property]: kept } } }
    // Something that turns goes on from where the last round ended.
    const further = TIMES_OWN.has(property) ? 0 : track[track.length - 1][1] - track[0][1]
    for (let turn = 0; turn < rounds; turn += 1) {
      for (const [at, change, ease = 'linear'] of track) {
        const frame = Math.round(from + (length * (turn + at)) / rounds)
        const wanted = TIMES_OWN.has(property) ? own * change : own + change + further * turn
        const value = property === 'maskWidth' || property === 'maskHeight' ? Math.max(LIMITS.minMaskSize, wanted) : wanted
        next = upsertKeyframe(next, property, frame, value, typeof ease === 'string' ? ease : 'custom', typeof ease === 'string' ? undefined : ease)
      }
    }
  }
  return next
}

const MOVING: readonly AnimatableProperty[] = ['x', 'y', 'scale', 'rotation', 'opacity', 'tiltX', 'tiltY', 'maskX', 'maskY', 'maskWidth', 'maskHeight']

/** Takes out the keys of one end of a layer, which then holds the look it has at `still`. */
function clearEdge<T extends Layer>(layer: T, from: number, to: number, still: number): T {
  let next = layer
  const pose = resolveLayerAtFrame(layer, still)
  for (const property of MOVING) {
    const track = next.animation.tracks[property]
    if (!track || track.length === 0 || !track.some((key) => key.frame >= from && key.frame <= to)) continue
    const value = keyframeValueOf(pose, property)
    const rest = track.filter((key) => key.frame < from || key.frame > to)
    const tracks = { ...next.animation.tracks }
    if (rest.length > 0) tracks[property] = rest
    else delete tracks[property]
    next = withKeyframeValue({ ...next, animation: { tracks } }, property, value)
    if (rest.length > 0) next = upsertKeyframe(next, property, still, value, track.find((key) => key.frame === still)?.easing ?? 'linear')
  }
  return next
}
