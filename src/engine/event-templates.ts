import { NEUTRAL_ADJUST } from './layer-looks'
import { createId } from '../utils/id'
import { assemble, build } from './template-parts'
import type { LayerSpec, Tracks } from './template-parts'
import { PHOTO_SLOT } from './photo-slot'
import { replacePicture } from './picture-frames'
import { createImageLayer } from './project-factory'
import { createTransition } from './transitions'
import type { TransitionId } from './transitions'
import type { Layer } from './types'

/** Vertical templates for celebrations and small businesses, made to be filled with the user's photos. */

export const REEL = { width: 1080, height: 1920 }
export const SERIF = 'Bodoni Moda Variable, Bodoni MT, Didot, Georgia, serif'
export const SCRIPT = 'Caveat Variable, Segoe Script, Bradley Hand, cursive'
const HEAVY = 'Archivo Black, Arial Black, Arial, sans-serif'
const TALL = 'Anton, Impact, Haettenschweiler, sans-serif'

interface Frame {
  x: number
  y: number
  width: number
  height: number
}

/** A frame for one of the user's photos. */
export function photo(name: string, frame: Frame, spec: LayerSpec & { radius?: number } = {}): Layer {
  const { radius = 0, animate, ...props } = spec
  const slot = { ...createImageLayer(PHOTO_SLOT, { name, ...frame }), crop: radius > 0 ? { left: 0, top: 0, right: 0, bottom: 0, radius } : null }
  // Animation is written for the frame first, so replacing the photo moves it along.
  const animated = build('rectangle', name, { ...frame, animate })
  return { ...replacePicture({ ...slot, animation: animated.animation }, PHOTO_SLOT), name, ...props } as Layer
}

export const text = (name: string, y: number, fontSize: number, content: string, spec: LayerSpec = {}) =>
  build('text', name, { x: 90, y, width: 900, height: Math.ceil(fontSize * 1.2), fontSize, align: 'center', text: content, ...spec })

/** Comes up into place from `frame` on. */
export const rise = (y: number, frame: number, distance = 70): Tracks => ({ y: [[frame, y + distance], [frame + 18, y]], opacity: [[frame, 0], [frame + 14, 1]] })
export const pop = (frame: number): Tracks => ({ scale: [[frame, 0.3, [0.34, 1.56, 0.64, 1]], [frame + 16, 1]], opacity: [[frame, 0], [frame + 6, 1]] })
export const drift = (from: number, to: number, start = 1, end = 1.1): Tracks => ({ scale: [[from, start, 'linear'], [to, end]] })

export const cut = (id: TransitionId, frame: number, durationFrames: number, fill?: string): Layer[] =>
  createTransition(id, { frame, fps: 30, durationFrames, ...REEL }).map((layer) => (fill ? { ...layer, fill } : layer))

/** A woven band across the canvas, after kente cloth. */
function wovenBand(y: number, height: number, colors: readonly string[], props: LayerSpec = {}): Layer[] {
  const blocks = 12
  const width = REEL.width / blocks
  const groupId = createId()
  return Array.from({ length: blocks }, (_, index) => [
    build('rectangle', 'Woven band', { x: index * width, y, width: width + 1, height, fill: colors[index % colors.length], groupId, ...props }),
    build('rectangle', 'Woven band', { x: index * width + width * 0.3, y: y + (index % 2 ? height * 0.14 : height * 0.56), width: width * 0.4, height: height * 0.3, fill: colors[(index + 2) % colors.length], groupId, ...props }),
  ]).flat()
}

function confetti(colors: readonly string[], durationFrames: number): Layer[] {
  const groupId = createId()
  return Array.from({ length: 16 }, (_, index) => {
    const x = ((index * 397) % 1040) + 10
    const start = (index * 23) % 60
    const size = 18 + ((index * 7) % 18)
    return build(index % 3 === 0 ? 'circle' : 'rectangle', 'Confetti', {
      x,
      width: size,
      height: index % 3 === 0 ? size : size * 1.8,
      fill: colors[index % colors.length],
      groupId,
      animate: { y: [[start, -80 - index * 12, 'linear'], [Math.min(durationFrames - 1, start + 130), 2000]], rotation: [[start, 0, 'linear'], [Math.min(durationFrames - 1, start + 130), index % 2 ? 540 : -400]] },
    })
  })
}

const KENTE = ['#f2b705', '#0b7a3b', '#c8102e', '#111111'] as const

export const birthday = () => {
  const length = 210
  const cream = '#fff3dc'
  return assemble('Birthday', length, '#c7352b', [
    build('rectangle', 'Backdrop', { x: 0, y: 0, width: 1080, height: 1920, fill: '#e2503f', gradient: { type: 'radial', angle: 0, color: '#9e1f1c', startOpacity: 1, endOpacity: 1 } }),
    ...Array.from({ length: 9 }, (_, index) => build('circle', 'Balloon', { x: [-60, 830, 40, 900, 420, 720, 150, 980, 560][index], y: 2000, width: 170 + (index % 3) * 46, height: 200 + (index % 3) * 54, fill: ['#ffd12e', cream, '#2f6fde', '#1f9d6b'][index % 4], solid: { material: 'gloss', depth: 120, edge: 60, light: 0, floor: 0 }, tiltY: index % 2 ? -18 : 18, outFrame: 146, animate: { y: [[index * 7, 2000, 'linear'], [146, -700 - index * 60]], x: [[0, [-60, 830, 40, 900, 420, 720, 150, 980, 560][index], 'easeInOut'], [70, [-60, 830, 40, 900, 420, 720, 150, 980, 560][index] + 50, 'easeInOut'], [146, [-60, 830, 40, 900, 420, 720, 150, 980, 560][index]]] } })),
    build('circle', 'Sun', { x: 140, y: 290, width: 800, height: 800, fill: '#ffb92e', outFrame: 78, solid: { material: 'gloss', depth: 60, edge: 18, light: 0, floor: 0 }, shadow: { color: '#4a0f0a', blur: 60, offsetX: 0, offsetY: 30 }, animate: { ...pop(0), tiltY: [[0, -50, 'easeOut'], [40, 0]] } }),
    photo('Photo 1', { x: 200, y: 350, width: 680, height: 680 }, { radius: 1, outFrame: 78, strokeColor: cream, strokeWidth: 14, animate: pop(5) }),
    text('Happy', 1150, 150, 'Happy birthday', { fontFamily: SCRIPT, fontStyle: 'bold', fill: '#ffe3a6', x: 40, width: 1000, outFrame: 78, animate: rise(1150, 14) }),
    text('Name', 1330, 168, 'Princess', { fontFamily: HEAVY, fontStyle: 'bold', fill: cream, x: 40, width: 1000, outFrame: 78, solid: { material: 'gloss', depth: 46, edge: 8, light: 0, floor: 0 }, shadow: { color: '#4a0f0a', blur: 40, offsetX: 0, offsetY: 24 }, tiltX: -8, animate: { ...rise(1330, 22), tiltY: [[22, -60, 'easeOut'], [56, -14]] } }),
    build('rectangle', 'Card', { x: 110, y: 230, width: 720, height: 780, fill: cream, rotation: -5, inFrame: 78, outFrame: 146, shadow: { color: '#4a0f0a', blur: 40, offsetX: 0, offsetY: 16 } }),
    photo('Photo 2', { x: 145, y: 265, width: 650, height: 620 }, { rotation: -5, inFrame: 78, outFrame: 146 }),
    build('rectangle', 'Card', { x: 260, y: 930, width: 720, height: 780, fill: cream, inFrame: 78, outFrame: 146, shadow: { color: '#4a0f0a', blur: 40, offsetX: 0, offsetY: 16 }, animate: { rotation: [[92, 14], [110, 4]], x: [[92, 1120], [110, 260]] } }),
    photo('Photo 3', { x: 295, y: 965, width: 650, height: 620 }, { inFrame: 78, outFrame: 146, animate: { rotation: [[92, 14], [110, 4]], x: [[92, 1155], [110, 295]] } }),
    text('Wish', 640, 92, 'Wishing you joy, good health and many more years', { fontFamily: SERIF, fontStyle: 'bold', fill: cream, height: 440, inFrame: 146, animate: rise(640, 156) }),
    text('From', 1180, 54, 'With love from all of us', { fill: '#ffd98a', inFrame: 146, animate: rise(1180, 172) }),
    ...confetti(['#ffd12e', cream, '#1f9d6b', '#2f6fde'], length),
    ...cut('circle', 78, length, '#ffb92e'),
    ...cut('circle', 146, length, '#ffb92e'),
  ], REEL)
}

export const graduation = () => {
  const length = 180
  const gold = '#e8c15a'
  return assemble('Graduation', length, '#0e0e10', [
    photo('Photo 1', { x: 0, y: 0, width: 1080, height: 1920 }, { outFrame: 100, animate: drift(0, 99) }),
    build('rectangle', 'Shade', { x: 0, y: 760, width: 1080, height: 1160, fill: '#000000', gradient: { type: 'linear', angle: 90, color: '#0b0a08', startOpacity: 0, endOpacity: 1 }, outFrame: 100 }),
    text('Class', 1190, 50, 'CLASS OF 2027', { fontFamily: 'Geist Variable, Segoe UI, sans-serif', letterSpacing: 12, fontStyle: 'bold', fill: gold, outFrame: 100, animate: rise(1190, 8) }),
    text('Name', 1270, 176, 'Your Name', { fontFamily: SERIF, fontStyle: 'bold', fill: '#ffffff', x: 40, width: 1000, outFrame: 100, animate: rise(1270, 14) }),
    text('Degree', 1510, 54, 'Bachelor of Laws', { fill: '#e9e2d0', outFrame: 100, animate: rise(1510, 22) }),
    build('rectangle', 'Frame', { x: 150, y: 330, width: 780, height: 880, fill: gold, gradient: { type: 'linear', angle: 40, color: '#8a6420', startOpacity: 1, endOpacity: 1 }, cornerRadius: 28, inFrame: 100, animate: pop(100) }),
    photo('Photo 2', { x: 170, y: 350, width: 740, height: 840 }, { radius: 0.05, inFrame: 100, animate: pop(100) }),
    text('Thanks', 1290, 104, 'We did it!', { fontFamily: SERIF, fontStyle: 'italic bold', fill: gold, inFrame: 100, animate: rise(1290, 112) }),
    text('Message', 1450, 50, 'Thank you to my family, my friends and everyone who believed in me', { fill: '#ffffff', height: 180, inFrame: 100, animate: rise(1450, 122) }),
    ...wovenBand(0, 96, KENTE),
    ...wovenBand(1824, 96, KENTE),
    ...cut('flashWhite', 100, length),
  ], REEL)
}

export const wedding = () => {
  const length = 210
  const green = '#1f3b2d'
  const gold = '#a9812f'
  return assemble('Wedding', length, '#f7f1e6', [
    build('rectangle', 'Border', { x: 48, y: 48, width: 984, height: 1824, fill: '#f7f1e6', strokeColor: gold, strokeWidth: 4, outFrame: 110 }),
    photo('Photo 1', { x: 190, y: 190, width: 700, height: 930 }, { radius: 0.9, outFrame: 110, animate: { opacity: [[0, 0], [24, 1]], ...drift(0, 109, 1.05, 1) } }),
    text('Families', 1190, 40, 'Together with their families', { fontFamily: SERIF, fontStyle: 'italic', fill: green, outFrame: 110, animate: rise(1190, 16, 40) }),
    text('Couple', 1270, 128, 'Ama & Kofi', { fontFamily: SERIF, fontStyle: 'bold', fill: green, x: 40, width: 1000, outFrame: 110, animate: rise(1270, 24, 40) }),
    build('rectangle', 'Line', { y: 1450, height: 3, fill: gold, outFrame: 110, animate: { x: [[34, 540], [60, 390]], width: [[34, 1], [60, 300]] } }),
    text('Invite', 1490, 46, 'invite you to celebrate their wedding', { fontFamily: SERIF, fill: green, outFrame: 110, animate: rise(1490, 40, 40) }),
    photo('Photo 2', { x: 0, y: 0, width: 1080, height: 1920 }, { inFrame: 110, animate: drift(110, 209) }),
    build('rectangle', 'Tint', { x: 0, y: 0, width: 1080, height: 1920, fill: '#12251b', opacity: 0.55, inFrame: 110 }),
    text('Save', 640, 116, 'Save the date', { fontFamily: SCRIPT, fill: '#f3dfae', x: 40, width: 1000, inFrame: 110, animate: rise(640, 122, 40) }),
    text('Date', 850, 92, '12 December 2027', { fontFamily: SERIF, fontStyle: 'bold', fill: '#ffffff', x: 40, width: 1000, inFrame: 110, animate: rise(850, 132, 40) }),
    text('Place', 1000, 50, 'Name of the venue, city', { fontFamily: SERIF, fill: '#ffffff', inFrame: 110, animate: rise(1000, 142, 40) }),
    ...cut('fadeBlack', 110, length, '#f7f1e6'),
  ], REEL)
}

export const shopPromo = () => {
  const length = 180
  const ink = '#141414'
  return assemble('Shop promo', length, '#ffcf24', [
    build('rectangle', 'Panel', { x: 0, y: 0, width: 1080, height: 1180, fill: '#0c7a55' }),
    text('New', 130, 190, 'NEW IN', { fontFamily: TALL, fill: '#ffcf24', animate: rise(130, 0) }),
    photo('Product 1', { x: 140, y: 400, width: 800, height: 900 }, { radius: 0.08, outFrame: 92, animate: pop(6), shadow: { color: '#05261b', blur: 50, offsetX: 0, offsetY: 24 } }),
    photo('Product 2', { x: 140, y: 400, width: 800, height: 900 }, { radius: 0.08, inFrame: 92, animate: { x: [[92, 1100], [110, 140]] }, shadow: { color: '#05261b', blur: 50, offsetX: 0, offsetY: 24 } }),
    build('circle', 'Price tag', { x: 690, y: 1080, width: 330, height: 330, fill: '#d8331f', animate: pop(24) }),
    build('text', 'Price', { x: 690, y: 1185, width: 330, height: 116, fontSize: 96, fontFamily: HEAVY, fontStyle: 'bold', align: 'center', fill: '#ffffff', text: '$25', animate: pop(28) }),
    build('text', 'Product', { x: 80, y: 1350, width: 600, height: 212, fontSize: 88, fontFamily: HEAVY, fontStyle: 'bold', fill: ink, text: 'Your product', animate: rise(1350, 14) }),
    text('Reason', 1580, 46, 'Say why people love it, in one line', { x: 80, width: 920, align: 'left', fill: ink, animate: rise(1580, 22) }),
    build('rectangle', 'Order bar', { x: 80, y: 1680, width: 920, height: 128, fill: ink, cornerRadius: 64, animate: rise(1680, 34) }),
    text('Order', 1717, 48, 'Order on WhatsApp: 000 000 000', { fontStyle: 'bold', fill: '#ffffff', animate: rise(1717, 34) }),
  ], REEL)
}

export const churchEvent = () => {
  const length = 180
  const light = '#ffe7ad'
  return assemble('Church event', length, '#101c3a', [
    photo('Photo 1', { x: 0, y: 0, width: 1080, height: 1920 }, { adjust: { ...NEUTRAL_ADJUST, brightness: -10, contrast: 10, saturation: -30, vignette: 30 }, animate: drift(0, length - 1, 1.12, 1) }),
    build('rectangle', 'Tint', { x: 0, y: 0, width: 1080, height: 1920, fill: '#101c3a', gradient: { type: 'linear', angle: 90, color: '#101c3a', startOpacity: 0.35, endOpacity: 0.97 } }),
    build('circle', 'Light', { x: 90, y: -520, width: 900, height: 900, fill: '#ffd98a', gradient: { type: 'radial', angle: 0, color: '#ffd98a', startOpacity: 0.75, endOpacity: 0 }, animate: { opacity: [[0, 0.3, 'easeInOut'], [90, 1, 'easeInOut'], [179, 0.5]] } }),
    text('Church', 210, 46, 'NAME OF YOUR CHURCH', { fontStyle: 'bold', fill: light, animate: rise(210, 2) }),
    text('Event', 780, 170, 'Sunday\nService', { fontFamily: SERIF, fontStyle: 'bold', fill: '#ffffff', x: 40, width: 1000, height: 408, animate: rise(780, 10) }),
    text('Theme', 1215, 58, 'Theme: Grace for a new season', { fontFamily: SERIF, fontStyle: 'italic', fill: light, animate: rise(1215, 24) }),
    build('rectangle', 'Details', { x: 90, y: 1390, width: 900, height: 270, fill: '#ffffff', cornerRadius: 28, animate: rise(1390, 40) }),
    build('text', 'Time', { x: 140, y: 1428, width: 800, height: 87, fontSize: 72, fontFamily: SERIF, fontStyle: 'bold', align: 'center', fill: '#101c3a', text: 'Sunday, 9:00 AM', animate: rise(1428, 44) }),
    build('text', 'Place', { x: 140, y: 1540, width: 800, height: 56, fontSize: 44, align: 'center', fill: '#3b4869', text: 'Street, area, city', animate: rise(1540, 50) }),
    text('Welcome', 1725, 46, 'Everyone is welcome', { fill: '#ffffff', animate: rise(1725, 64) }),
  ], REEL)
}
