import { GLIDE } from '../edit-parts'
import { REEL } from '../event-templates'
import { assemble } from '../template-parts'
import type { Layer } from '../types'
import type { ProTemplate } from './types'
import { appear, body, circle, CLEAN, DIDONE, during, fade, flames, glow, ground, grow, HEAVY, letters, lift, material, NEUTRAL, prop, rect, shade, slide, slot, SQUARE, TALL, times, WIDE, words } from './parts'

/** Real flames, neon tubes, lightning, gold and candle light. */

const DARK = '#080404'
const glowing = (x: number, y: number, size: number, color: string, strength = 0.6, spec = {}): Layer => circle('Glow', x, y, size, color, { gradient: { type: 'radial', angle: 0, color, startOpacity: strength, endOpacity: 0 }, ...spec })
const embers = (length: number, width: number, height: number, count = 26, color = '#ffb057') => times(count, (index) => {
  const x = (index * 397) % width
  const start = (index * 23) % Math.round(length * 0.6)
  return circle('Ember', x, height, 5 + (index % 4) * 3, color, { animate: { y: [[start, height - (index * 91) % 300, 'linear'], [length - 1, -80 + ((index * 137) % 700)]], x: [[start, x, 'easeInOut'], [length - 1, x + ((index % 7) - 3) * 60]], opacity: [[start, 0], [start + 8, 1], [length - 1, 0]] } })
})

const burningTitle = () => {
  const length = 180
  return assemble('Burning title', length, DARK, [
    rect('Backdrop', 0, 0, 1920, 1080, DARK, fade('#050202', '#3a0d04', 90)), glowing(960, 760, 1900, '#ff4d0a', 0.5, { animate: { scale: times(10, (index): [number, number, 'easeInOut'] => [index * 19, index % 2 ? 1.08 : 0.96, 'easeInOut']) } }),
    ground(WIDE, 340, 55),
    words('Title', 110, 420, 1700, 300, 'UNSTOPPABLE', { align: 'center', fontFamily: TALL, fontSize: 236, letterSpacing: 8, ...fade('#ffffff', '#ffe08a', 90), strokeColor: '#6b1200', strokeWidth: 6, ...flames(260, 72), animate: { opacity: [[6, 0], [26, 1]], scale: [[6, 1.14, GLIDE], [50, 1, 'linear'], [length - 1, 1.05]] } }),
    words('Line', 110, 782, 1700, 48, 'The story begins this winter', { align: 'center', fontFamily: CLEAN, letterSpacing: 4, fill: '#ffe3bd', ...lift(12, 2), animate: appear(50, 20) }),
    ...embers(length, 1920, 1080, 34),
  ], WIDE)
}

const fighter = () => {
  const length = 180
  return assemble('Fire portrait', length, DARK, [
    rect('Backdrop', 0, 0, 1080, 1920, DARK, fade('#0a0202', '#5a1204', 90)), ground(REEL, 1150, 74, '#ff5a0c'),
    ...body([rect('Edge', 180, 330, 720, 960, '#ff8a2a', { cornerRadius: 26, ...flames(360, 70) }), slot('Portrait', 196, 346, 688, 928, { radius: 0.05, adjust: { ...NEUTRAL, contrast: 22, warmth: 24, vignette: 34 } })], [[0, { scale: 1.3, opacity: 0, tiltY: -30 }], [26, { scale: 1, opacity: 1, tiltY: 8 }], [length - 1, { tiltY: -8 }, 'easeInOut']]),
    shade(0, 1050, 1080, 870, 90, 0.94, '#120301'),
    words('Name', 20, 1410, 1040, 176, 'YOUR NAME', { align: 'center', fontFamily: TALL, letterSpacing: 4, ...fade('#ffffff', '#ffb04a', 90), ...lift(30, 8), ...letters('stamp', 'word', 12, 8), inFrame: 28 }),
    rect('Bar', 340, 1650, 400, 8, '#ff7a18', { animate: grow('width', 400, 50) }),
    words('Line', 40, 1682, 1000, 56, 'Born for this moment', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffd9a8', animate: slide('y', 1682, 50, 56) }),
    ...embers(length, 1080, 1920, 30),
  ], REEL)
}

const hotSale = () => {
  const length = 150
  return assemble('Hot sale', length, '#c31208', [
    rect('Backdrop', 0, 0, 1080, 1920, '#d2170a', fade('#f0390e', '#8c0905', 90)),
    ...times(16, (index) => rect('Ray', 540, 690, 1600, 130, '#ffffff', { opacity: 0.07, pivot: 'topLeft', animate: { rotation: [[0, index * 22.5, 'linear'], [length - 1, index * 22.5 + 30]] } })),
    words('Hot', 40, 170, 1000, 330, 'HOT', { align: 'center', fontFamily: TALL, letterSpacing: 10, fill: '#fff2c4', ...flames(280, 66, '#ff9a14'), animate: { scale: [[0, 0.4, GLIDE], [18, 1]] } }),
    words('Sale', 40, 520, 1000, 330, 'SALE', { align: 'center', fontFamily: TALL, letterSpacing: 10, fill: '#ffffff', ...lift(30, 14), animate: { scale: [[8, 0.4, GLIDE], [26, 1]] } }),
    ...body([rect('Card', 170, 900, 740, 640, '#ffffff', { cornerRadius: 36, ...lift(50, 26, '#4a0502') }), slot('Product', 190, 920, 700, 600, { radius: 0.05 })], [[24, { y: 900, rotation: 10 }], [46, { y: 0, rotation: -3 }]]),
    ...body([circle('Badge', 880, 940, 290, '#ffd21f', lift(26, 10, '#4a0502')), words('Percent', 735, 858, 290, 110, '-50%', { align: 'center', fontFamily: TALL, fill: '#8c0905' }), words('Off', 735, 974, 290, 34, 'today only', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#8c0905' })], [[44, { scale: 0, rotation: -120 }], [62, { scale: 1, rotation: 10 }], [100, { scale: 1.08 }, 'easeInOut'], [length - 1, { scale: 1 }, 'easeInOut']]),
    ground(REEL, 260, 62, '#ff8a14'), rect('Button', 220, 1610, 640, 130, '#fff2c4', { cornerRadius: 65, ...lift(24, 10, '#4a0502'), animate: slide('y', 1610, 160, 56) }), words('Button text', 220, 1643, 640, 56, 'Shop before midnight', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#8c0905', animate: slide('y', 1643, 160, 56) }),
  ], REEL)
}

const emberLogo = () => {
  const length = 150
  return assemble('Ember logo', length, '#050303', [
    material('stone', 0, 0, 1920, 1080, { adjust: { ...NEUTRAL, brightness: -30, warmth: 20 } }), glowing(960, 540, 1500, '#ff5a14', 0.42, { animate: { opacity: [[0, 0], [40, 1]], scale: [[0, 0.5], [60, 1]] } }),
    circle('Ring', 960, 430, 420, '#ffffff00', { strokeColor: '#ffb24a', strokeWidth: 16, ...flames(190, 66), animate: { scale: [[0, 0.3, GLIDE], [36, 1]], rotation: [[0, -90, GLIDE], [60, 0]], opacity: [[0, 0], [10, 1]] } }),
    slot('Your logo', 800, 270, 320, 320, { radius: 1, animate: { scale: [[20, 0, GLIDE], [44, 1]] } }),
    words('Brand', 160, 720, 1600, 150, 'YOUR BRAND', { align: 'center', fontFamily: DIDONE, letterSpacing: 22, ...fade('#fff1cf', '#f0a03c', 90), ...letters('fade', 'letter', 18, 3), inFrame: 40 }),
    words('Line', 160, 900, 1600, 40, 'Forged with care', { align: 'center', fontFamily: CLEAN, fill: '#d9b48a', animate: appear(76, 20) }), ...embers(length, 1920, 1080, 22),
  ], WIDE)
}

const neon = () => {
  const length = 180
  const tube = (name: string, y: number, size: number, content: string, color: string, frame: number) => words(name, 40, y, 1000, size, content, { align: 'center', fontFamily: 'Segoe Script, Brush Script MT, Snell Roundhand, cursive', fontStyle: 'bold', fill: '#ffffff', strokeColor: color, strokeWidth: 4, ...glow(color, 60), animate: { opacity: [[frame, 0, 'hold'], [frame + 3, 1, 'hold'], [frame + 6, 0.15, 'hold'], [frame + 10, 1, 'hold'], [frame + 13, 0.3, 'hold'], [frame + 17, 1]] } })
  return assemble('Neon sign', length, '#0d0711', [
    material('brick', 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, brightness: -34, warmth: -20, tint: 20 } }), glowing(540, 560, 1300, '#ff2f9a', 0.42, { animate: appear(20) }), glowing(540, 1340, 1300, '#22c8ff', 0.36, { animate: appear(44) }),
    tube('Open', 360, 230, 'Open', '#ff2f9a', 8), tube('Late', 640, 170, 'till late', '#ff2f9a', 24),
    ...body([rect('Tube', 190, 960, 700, 620, '#ffffff00', { cornerRadius: 40, strokeColor: '#c9f6ff', strokeWidth: 10, ...glow('#22c8ff', 60) }), slot('Photo', 214, 984, 652, 572, { radius: 0.08 })], [[36, { opacity: 0 }, 'hold'], [39, { opacity: 1 }, 'hold'], [42, { opacity: 0.2 }, 'hold'], [47, { opacity: 1 }, 'hold']]),
    words('Address', 60, 1660, 960, 52, '24 Palm Avenue, every night', { align: 'center', fontFamily: CLEAN, fill: '#ffe4f4', ...lift(12, 2), animate: appear(60) }),
  ], REEL)
}

const award = () => {
  const length = 210
  return assemble('Gold award', length, '#080603', [
    rect('Backdrop', 0, 0, 1920, 1080, '#0a0703', fade('#050301', '#33220a', 90)),
    ...times(4, (index) => rect('Spotlight', 480 + index * 320, -120, 220, 1300, '#ffe2a0', { opacity: 0.15, pivot: 'topLeft', gradient: { type: 'linear', angle: 90, color: '#ffe2a0', startOpacity: 1, endOpacity: 0 }, animate: { rotation: [[0, 34 - index * 20, 'easeInOut'], [100, 14 - index * 10, 'easeInOut'], [length - 1, 28 - index * 18]] } })),
    glowing(500, 560, 1100, '#ffc24a', 0.5, { animate: appear(6, 30) }),
    ...body([prop('trophy', 170, 160, 660, lift(60, 30))], [[4, { y: 500, opacity: 0, tiltY: -70 }], [44, { y: 0, opacity: 1, tiltY: 0 }], [length - 1, { tiltY: 16 }, 'easeInOut']]),
    words('Award', 900, 250, 900, 60, 'Best new artist', { fontFamily: DIDONE, fontStyle: 'italic', fill: '#f3d48a', animate: slide('x', 900, 80, 40) }),
    words('Winner', 896, 330, 960, 170, 'Your Name', { fontFamily: DIDONE, fontStyle: 'bold', letterSpacing: -4, ...fade('#fff5d6', '#d79a34', 90), ...letters('rise', 'letter', 20, 3), inFrame: 52 }),
    slot('Winner photo', 900, 580, 330, 330, { radius: 1, strokeColor: '#e9bd62', strokeWidth: 6, animate: { scale: [[70, 0, GLIDE], [92, 1]] } }), words('Year', 1280, 670, 540, 48, 'The 2027 awards\nCity Hall, 14 March', { fontFamily: CLEAN, lineHeight: 1.5, fill: '#e8dcc3', animate: appear(86) }),
    ...times(40, (index) => rect('Confetti', (index * 379) % 1920, -60, 14, 24, ['#f6d98a', '#d79a34', '#fff5d6'][index % 3], { animate: { y: [[44 + (index % 20) * 3, -60, 'linear'], [length - 1, 300 + ((index * 113) % 900)]], rotation: [[44, 0, 'linear'], [length - 1, 360 + index * 30]] } })),
  ], WIDE)
}

const storm = () => {
  const length = 180
  const flash = (frame: number) => rect('Lightning flash', 0, 0, 1920, 1080, '#cfe0ff', { inFrame: frame, outFrame: frame + 12, animate: { opacity: [[frame, 0.85, 'hold'], [frame + 2, 0.1, 'hold'], [frame + 4, 0.7, 'linear'], [frame + 11, 0]] } })
  const bolt = (x: number, frame: number, turn: number) => during(frame, frame + 12, times(7, (index) => { const lean = turn * (index % 2 ? 34 : -26); return rect('Bolt', x + (index % 2 ? 46 : 0) * turn, index * 92 - 20, 10 - index, 122, '#ffffff', { rotation: lean, ...glow('#8fb4ff', 60) }) }))
  return assemble('Storm title', length, '#070b18', [
    slot('Behind', 0, 0, 1920, 1080, { adjust: { ...NEUTRAL, brightness: -44, saturation: -50, contrast: 20, warmth: -50 }, animate: { scale: [[0, 1.12, 'linear'], [length - 1, 1.02]] } }),
    rect('Clouds', 0, 0, 1920, 620, '#0a1024', { gradient: { type: 'linear', angle: 90, color: '#0a1024', startOpacity: 0.95, endOpacity: 0 } }),
    ...bolt(480, 24, 1), flash(24), ...bolt(1400, 76, -1), flash(76),
    ...times(60, (index) => rect('Rain', (index * 211) % 1980, -160, 3, 130, '#b9cdf5', { rotation: 12, opacity: 0.4, animate: { y: times(20, (step): [number, number, 'linear' | 'hold'] => [Math.min(length - 1 - (19 - step), Math.floor(step / 2) * 17 + (step % 2) * 16 + (index % 16)), step % 2 ? 1180 : -160, step % 2 ? 'hold' : 'linear']) } })),
    words('Title', 60, 400, 1800, 250, 'AFTER THE STORM', { align: 'center', fontFamily: TALL, fontSize: 230, letterSpacing: 6, ...fade('#ffffff', '#8ea6d8', 90), ...glow('#6f92e8', 50), inFrame: 26, animate: { scale: [[26, 1.2, GLIDE], [60, 1, 'linear'], [length - 1, 1.04]] } }),
    words('Line', 60, 700, 1800, 46, 'A film about starting again', { align: 'center', fontFamily: CLEAN, letterSpacing: 4, fill: '#d5e0fa', animate: appear(60, 24) }),
  ], WIDE)
}

const memorial = () => {
  const length = 240
  const candle = (x: number, y: number, width: number, delay: number) => { const top = y + width * 0.02; return [glowing(x + width / 2, top - 30, width * 4, '#ffc46a', 0.42, { animate: { opacity: [[delay, 0], [delay + 30, 1]] } }), prop('candle', x, y, width), rect('Flame', x + width / 2 - width * 0.07, top + width * 0.04, width * 0.14, width * 0.08, '#ffc46a', { ...flames(width * 0.62, 34, '#ffb03c', true), animate: { opacity: [[delay, 0], [delay + 20, 1]] } })] }
  return assemble('In loving memory', length, '#0e0b0a', [
    rect('Backdrop', 0, 0, 1080, 1920, '#120e0c', fade('#0a0807', '#33251b', 90)), glowing(540, 760, 1200, '#e8b979', 0.3),
    slot('Portrait', 250, 270, 580, 740, { radius: 1, strokeColor: '#cfa86a', strokeWidth: 6, adjust: { ...NEUTRAL, saturation: -40, warmth: 16, vignette: 24 }, animate: { opacity: [[10, 0], [50, 1]] } }),
    words('In memory', 60, 1070, 960, 50, 'In loving memory of', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', fill: '#d8c3a0', animate: appear(44, 30) }), words('Name', 60, 1140, 960, 110, 'Their Name', { align: 'center', fontFamily: DIDONE, fill: '#fbf3e4', animate: appear(56, 30) }), words('Dates', 60, 1282, 960, 44, '1948 to 2026', { align: 'center', fontFamily: DIDONE, fill: '#d8c3a0', animate: appear(68, 30) }),
    ...candle(120, 1470, 190, 14), ...candle(770, 1470, 190, 28), ...candle(425, 1540, 230, 4),
    words('Verse', 60, 160, 960, 44, 'Always in our hearts', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', fill: '#d8c3a0', animate: appear(90, 40) }),
  ], REEL)
}

const cake = () => {
  const length = 210
  return assemble('Birthday candles', length, '#2b0f3c', [
    rect('Backdrop', 0, 0, 1080, 1920, '#3a1450', fade('#1d0a2c', '#a13a7a', 90)), ...times(22, (index) => glowing((index * 317) % 1080, (index * 211) % 1100, 90 + (index % 5) * 50, ['#ffd27a', '#ff8fc1', '#9bd0ff'][index % 3], 0.5, { animate: { opacity: [[0, 0.2, 'easeInOut'], [50 + (index % 8) * 9, 0.9, 'easeInOut'], [length - 1, 0.3]] } })),
    ...body([rect('Frame', 270, 130, 540, 620, '#fff7ee', { cornerRadius: 26, ...lift(50, 24) }), slot('Birthday photo', 292, 152, 496, 576, { radius: 0.05 })], [[4, { y: -800, rotation: 10 }], [30, { y: 0, rotation: -3 }]]),
    ...times(3, (index) => { const x = 380 + index * 130; const y = 1160 - (index === 1 ? 24 : 0); return [prop('stick', x, y, 62), rect('Candle flame', x + 20, y + 14, 22, 12, '#ffc46a', { ...flames(120, 34, '#ffb03c', true), animate: { opacity: [[34 + index * 8, 0], [42 + index * 8, 1]] } })] }).flat(),
    prop('cake', 150, 1220, 780, lift(50, 26)), glowing(540, 1140, 1000, '#ffd27a', 0.34, { animate: appear(40) }),
    words('Happy', 40, 806, 1000, 150, 'Happy birthday', { align: 'center', fontFamily: 'Segoe Script, Bradley Hand, Snell Roundhand, cursive', fontStyle: 'bold', fontSize: 112, fill: '#ffffff', ...lift(16, 6), ...letters('pop', 'letter', 14, 2), inFrame: 30 }), words('Name', 40, 966, 1000, 80, 'Your Name', { align: 'center', fontFamily: DIDONE, fill: '#ffe0a3', animate: appear(66) }),
  ], REEL)
}

const rocket = () => {
  const length = 180
  return assemble('Rocket launch', length, '#0a1030', [
    rect('Sky', 0, 0, 1080, 1920, '#0a1238', fade('#050818', '#e06a3c', 90)), ...times(50, (index) => circle('Star', (index * 577) % 1080, (index * 263) % 1300, 3 + (index % 3) * 2, '#ffffff', { opacity: 0.8, animate: { y: [[40, (index * 263) % 1300, 'easeIn'], [length - 1, ((index * 263) % 1300) + 260]] } })),
    ...body([rect('Exhaust', 478, 1118, 124, 40, '#ff8a2a', { fire: { height: 420, heat: 82, color: '#ff7a14', only: true, down: true } }), prop('rocket', 370, 520, 340)], [[0, { y: 420 }, 'easeIn'], [40, { y: 380 }, 'easeIn'], [length - 1, { y: -1500 }]]),
    ...times(14, (index) => circle('Smoke', 540 + (index - 6.5) * 100, 1850, 460, '#fff6f0', { gradient: { type: 'radial', angle: 0, color: '#e8d5cc', startOpacity: 1, endOpacity: 0 }, animate: { scale: [[10 + (index % 5) * 4, 0.1, GLIDE], [90 + (index % 5) * 6, 1.3]] } })),
    words('Headline', 40, 170, 1000, 170, 'WE HAVE\nLIFT-OFF', { align: 'center', fontFamily: HEAVY, fontStyle: 'bold', fontSize: 146, lineHeight: 1, letterSpacing: -4, fill: '#ffffff', ...lift(24, 8), ...letters('rise', 'word', 16, 6) }),
    rect('Pill', 230, 1660, 620, 120, '#0a1238', { cornerRadius: 60, animate: slide('y', 1660, 80, 70) }), words('Date', 230, 1690, 620, 52, 'Launching 1 May', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', animate: slide('y', 1690, 80, 70) }),
  ], REEL)
}

const burningPhoto = () => {
  const length = 180
  return assemble('Burning photo', length, '#070302', [
    rect('Backdrop', 0, 0, 1080, 1080, '#0c0403', fade('#050202', '#2c0b03', 90)),
    ...body([slot('Photo in flames', 240, 330, 600, 560, { ...flames(330, 74), radius: 0.03, adjust: { ...NEUTRAL, warmth: 26, contrast: 16, vignette: 30 } })], [[0, { scale: 0.8, opacity: 0, rotation: -5 }], [24, { scale: 1, opacity: 1, rotation: -3 }], [length - 1, { rotation: 3 }, 'easeInOut']]),
    words('Line', 40, 926, 1000, 90, 'Too hot to handle', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', fill: '#ffe3b8', ...lift(14, 4), animate: slide('y', 926, 50, 30) }), ...embers(length, 1080, 1080, 24),
  ], SQUARE)
}

const template = (id: string, name: string, description: string, posterFrame: number, photos: true | undefined, create: ProTemplate['create'], samples?: ProTemplate['samples']): ProTemplate => ({ id, name, description, category: 'fire', posterFrame, photos, samples, create })

export const FIRE: ProTemplate[] = [
  template('fire-portrait', 'Fire portrait', 'Real flames around your picture', 100, true, fighter, ['perfume']),
  template('burning-title', 'Burning title', 'Words that are on fire', 90, undefined, burningTitle),
  template('hot-sale', 'Hot sale', 'A burning offer', 84, true, hotSale, ['collection']),
  template('neon-sign', 'Neon sign', 'Tubes that flicker on', 90, true, neon, ['city']),
  template('rocket-launch', 'Rocket launch', 'Lift-off for something new', 110, undefined, rocket),
  template('burning-photo', 'Burning photo', 'Your picture goes up in flames', 80, true, burningPhoto, ['desert']),
  template('gold-award', 'Gold award', 'A trophy under spotlights', 130, true, award, ['serum']),
  template('birthday-candles', 'Birthday candles', 'A cake with living flames', 110, true, cake, ['collection']),
  template('in-loving-memory', 'In loving memory', 'Quiet candles and a portrait', 140, true, memorial, ['ocean']),
  template('ember-logo', 'Ember logo', 'Your logo in a ring of fire', 100, true, emberLogo, ['perfume']),
  template('storm-title', 'Storm title', 'Rain, thunder and a title', 100, true, storm, ['ocean']),
]
