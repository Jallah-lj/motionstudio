import { GLIDE, WHIP } from '../edit-parts'
import { REEL } from '../event-templates'
import { NEUTRAL_ADJUST } from '../layer-looks'
import { assemble } from '../template-parts'
import type { Layer } from '../types'
import type { ProTemplate } from './types'
import { appear, body, circle, CLEAN, DIDONE, during, fade, footprint, HEAVY, letters, lift, pool, rect, shade, slide, slot, solid, SQUARE, TALL, times, WIDE, words } from './parts'

/** Logos, products and titles as solid objects in a photo studio. */

const chromeLogo = () => {
  const length = 150
  return assemble('Chrome logo', length, '#0c0e13', [
    rect('Wall', 0, 0, 1920, 1080, '#10131a', fade('#262c38', '#0a0c11', 90)), pool(960, 420, 1700, '#7d92b8', 0.34, { animate: appear(0, 30) }),
    rect('Floor', 0, 800, 1920, 280, '#0b0d12', fade('#171b24', '#07080b', 90)),
    slot('Your logo', 780, 130, 360, 360, { radius: 1, ...solid('gloss', 46, 9), ...lift(60, 30), tiltX: -6, animate: { scale: [[4, 0.4, GLIDE], [40, 1]], opacity: [[4, 0], [14, 1]], tiltY: [[4, -200, GLIDE], [70, -16, 'easeInOut'], [length - 1, 16]] } }),
    words('Brand', 110, 540, 1700, 260, 'STUDIO', { align: 'center', fontFamily: HEAVY, letterSpacing: 14, fill: '#ffffff', ...solid('chrome', 70, 8, 90), tiltX: -7, animate: { opacity: [[26, 0], [36, 1]], tiltY: [[26, 74, GLIDE], [84, 14, 'easeInOut'], [length - 1, -14]], scale: [[26, 1.25, GLIDE], [84, 1]] } }),
    words('Line', 160, 960, 1600, 40, 'Design that holds its shape', { align: 'center', fontFamily: CLEAN, letterSpacing: 3, fill: '#aab6cc', animate: appear(84, 20) }),
  ], WIDE)
}

const cleanLogo = () => {
  const length = 120
  return assemble('Clean logo', length, '#f3f1ec', [
    rect('Paper', 0, 0, 1920, 1080, '#f3f1ec'),
    ...body([slot('Your logo', 800, 340, 320, 320, { radius: 0.28 })], [[0, { scale: 0, rotation: -90 }], [26, { scale: 1, rotation: 0 }], [40, { x: 0 }, WHIP], [62, { x: -430 }]]),
    ...during(40, null, [words('Brand', 760, 390, 1000, 170, 'Northway', { fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -7, fill: '#14213d', ...letters('rise', 'letter', 16, 2), inFrame: 54 }), words('Line', 768, 580, 1000, 48, 'Freight, faster than you think', { fontFamily: CLEAN, fill: '#5a6478', animate: slide('y', 580, 40, 62) })]),
    rect('Underline', 768, 672, 1, 8, '#e4572e', { inFrame: 70, animate: { width: [[70, 1, GLIDE], [96, 690]] } }),
    rect('Curtain', 0, 0, 1920, 1080, '#14213d', { animate: { y: [[0, 0, WHIP], [20, -1080]] } }),
  ], WIDE)
}

const letterBlocks = () => {
  const length = 150
  const blocks = ['#ff5a3c', '#ffc233', '#18a999', '#3d6bff', '#c653d6']
  return assemble('Letter blocks', length, '#fff4e4', [
    rect('Wall', 0, 0, 1080, 1080, '#ffeed6', fade('#fff8ec', '#ffd9ab', 90)), rect('Table', 0, 700, 1080, 380, '#ffdcb0', fade('#ffd29a', '#ffe9cd', 90)),
    ...blocks.flatMap((color, index) => {
      const x = 66 + index * 196
      const at = index * 7
      return [
        footprint(x + 82, 742, 330, 90, '#8a4a10', 0.55, { animate: appear(at + 16, 8) }),
        ...body([
          rect('Block', x, 548, 164, 164, color, { cornerRadius: 26, ...solid('gloss', 150, 12) }),
          words('Letter', x, 562, 164, 116, 'HELLO'[index], { align: 'center', fontFamily: HEAVY, fill: '#ffffff' }),
        ], [[at, { y: -900, rotation: index % 2 ? 60 : -50, tiltX: 12, tiltY: [26, 14, -2, -16, -28][index] }, [0.4, 0, 0.9, 0.6]], [at + 18, { y: 0, rotation: 0 }, 'easeOut'], [at + 25, { y: -46 }, 'easeIn'], [at + 32, { y: 0 }, 'easeInOut'], [100, { tiltY: [18, 8, 0, -8, -18][index] }, 'easeInOut'], [length - 1, { tiltY: [26, 14, -2, -16, -28][index] }]]),
      ]
    }),
    words('Line', 60, 230, 960, 96, 'New here?', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -4, fill: '#40210a', ...letters('rise', 'word', 14, 4), inFrame: 56 }), words('More', 60, 890, 960, 46, 'Tell us what you are working on', { align: 'center', fontFamily: CLEAN, fill: '#7a4d26', animate: slide('y', 890, 40, 72) }),
  ], SQUARE)
}

const podium = () => {
  const length = 180
  return assemble('Product on a podium', length, '#dfe7dc', [
    rect('Wall', 0, 0, 1080, 1920, '#cfdccb', fade('#e9efe4', '#b7c9b2', 90)), circle('Sun', 540, 780, 900, '#f8fbf3', { opacity: 0.75, animate: { scale: [[0, 0.5, GLIDE], [40, 1]] } }),
    footprint(540, 1500, 1500, 300, '#1f3a26', 0.6), circle('Podium', 540, 1410, 860, '#f5f8f0', { ...solid('matte', 150, 10), tiltX: -74 }), circle('Podium top', 540, 1320, 600, '#e2ebdc', { ...solid('matte', 90, 8), tiltX: -74 }),
    footprint(540, 1296, 660, 90, '#1f3a26', 0.7, { animate: appear(24, 16) }),
    slot('Product', 290, 560, 500, 720, { radius: 0.1, ...solid('gloss', 60, 10), ...lift(60, 40, '#23402a'), animate: { y: [[4, 60, GLIDE], [44, 560]], opacity: [[4, 0], [14, 1]], tiltY: [[4, -150, GLIDE], [80, 24, 'easeInOut'], [length - 1, -24]] } }),
    words('Name', 60, 150, 960, 150, 'Forest serum', { align: 'center', fontFamily: DIDONE, fontStyle: 'bold', letterSpacing: -5, fill: '#1d3b25', ...letters('rise', 'letter', 18, 2), inFrame: 30 }), words('Line', 60, 330, 960, 46, 'Cold pressed. Nothing added.', { align: 'center', fontFamily: CLEAN, fill: '#46644c', animate: appear(56) }),
    rect('Button', 330, 1700, 420, 116, '#1d3b25', { cornerRadius: 58, animate: slide('y', 1700, 80, 70) }), words('Price', 330, 1730, 420, 54, '$32, order now', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fontSize: 44, fill: '#f5f8f0', animate: slide('y', 1733, 80, 70) }),
  ], REEL)
}

const solidWords = () => {
  const length = 150
  const beats: [string, string, string, number][] = [['MAKE', '#ff4d2e', '#ffe9d6', 430], ['IT', '#1d4dff', '#ffd23c', 860], ['MOVE', '#0f0f14', '#c6ff3d', 430]]
  return assemble('3D kinetic words', length, '#ff4d2e', beats.flatMap(([word, back, front, size], index) => {
    const at = index * 40
    const end = index === 2 ? null : at + 40
    return during(at, end, [
      rect('Backdrop', 0, 0, 1080, 1920, back, { animate: { y: [[at, index ? 1920 : 0, GLIDE], [at + 12, 0]] } }), pool(540, 960, 1700, '#ffffff', 0.18),
      words(word, 0, 960 - size * 0.6, 1080, size, word, { align: 'center', fontFamily: TALL, fill: front, ...solid('gloss', 130, 16), ...lift(70, 50), tiltX: -10, animate: { scale: [[at + 2, 0.3, GLIDE], [at + 20, 1, 'linear'], [(end ?? length) - 1, 1.08]], tiltY: [[at + 2, index % 2 ? 130 : -130, GLIDE], [at + 26, index % 2 ? -22 : 22, 'easeInOut'], [(end ?? length) - 1, index % 2 ? -34 : 34]] } }),
      ...(index === 2 ? [words('Line', 60, 1400, 960, 58, 'Your first video, tonight', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', animate: slide('y', 1400, 60, 104) })] : []),
    ])
  }), REEL)
}

const epicTitle = () => {
  const length = 180
  return assemble('Epic 3D title', length, '#050608', [
    slot('Landscape', 0, 0, 1920, 1080, { adjust: { ...NEUTRAL_ADJUST, brightness: -46, contrast: 26, saturation: -30, warmth: 10, vignette: 70, blur: 10, tone: 50, glow: 10, grain: 12 }, animate: { scale: [[0, 1.18, 'linear'], [length - 1, 1.04]] } }),
    ...times(5, (index) => rect('Light ray', 960, -200, 130 + index * 40, 1500, '#ffdca0', { opacity: 0.16, pivot: 'topLeft', gradient: { type: 'linear', angle: 90, color: '#ffdca0', startOpacity: 1, endOpacity: 0 }, animate: { rotation: [[0, 36 - index * 17, 'easeInOut'], [length - 1, 24 - index * 13]] } })),
    pool(960, 560, 1700, '#ffb347', 0.3, { animate: appear(10, 40) }),
    words('Title', 0, 350, 1920, 320, 'EMPIRE', { align: 'center', fontFamily: DIDONE, fontStyle: 'bold', letterSpacing: 16, fill: '#ffffff', strokeColor: '#ffffff', strokeWidth: 6, ...solid('gold', 90, 10, 80), ...lift(80, 30), tiltX: -9, animate: { opacity: [[10, 0], [34, 1]], scale: [[10, 0.72, [0.1, 0.7, 0.2, 1]], [length - 1, 1]], tiltY: [[10, -38, [0.1, 0.7, 0.2, 1]], [length - 1, 12]] } }),
    words('Line', 160, 870, 1600, 44, 'EVERY CROWN HAS A PRICE', { align: 'center', fontFamily: CLEAN, letterSpacing: 14, fill: '#f0dcb4', animate: { opacity: [[76, 0], [106, 1]] } }), rect('Bar', 0, 0, 1920, 120, '#000000'), rect('Bar', 0, 960, 1920, 120, '#000000'),
  ], WIDE)
}

const glassGallery = () => {
  const length = 210
  const slab = (index: number, x: number, y: number, turn: number, at: number): Layer => slot(`Photo ${index}`, x, y, 520, 700, { radius: 0.12, ...solid('gloss', 44, 10), ...lift(70, 50, '#0a0420'), tiltX: -4, animate: { y: [[at, y + 1500, GLIDE], [at + 40, y, 'easeInOut'], [130, y - 26, 'easeInOut'], [length - 1, y]], tiltY: [[at, turn * 4, GLIDE], [at + 52, turn, 'easeInOut'], [length - 1, -turn * 0.8]], rotation: [[at, turn / 3, GLIDE], [at + 40, turn / 9]] } })
  return assemble('Glass gallery', length, '#1a1036', [
    rect('Wall', 0, 0, 1080, 1920, '#231448', fade('#3a1f73', '#0d0820', 70)), pool(860, 420, 1300, '#ff6fae', 0.42, { animate: { x: [[0, 210, 'easeInOut'], [length - 1, 60]] } }), pool(180, 1380, 1400, '#4c8dff', 0.42),
    slab(1, 60, 330, 34, 0), slab(2, 500, 620, -32, 10), slab(3, 170, 960, 26, 20),
    shade(0, 1480, 1080, 440, 90, 0.8, '#0d0820'), words('Title', 70, 110, 940, 150, 'Three days away', { fontFamily: CLEAN, fontStyle: 'bold', fontSize: 112, letterSpacing: -6, fill: '#ffffff', ...letters('rise', 'word', 16, 5), inFrame: 34 }), words('Line', 76, 1760, 900, 50, 'Lakes, lights and one red canoe', { fontFamily: CLEAN, fill: '#e2d8ff', animate: slide('y', 1760, 40, 60) }),
  ], REEL)
}

const balance = () => {
  const length = 180
  const calm = (from: number, to: number): { tiltY: [number, number, 'easeInOut'][] } => ({ tiltY: [[0, from, 'easeInOut'], [90, to, 'easeInOut'], [length - 1, from, 'easeInOut']] })
  return assemble('Shapes in balance', length, '#efe7da', [
    rect('Wall', 0, 0, 1080, 1080, '#ece2d2', fade('#f7f1e6', '#d9c9b0', 80)),
    footprint(540, 936, 1300, 130, '#4a3216', 0.55),
    rect('Base', 220, 800, 640, 110, '#1f3f5b', { cornerRadius: 14, ...solid('matte', 160, 6), ...lift(50, 24, '#4a3216'), animate: calm(20, -20) }),
    circle('Ball', 420, 640, 300, '#e4572e', { ...solid('gloss', 150, 40), ...lift(50, 24, '#4a3216'), animate: { x: [[0, 270, 'easeInOut'], [90, 480, 'easeInOut'], [length - 1, 270]], ...calm(24, -16) } }),
    rect('Beam', 190, 416, 700, 70, '#f2b134', { cornerRadius: 35, ...solid('matte', 90, 10), ...lift(40, 20, '#4a3216'), animate: { rotation: [[0, -9, 'easeInOut'], [90, 9, 'easeInOut'], [length - 1, -9]], ...calm(18, -18) } }),
    rect('Cube', 250, 210, 170, 170, '#2a9d8f', { cornerRadius: 16, ...solid('matte', 150, 8), ...lift(40, 20, '#4a3216'), animate: { y: [[0, 260, 'easeInOut'], [90, 160, 'easeInOut'], [length - 1, 260]], rotation: [[0, -9, 'easeInOut'], [90, 9, 'easeInOut'], [length - 1, -9]], ...calm(34, -10) } }),
    circle('Coin', 760, 310, 150, '#ffffff', { ...solid('gold', 40, 10), ...lift(40, 20, '#4a3216'), animate: { y: [[0, 160, 'easeInOut'], [90, 290, 'easeInOut'], [length - 1, 160]], tiltY: [[0, 0, 'linear'], [length - 1, 360]] } }),
  ], SQUARE)
}

const template = (id: string, name: string, description: string, category: ProTemplate['category'], posterFrame: number, create: ProTemplate['create'], samples?: ProTemplate['samples']): ProTemplate => ({ id, name, description, category, posterFrame, ...(samples ? { photos: true as const, samples } : {}), create })

export const DEPTH: ProTemplate[] = [
  template('epic-3d-title', 'Epic 3D title', 'Solid gold letters in the mist', 'depth', 120, epicTitle, ['desert']),
  template('glass-gallery', 'Glass gallery', 'Three photos on glass that turn', 'depth', 100, glassGallery, ['lake', 'aurora', 'ocean']),
  template('chrome-logo', 'Chrome logo', 'Your logo and name in chrome', 'logos', 100, chromeLogo, ['watch']),
  template('clean-logo', 'Clean logo', 'A calm reveal for a company', 'logos', 100, cleanLogo, ['city']),
  template('letter-blocks', 'Letter blocks', 'Five blocks that drop and bounce', 'type', 90, letterBlocks),
  template('solid-words', '3D kinetic words', 'One solid word on every beat', 'type', 112, solidWords),
  template('product-podium', 'Product on a podium', 'Your product turns in the light', 'products', 100, podium, ['serum']),
  template('shapes-in-balance', 'Shapes in balance', 'A calm loop of wood and paint', 'abstract', 30, balance),
]
