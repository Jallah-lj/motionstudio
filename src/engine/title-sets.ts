import { createId } from '../utils/id'
import { clamp } from '../utils/math'
import { createShapeLayer } from './project-factory'
import { moveInTime } from './ripple-operations'
import type { LayerSpec } from './template-parts'
import { appear, body, circle, CLEAN, CODE, DIDONE, fade, glow, grow, HEAVY, letters, lift, rect, SCRIPTED, slide, solid, TALL, times, words } from './pro/parts'
import { assemble, build } from './template-parts'
import { GLIDE } from './edit-parts'
import { LIMITS } from './types'
import type { KeyframeTracks, Layer, Project, ShapeId } from './types'

/**
 * Ready-made titles and moving graphics: a few ordinary layers with keyframes,
 * laid out in a box of their own and fitted to any canvas when they are added.
 */

export type SetGroup = 'names' | 'big' | 'story' | 'promo' | 'point' | 'data' | 'screen'
export interface LayerSet {
  id: string
  name: string
  kind: 'title' | 'graphic'
  group: SetGroup
  /** Size of the box the layers are written for. */
  box: readonly [width: number, height: number]
  /** Where in the canvas it goes, and how much of the canvas it may take. */
  at: 'middle' | 'low' | 'high'
  share: number
  seconds: number
  /** Behind it in the list. */
  back: string
  make: () => Layer[]
}

export const TITLE_GROUPS = [{ id: 'names', name: 'Names' }, { id: 'big', name: 'Big titles' }, { id: 'story', name: 'Story' }, { id: 'promo', name: 'Promo' }] as const
export const GRAPHIC_GROUPS = [{ id: 'point', name: 'Point out' }, { id: 'promo', name: 'Promo' }, { id: 'data', name: 'Numbers' }, { id: 'screen', name: 'Screen' }] as const

const SERIF = 'Cormorant Variable, Garamond, Georgia, serif'
const GOLD = '#e0be5c'
const NIGHT = '#14161c'
const outline = (shape: ShapeId, name: string, x: number, y: number, width: number, height: number, fill: string, { animate = {}, ...spec }: LayerSpec = {}): Layer => {
  const { animation } = build('rectangle', name, { x, y, width, height, animate })
  return { ...createShapeLayer(shape, { name, x, y, width, height, fill }), ...spec, animation } as Layer
}
const pop = (frame: number) => ({ scale: [[frame, 0.4, GLIDE], [frame + 14, 1]], opacity: [[frame, 0], [frame + 6, 1]] }) as NonNullable<LayerSpec['animate']>
/** Fading in ends at the layer's own opacity, not at fully solid. */
const seeThrough = (layer: Layer): Layer => {
  const track = layer.animation.tracks.opacity
  return track && layer.opacity > 0 && layer.opacity < 1 ? { ...layer, animation: { tracks: { ...layer.animation.tracks, opacity: track.map((key) => ({ ...key, value: key.value * layer.opacity })) } } } : layer
}
const mid = { align: 'center' } as const
const set = (kind: LayerSet['kind'], group: SetGroup, id: string, name: string, box: LayerSet['box'], at: LayerSet['at'], share: number, make: () => Layer[], back = '#2a2f3a', seconds = 4): LayerSet => ({ id, name, kind, group, box, at, share, seconds, back, make: () => make().map(seeThrough) })

export const LAYER_SETS: readonly LayerSet[] = [
  // Who, where and when.
  set('title', 'names', 'name-line', 'Gold line', [900, 200], 'low', 0.7, () => [
    rect('Line', 10, 20, 6, 160, GOLD, { animate: grow('height', 160, 0, 16) }),
    words('Name', 44, 22, 840, 76, 'Amara Diallo', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', letterSpacing: -2, animate: slide('x', 44, -60, 8) }),
    words('Role', 46, 122, 840, 40, 'Founder and designer', { fontFamily: CLEAN, fill: '#e8dcc0', animate: slide('x', 46, -60, 14) }),
  ]),
  set('title', 'names', 'name-block', 'Solid block', [900, 210], 'low', 0.7, () => [
    rect('Block', 0, 10, 660, 110, '#ffffff', { animate: grow('width', 660, 0, 18) }),
    words('Name', 32, 26, 600, 66, 'Daniel Mensah', { fontFamily: HEAVY, fill: NIGHT, animate: appear(12, 8) }),
    rect('Block 2', 0, 126, 470, 66, '#e4572e', { animate: grow('width', 470, 8, 18) }),
    words('Role', 32, 139, 430, 34, 'Head coach', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', animate: appear(20, 8) }),
  ]),
  set('title', 'names', 'name-glass', 'Frosted card', [900, 230], 'low', 0.72, () => [
    rect('Card', 10, 20, 760, 190, '#ffffff', { cornerRadius: 40, opacity: 0.2, strokeColor: '#ffffff', strokeWidth: 2, animate: slide('y', 20, 60, 0) }),
    circle('Dot', 105, 115, 96, GOLD, { ...fade('#f6dd94', '#b98a1f'), animate: pop(6) }),
    words('Initial', 57, 82, 96, 54, 'A', { ...mid, fontFamily: DIDONE, fontStyle: 'bold', fill: '#2a1e05', animate: appear(12) }),
    words('Name', 180, 56, 570, 58, 'Aline Uwase', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', animate: appear(10) }),
    words('Role', 180, 128, 570, 34, 'Kigali, Rwanda', { fontFamily: CLEAN, fill: '#f1eee6', animate: appear(14) }),
  ], '#3c5a6d'),
  set('title', 'names', 'news-strap', 'News strap', [1200, 210], 'low', 0.92, () => [
    rect('Red', 0, 10, 250, 62, '#d1141f', { animate: grow('width', 250, 0, 12) }),
    words('Tag', 26, 22, 220, 34, 'LIVE NOW', { fontFamily: HEAVY, fill: '#ffffff', animate: appear(8, 6) }),
    rect('White', 0, 72, 1200, 118, '#ffffff', { animate: grow('width', 1200, 4, 20) }),
    words('Headline', 28, 98, 1150, 58, 'New market opens in the city centre', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#14161c', letterSpacing: -1, animate: slide('y', 98, 40, 18) }),
  ]),
  set('title', 'names', 'handle', 'Handle', [760, 150], 'low', 0.6, () => [
    rect('Pill', 10, 15, 640, 120, '#ffffff', { cornerRadius: 60, ...lift(40, 14), animate: { ...pop(0) } }),
    circle('Ring', 76, 75, 88, '#ff3d77', { ...fade('#ff9a3d', '#d62cff', 45), animate: pop(6) }),
    words('At', 32, 46, 88, 50, '@', { ...mid, fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', animate: appear(10) }),
    words('Handle', 142, 49, 490, 48, 'yourname', { fontFamily: CLEAN, fontStyle: 'bold', fill: NIGHT, animate: slide('x', 142, 40, 10) }),
  ]),
  set('title', 'names', 'place', 'Place', [820, 190], 'low', 0.62, () => [
    outline('drop', 'Pin', 24, 24, 90, 130, '#ff4d3d', { rotation: 180, animate: { y: [[0, -90, GLIDE], [14, 34, 'easeInOut'], [20, 24]], opacity: [[0, 0], [6, 1]] } }),
    circle('Hole', 69, 72, 34, '#ffffff', { animate: appear(14, 4) }),
    words('Place', 146, 22, 660, 78, 'Lake Kivu', { fontFamily: DIDONE, fill: '#ffffff', animate: slide('y', 22, 40, 12) }),
    words('Country', 150, 118, 660, 34, 'Western Province', { fontFamily: CLEAN, fill: '#f0e8d6', letterSpacing: 4, animate: appear(20) }),
  ], '#2f5b57'),

  // Titles that fill the screen.
  set('title', 'big', 'gold-title', 'Solid gold', [1500, 420], 'middle', 0.9, () => [
    words('Title', 0, 60, 1500, 250, 'LEGACY', { ...mid, fontFamily: DIDONE, fontStyle: 'bold', fill: '#ffffff', letterSpacing: 10, strokeColor: '#ffffff', strokeWidth: 3, ...solid('gold', 70, 7, 30), animate: { tiltY: [[0, -34, GLIDE], [40, -8, 'linear'], [119, 10]], scale: [[0, 0.7, GLIDE], [36, 1]], opacity: [[0, 0], [10, 1]] } }),
  ], '#0a0a0c'),
  set('title', 'big', 'chrome-title', 'Polished chrome', [1500, 420], 'middle', 0.9, () => [
    words('Title', 0, 60, 1500, 240, 'FUTURE', { ...mid, fontFamily: HEAVY, fill: '#ffffff', letterSpacing: 4, ...solid('chrome', 90, 9, 36), animate: { tiltY: [[0, 40, GLIDE], [40, 12, 'linear'], [119, -14]], opacity: [[0, 0], [12, 1]] } }),
  ], '#10141c'),
  set('title', 'big', 'film-title', 'Feature film', [1600, 360], 'middle', 0.86, () => [
    words('Above', 0, 20, 1600, 34, 'A FILM BY YOU', { ...mid, fontFamily: CLEAN, fill: '#e9dcc0', letterSpacing: 40, animate: appear(0, 24) }),
    words('Title', 0, 96, 1600, 150, 'THE LONG ROAD', { ...mid, fontFamily: SERIF, fill: '#fff8e8', letterSpacing: 18, animate: { opacity: [[10, 0], [40, 1]], scale: [[0, 1.08, 'linear'], [119, 1]] } }),
    rect('Line', 650, 304, 300, 2, '#e9dcc0', { animate: { ...grow('width', 300, 30, 26), x: [[30, 800, GLIDE], [56, 650]] } }),
  ], '#1a1512'),
  set('title', 'big', 'stacked', 'Three words', [1080, 780], 'middle', 0.86, () => ['MAKE', 'IT', 'COUNT'].map((word, index) =>
    words(word, 0, 20 + index * 245, 1080, 250, word, { ...mid, fontFamily: TALL, fill: index === 1 ? '#ffd21f' : '#ffffff', lineHeight: 1, ...lift(0, 10, '#101010'), animate: { scale: [[index * 9, 2.2, GLIDE], [index * 9 + 9, 1]], opacity: [[index * 9, 0], [index * 9 + 4, 1]] } })), '#d23a2a'),
  set('title', 'big', 'neon-title', 'Neon sign', [1200, 400], 'middle', 0.82, () => [
    words('Neon', 0, 60, 1200, 220, 'Tonight', { ...mid, fontFamily: SCRIPTED, fontStyle: 'bold', fill: '#fff0fa', strokeColor: '#ff3da5', strokeWidth: 2, ...glow('#ff3da5', 60), ...letters('flicker', 'letter', 16, 4) }),
    rect('Tube', 260, 318, 680, 8, '#d9fbff', { cornerRadius: 4, ...glow('#22d3ff', 40), animate: { ...grow('width', 680, 20, 24) } }),
  ], '#160f1e'),
  set('title', 'big', 'split-title', 'Split line', [1300, 360], 'middle', 0.84, () => [
    words('Top', 0, 20, 1300, 140, 'City lights', { ...mid, fontFamily: DIDONE, fill: '#ffffff', mask: { shape: 'rectangle', x: 0.5, y: 0.5, width: 1, height: 1, rotation: 0, feather: 0, round: 0, invert: false }, ...letters('rise', 'letter', 18, 1) }),
    rect('Line', 100, 190, 1100, 3, GOLD, { animate: { width: [[0, 1, GLIDE], [24, 1100]], x: [[0, 650, GLIDE], [24, 100]] } }),
    words('Below', 0, 220, 1300, 52, 'a weekend in pictures', { ...mid, fontFamily: CLEAN, fill: '#e9e2d0', letterSpacing: 8, animate: slide('y', 220, -40, 18) }),
  ]),

  // Telling something.
  set('title', 'story', 'quote', 'Quote', [1080, 560], 'middle', 0.84, () => [
    words('Mark', 30, -20, 300, 300, '“', { fontFamily: DIDONE, fontStyle: 'bold', fill: GOLD, animate: pop(0) }),
    words('Quote', 90, 180, 920, 78, 'Start where you are.\nUse what you have.', { fontFamily: DIDONE, fill: '#ffffff', lineHeight: 1.25, ...letters('rise', 'word', 16, 4) }),
    words('Who', 92, 436, 900, 36, 'Your name', { fontFamily: CLEAN, fill: '#cfc6b0', animate: appear(44, 14) }),
  ], '#22262e', 5),
  set('title', 'story', 'marker-line', 'Marker pen', [1080, 300], 'middle', 0.86, () => [
    words('Line', 20, 40, 1040, 96, 'Remember this part.', { ...mid, fontFamily: CLEAN, fontStyle: 'bold', fill: '#17140e', letterSpacing: -2, ...letters('marker', 'word', 12, 6, '#ffdf3d') }),
    words('Small', 20, 190, 1040, 42, 'it matters later', { ...mid, fontFamily: SCRIPTED, fill: '#57503f', animate: appear(36, 12) }),
  ], '#f5efe1'),
  set('title', 'story', 'chapter', 'Chapter', [1080, 420], 'middle', 0.8, () => [
    words('Number', 0, 0, 1080, 230, '01', { ...mid, fontFamily: DIDONE, fill: GOLD, animate: { opacity: [[0, 0], [20, 1]], y: [[0, 40, GLIDE], [30, 0]] } }),
    words('Title', 0, 260, 1080, 76, 'Where it began', { ...mid, fontFamily: DIDONE, fill: '#ffffff', ...letters('fade', 'letter', 14, 1) }),
  ], '#1b1e26'),
  set('title', 'story', 'typed-note', 'Typed note', [1080, 260], 'middle', 0.86, () => [
    rect('Paper', 0, 10, 1080, 240, '#0d1117', { cornerRadius: 26, opacity: 0.88, strokeColor: '#2f3947', strokeWidth: 2, animate: appear(0, 8) }),
    ...times(3, (index) => circle(`Dot ${index + 1}`, 50 + index * 38, 56, 20, ['#ff5f57', '#febc2e', '#28c840'][index], { animate: appear(4, 6) })),
    words('Typed', 46, 118, 990, 60, '> make something today', { fontFamily: CODE, fill: '#8ff0b4', reveal: 1, animate: { reveal: [[10, 0, 'linear'], [64, 1]] } }),
  ], '#39424f'),
  set('title', 'story', 'thanks', 'Thank you', [1200, 440], 'middle', 0.8, () => [
    words('Thanks', 0, 20, 1200, 220, 'Thank you', { ...mid, fontFamily: 'Pinyon Script, Snell Roundhand, cursive', fill: '#fff6df', reveal: 1, animate: { reveal: [[0, 0, 'easeInOut'], [48, 1]] } }),
    words('For', 0, 310, 1200, 40, 'FOR WATCHING', { ...mid, fontFamily: CLEAN, fill: '#d8c48f', letterSpacing: 32, animate: appear(40, 20) }),
  ], '#241d14'),
  set('title', 'story', 'date-place', 'Date and place', [1080, 520], 'middle', 0.8, () => [
    words('Day', 0, 0, 1080, 44, 'SATURDAY', { ...mid, fontFamily: CLEAN, fill: '#e9dcc0', letterSpacing: 34, animate: appear(0, 16) }),
    words('Date', 340, 80, 400, 210, '20', { ...mid, fontFamily: DIDONE, fill: '#ffffff', animate: pop(10) }),
    rect('Left', 120, 184, 200, 2, GOLD, { animate: grow('width', 200, 16, 20) }), rect('Right', 760, 184, 200, 2, GOLD, { animate: grow('width', 200, 16, 20) }),
    words('Month', 0, 306, 1080, 60, 'November', { ...mid, fontFamily: DIDONE, fill: '#ffffff', animate: appear(22, 14) }),
    words('Place', 0, 420, 1080, 38, 'Garden House, 4 in the afternoon', { ...mid, fontFamily: CLEAN, fill: '#d9cfb8', animate: slide('y', 420, 30, 28) }),
  ], '#30281c'),

  // Selling something.
  set('title', 'promo', 'sale-title', 'Big sale', [1080, 600], 'middle', 0.84, () => [
    outline('burst', 'Badge', 250, 10, 580, 580, '#ffd21f', { ...lift(30, 16), animate: { ...pop(0), rotation: [[0, -40, GLIDE], [24, 0, 'linear'], [119, 14]] } }),
    words('Percent', 250, 170, 580, 200, '50%', { ...mid, fontFamily: TALL, fill: '#c81e1e', animate: pop(8) }),
    words('Off', 250, 370, 580, 64, 'OFF TODAY', { ...mid, fontFamily: HEAVY, fill: '#17120a', animate: appear(16) }),
  ], '#b3202a'),
  set('title', 'promo', 'new-drop', 'Just in', [1080, 330], 'middle', 0.86, () => [
    rect('Pill', 380, 10, 320, 70, '#17120a', { cornerRadius: 35, animate: pop(0) }),
    words('Tag', 380, 25, 320, 34, 'JUST IN', { ...mid, fontFamily: HEAVY, fill: '#ffd21f', letterSpacing: 6, animate: appear(6) }),
    words('Product', 0, 110, 1080, 140, 'The new season', { ...mid, fontFamily: DIDONE, fontStyle: 'italic', fill: '#17120a', ...letters('rise', 'word', 16, 5) }),
  ], '#f1e4cd'),

  // Pointing at something.
  set('graphic', 'point', 'arrow-bob', 'Bobbing arrow', [360, 420], 'middle', 0.3, () => [
    outline('arrow', 'Arrow', 60, 90, 240, 190, '#ffd21f', { rotation: 90, ...lift(24, 12), animate: { y: [[0, 60, 'easeInOut'], [15, 120, 'easeInOut'], [30, 60, 'easeInOut'], [45, 120, 'easeInOut'], [60, 60, 'easeInOut'], [75, 120, 'easeInOut'], [90, 60, 'easeInOut'], [105, 120, 'easeInOut'], [119, 60]], opacity: [[0, 0], [6, 1]] } }),
  ]),
  set('graphic', 'point', 'ring', 'Red ring', [620, 420], 'middle', 0.5, () => [
    circle('Ring', 310, 210, 560, '#ff000000', { y: 30, height: 360, strokeColor: '#ff3b30', strokeWidth: 16, rotation: -5, animate: { scale: [[0, 1.5, GLIDE], [14, 1, 'easeInOut'], [30, 1.05, 'easeInOut'], [46, 1]], opacity: [[0, 0], [8, 1]] } }),
  ]),
  set('graphic', 'point', 'corners', 'Focus frame', [700, 500], 'middle', 0.6, () => body([
    ...([[0, 0, 0], [1, 0, 90], [1, 1, 180], [0, 1, 270]] as const).flatMap(([right, low]) => [
      rect('Corner', right ? 570 : 20, low ? 470 : 20, 110, 10, '#ffffff'), rect('Corner', right ? 670 : 20, low ? 370 : 20, 10, 110, '#ffffff'),
    ]),
  ], [[0, { scale: 1.5, opacity: 0 }], [16, { scale: 1, opacity: 1 }], [40, { scale: 1.04 }, 'easeInOut'], [64, { scale: 1 }, 'easeInOut']])),
  set('graphic', 'point', 'tap', 'Tap', [420, 420], 'middle', 0.32, () => [
    ...times(3, (index) => circle(`Ripple ${index + 1}`, 210, 210, 360, '#ffffff00', { strokeColor: '#ffffff', strokeWidth: 8, animate: { scale: [[index * 34, 0.15, GLIDE], [index * 34 + 33, 1]], opacity: [[index * 34, 0.95, 'linear'], [index * 34 + 33, 0]] } })),
    circle('Finger', 210, 210, 110, '#ffffff', { opacity: 0.92, ...lift(26, 10), animate: { scale: times(3, (index) => [[index * 34, 0.8], [index * 34 + 10, 1.05], [index * 34 + 30, 1]] as [number, number][]).flat() } }),
  ], '#2f5b57'),
  set('graphic', 'point', 'speech-pop', 'Speech bubble', [620, 420], 'middle', 0.5, () => [
    outline('speech', 'Bubble', 30, 20, 560, 380, '#ffffff', { ...lift(30, 14), animate: pop(0) }),
    words('Words', 60, 105, 500, 92, 'Wait, what?', { ...mid, fontFamily: HEAVY, fill: NIGHT, animate: appear(10) }),
  ], '#4b6cb7'),
  set('graphic', 'point', 'underline', 'Underline', [900, 120], 'middle', 0.6, () => [
    rect('Stroke', 20, 34, 860, 20, '#ffd21f', { cornerRadius: 10, rotation: -1, animate: grow('width', 860, 0, 16) }), rect('Stroke 2', 120, 72, 700, 14, '#ffd21f', { cornerRadius: 7, rotation: 0.6, animate: grow('width', 700, 12, 14) }),
  ]),

  set('graphic', 'promo', 'price-tag', 'Price tag', [560, 300], 'middle', 0.42, () => body([
    rect('Tag', 90, 40, 450, 200, '#e4252f', { cornerRadius: 26, ...lift(34, 16) }), rect('Edge', 40, 69, 142, 142, '#e4252f', { cornerRadius: 18, rotation: 45 }), circle('Hole', 104, 140, 34, '#ffffff'),
    words('Price', 160, 78, 360, 108, '$29', { ...mid, fontFamily: HEAVY, fill: '#ffffff' }),
  ], [[0, { rotation: -24, scale: 0.4, opacity: 0 }], [16, { rotation: 6, scale: 1, opacity: 1 }], [34, { rotation: -4 }, 'easeInOut'], [54, { rotation: 0 }, 'easeInOut']], { x: 104, y: 140 }), '#f1e4cd'),
  set('graphic', 'promo', 'new-badge', 'New badge', [420, 420], 'high', 0.32, () => [
    outline('burst', 'Badge', 20, 20, 380, 380, '#17c37b', { ...lift(26, 12), animate: { rotation: [[0, 0, 'linear'], [119, 60]], scale: [[0, 0.3, GLIDE], [16, 1]] } }),
    words('New', 20, 150, 380, 110, 'NEW', { ...mid, fontFamily: HEAVY, fill: '#ffffff', rotation: -10, animate: pop(6) }),
  ], '#f1e4cd'),
  set('graphic', 'promo', 'follow', 'Follow button', [640, 200], 'low', 0.46, () => [
    rect('Button', 20, 30, 600, 140, '#2d7bff', { cornerRadius: 70, ...lift(36, 16), animate: { ...pop(0), fill: [[56, '#2d7bff', 'hold'], [60, '#1d9f5f']] } }),
    { ...words('Follow', 20, 68, 600, 58, 'Follow', { ...mid, fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', animate: appear(8) }), outFrame: 58 },
    { ...words('Following', 20, 68, 600, 58, 'Following', { ...mid, fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff' }), inFrame: 58 },
    circle('Finger', 320, 100, 90, '#ffffff', { opacity: 0.85, animate: { y: [[30, 260, GLIDE], [50, 70, 'easeInOut'], [58, 70, 'easeInOut'], [80, 300]], scale: [[50, 1], [55, 0.72], [60, 1]], opacity: [[30, 0], [36, 0.85, 'hold'], [70, 0.85], [80, 0]] } }),
  ]),
  set('graphic', 'promo', 'stars', 'Five stars', [900, 200], 'middle', 0.6, () => times(5, (index) =>
    outline('star', `Star ${index + 1}`, 30 + index * 172, 24, 152, 146, '#ffc531', { ...lift(18, 8), animate: { scale: [[index * 6, 0.2, GLIDE], [index * 6 + 14, 1]], rotation: [[index * 6, -80, GLIDE], [index * 6 + 14, 0]], opacity: [[index * 6, 0], [index * 6 + 4, 1]] } }))),
  set('graphic', 'promo', 'hearts', 'Rising hearts', [420, 700], 'middle', 0.44, () => times(7, (index) => {
    const at = index * 12
    const size = 70 + ((index * 37) % 60)
    const x = 40 + ((index * 97) % 270)
    return outline('heart', `Heart ${index + 1}`, x, 600, size * 1.1, size, ['#ff2d55', '#ff6b8b', '#ff8fa8'][index % 3], { opacity: 0, animate: { y: [[at, 620, 'easeOut'], [at + 46, 40 + (index % 3) * 60]], x: [[at, x, 'easeInOut'], [at + 23, x + (index % 2 ? 40 : -40), 'easeInOut'], [at + 46, x]], opacity: [[at, 0], [at + 6, 1, 'linear'], [at + 32, 1], [at + 46, 0]], rotation: [[at, -12, 'easeInOut'], [at + 46, 12]] } })
  })),

  set('graphic', 'data', 'progress', 'Progress bar', [1000, 190], 'low', 0.8, () => [
    words('Label', 20, 10, 700, 46, 'Almost there', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', animate: appear(0) }),
    rect('Track', 20, 90, 960, 46, '#ffffff', { cornerRadius: 23, opacity: 0.22 }), rect('Bar', 20, 90, 790, 46, GOLD, { cornerRadius: 23, ...fade('#f6dd94', '#c18f1e', 0), animate: { width: [[4, 46, GLIDE], [70, 790]] } }),
    words('Percent', 780, 10, 200, 46, '82%', { align: 'right', fontFamily: CLEAN, fontStyle: 'bold', fill: GOLD, animate: appear(50) }),
  ]),
  set('graphic', 'data', 'bars', 'Growing bars', [900, 620], 'middle', 0.72, () => times(5, (index) => {
    const height = [180, 260, 230, 380, 520][index]
    return rect(`Bar ${index + 1}`, 50 + index * 168, 580 - height, 128, height, index === 4 ? '#ff7a45' : '#7fb0dd', { cornerRadius: 18, animate: { height: [[index * 5, 4, GLIDE], [index * 5 + 28, height]], y: [[index * 5, 576, GLIDE], [index * 5 + 28, 580 - height]] } })
  }), '#101b2c'),
  set('graphic', 'data', 'checks', 'Check list', [900, 520], 'middle', 0.74, () => ['Free delivery', 'Made by hand', 'Two year warranty'].flatMap((line, index) => [
    circle(`Dot ${index + 1}`, 75, 85 + index * 170, 96, '#17c37b', { animate: pop(index * 14) }), outline('check', `Tick ${index + 1}`, 51, 64 + index * 170, 50, 44, '#ffffff', { animate: pop(index * 14 + 6) }),
    words(`Line ${index + 1}`, 160, 52 + index * 170, 720, 60, line, { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', animate: slide('x', 160, 60, index * 14 + 2) }),
  ])),
  set('graphic', 'data', 'count-in', '3, 2, 1', [500, 500], 'middle', 0.5, () => [
    circle('Plate', 250, 250, 440, '#101218', { opacity: 0.72, strokeColor: GOLD, strokeWidth: 10 }),
    ...['3', '2', '1'].map((digit, index) => ({ ...words(digit, 0, 96, 500, 250, digit, { ...mid, fontFamily: TALL, fill: '#ffffff', animate: { scale: [[index * 30, 1.9, GLIDE], [index * 30 + 12, 1]], opacity: [[index * 30, 0], [index * 30 + 5, 1, 'hold'], [index * 30 + 24, 1], [index * 30 + 30, 0]] } }), inFrame: index * 30, outFrame: index * 30 + 30 })),
  ], '#59452a', 3),

  set('graphic', 'screen', 'rec', 'Recording', [1600, 900], 'middle', 0.96, () => [
    circle('Red', 90, 90, 40, '#ff2d2d', { animate: { opacity: times(8, (index) => [[index * 15, index % 2 ? 0 : 1, 'hold']] as [number, number, 'hold'][]).flat() } }), words('Rec', 124, 66, 300, 44, 'REC', { fontFamily: CODE, fontStyle: 'bold', fill: '#ffffff' }),
    words('Quality', 1180, 66, 350, 44, '4K  60', { align: 'right', fontFamily: CODE, fill: '#ffffff' }),
    ...([[0, 0], [1, 0], [1, 1], [0, 1]] as const).flatMap(([right, low]) => [rect('Edge', right ? 1470 : 30, low ? 866 : 30, 100, 4, '#ffffff', { opacity: 0.85 }), rect('Edge', right ? 1566 : 30, low ? 770 : 30, 4, 100, '#ffffff', { opacity: 0.85 })]),
  ]),
  set('graphic', 'screen', 'message', 'Phone message', [940, 230], 'high', 0.84, () => body([
    rect('Card', 10, 20, 920, 190, '#f7f7f9', { cornerRadius: 46, opacity: 0.96, ...lift(50, 22) }), rect('Icon', 44, 60, 110, 110, '#17c37b', { cornerRadius: 28, ...fade('#4be08f', '#0ea75a') }), outline('speech', 'Bubble', 68, 86, 62, 58, '#ffffff'),
    words('From', 184, 56, 520, 44, 'Mum', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#14161c' }), words('Text', 184, 114, 720, 42, 'Are you eating well?', { fontFamily: CLEAN, fill: '#3a3f4a' }), words('Now', 760, 58, 140, 32, 'now', { align: 'right', fontFamily: CLEAN, fill: '#8b909c' }),
  ], [[0, { y: -260, opacity: 0 }], [16, { y: 12, opacity: 1 }], [24, { y: 0 }, 'easeInOut']]), '#7d8fb3'),
  set('graphic', 'screen', 'sound-bars', 'Sound bars', [900, 260], 'low', 0.6, () => times(15, (index) => {
    const tall = (step: number) => 40 + Math.abs(Math.sin(index * 1.7 + step * 2.3)) * 180
    return rect(`Bar ${index + 1}`, 24 + index * 58, 130, 34, 60, '#ffffff', { cornerRadius: 17, ...fade('#f6dd94', '#d08b2a'), animate: { height: times(13, (step) => [step * 10, tall(step), 'easeInOut']), y: times(13, (step) => [step * 10, 130 - tall(step) / 2, 'easeInOut']) } })
  })),
]

/** The set by itself, as the list shows it. */
export function setProject(item: LayerSet): Project {
  const [w, h] = item.box
  const [width, height] = [Math.round(Math.max(w * 1.12, h * 1.5)), Math.round(Math.max(h * 1.12, w * 0.62))]
  return assemble(item.name, item.seconds * 30, item.back, item.make().map((layer) => fitted(layer, 1, (width - w) / 2, (height - h) / 2)), { width, height })
}

function fitted(layer: Layer, k: number, left: number, top: number, time = 1): Layer {
  const map: Partial<Record<keyof KeyframeTracks, (value: number) => number>> = { x: (value) => left + value * k, y: (value) => top + value * k, width: (value) => value * k, height: (value) => value * k }
  const tracks = Object.fromEntries(Object.entries(layer.animation.tracks).map(([property, track]) => [property, track?.map((key) => ({ ...key, frame: Math.round(key.frame * time), value: map[property as keyof KeyframeTracks]?.(key.value) ?? key.value }))])) as KeyframeTracks
  return {
    ...layer,
    x: left + layer.x * k,
    y: top + layer.y * k,
    width: Math.max(1, layer.width * k),
    height: Math.max(1, layer.height * k),
    strokeWidth: layer.strokeWidth * k,
    shadow: layer.shadow && { ...layer.shadow, blur: Math.min(LIMITS.maxShadowBlur, layer.shadow.blur * k), offsetX: layer.shadow.offsetX * k, offsetY: layer.shadow.offsetY * k },
    ...(layer.solid ? { solid: { ...layer.solid, depth: clamp(layer.solid.depth * k, 1, LIMITS.maxSolidDepth), edge: clamp(layer.solid.edge * k, 0, LIMITS.maxSolidDepth / 4) } } : {}),
    ...(layer.tiltAround ? { tiltAround: { x: layer.tiltAround.x * k, y: layer.tiltAround.y * k } } : {}),
    ...(layer.type === 'text' ? { fontSize: clamp(layer.fontSize * k, LIMITS.minFontSize, LIMITS.maxFontSize) } : {}),
    ...(layer.type === 'rectangle' ? { cornerRadius: layer.cornerRadius * k } : {}),
    animation: { tracks },
  } as Layer
}

/** The set's layers at the right size and place in a canvas, from `frame` on. */
export function placeSet(item: LayerSet, { width, height, fps, durationFrames, frame }: { width: number; height: number; fps: number; durationFrames: number; frame: number }): Layer[] {
  const [w, h] = item.box
  const k = Math.min((width * item.share) / w, (height * 0.8) / h, (Math.min(width, height) * item.share * 1.5) / w)
  const left = (width - w * k) / 2
  const room = height - h * k
  const top = item.at === 'low' ? room - height * 0.1 : item.at === 'high' ? height * 0.08 : room / 2
  const length = Math.round(item.seconds * fps)
  const start = clamp(Math.round(frame), 0, Math.max(0, durationFrames - Math.min(length, durationFrames)))
  const time = fps / 30
  const groupId = createId()
  return item.make().map((layer) =>
    moveInTime({ ...fitted(layer, k, left, top, time), groupId, inFrame: Math.round(layer.inFrame * time), outFrame: Math.round((layer.outFrame ?? item.seconds * 30) * time) }, start),
  )
}
