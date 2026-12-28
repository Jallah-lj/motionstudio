import { GLIDE } from '../edit-parts'
import { REEL } from '../event-templates'
import { assemble } from '../template-parts'
import type { Layer } from '../types'
import type { ProTemplate } from './types'
import { appear, body, circle, CLEAN, DIDONE, fade, flames, glow, grow, HEAVY, letters, lift, material, prop, rect, SCRIPTED, slide, slot, TALL, times, words } from './parts'

/** Celebrations from around the world. */

const glowing = (x: number, y: number, size: number, color: string, strength = 0.55, spec = {}): Layer => circle('Glow', x, y, size, color, { gradient: { type: 'radial', angle: 0, color, startOpacity: strength, endOpacity: 0 }, ...spec })
const swing = (length: number, reach: number, delay = 0) => { const step = 45; return times(Math.floor((length - 1) / step) + 1, (index): [number, { rotation: number }, 'easeInOut'] => [index * step, { rotation: (index % 2 ? 1 : -1) * reach * (delay % 2 ? -1 : 1) }, 'easeInOut']) }
const hung = (id: 'lantern' | 'fanous', x: number, y: number, width: number, length: number, index: number, cord: string, light: string) => body([rect('Cord', x + width / 2 - 2, 0, 4, y + 20, cord), glowing(x + width / 2, y + width * 0.8, width * 2.4, light, 0.4), prop(id, x, y, width)], swing(length, 2.5 + (index % 3), index), { x: x + width / 2, y: 0 })
const stars = (count: number, height: number, length: number, color = '#ffffff') => times(count, (index) => circle('Star', (index * 577) % 1080, (index * 263) % height, 4 + (index % 3) * 3, color, { animate: { opacity: [[0, 0.2, 'easeInOut'], [30 + (index % 9) * 8, 1, 'easeInOut'], [length - 1, 0.3]] } }))
const picture = (name: string, x: number, y: number, width: number, height: number, edge: string, at: number, radius = 0.06) => body([rect('Frame', x - 16, y - 16, width + 32, height + 32, edge, { cornerRadius: radius * Math.min(width, height) * 0.5 + 16, ...lift(40, 20) }), slot(name, x, y, width, height, { radius })], [[at, { scale: 0.7, opacity: 0 }], [at + 24, { scale: 1, opacity: 1 }]])

const eid = () => {
  const length = 210
  return assemble('Eid Mubarak', length, '#0c2f3a', [
    rect('Sky', 0, 0, 1080, 1920, '#0a2a38', fade('#071a2b', '#1c6a6b', 90)), ...stars(34, 1000, length, '#ffeec2'), glowing(760, 330, 900, '#ffe1a0', 0.34),
    prop('crescent', 640, 160, 330, { rotation: -14, animate: { y: [[0, 420, GLIDE], [50, 160]], opacity: [[0, 0], [24, 1]] } }), ...hung('fanous', 70, 330, 220, length, 0, '#c9a24c', '#ffc65c'), ...hung('fanous', 330, 130, 160, length, 1, '#c9a24c', '#ffc65c'),
    ...times(5, (index) => { const x = [0, 200, 400, 640, 860][index]; const top = [1610, 1500, 1360, 1500, 1610][index]; return [rect('Mosque', x - 6, top, 252, 600, '#061722'), circle('Dome', x + 115, top, 230, '#061722', { height: 250, y: top - 125 }), rect('Finial', x + 111, top - 180, 8, 70, '#061722')] }).flat(), ...[150, 910].flatMap((x) => [rect('Minaret', x, 1180, 46, 760, '#061722'), circle('Minaret top', x + 23, 1180, 74, '#061722'), rect('Balcony', x - 14, 1300, 74, 18, '#061722')]),
    ...times(9, (index) => rect('Window', 60 + index * 118, 1720 + (index % 2) * 50, 26, 56, '#ffcf6b', { cornerRadius: 13, animate: { opacity: [[20 + index * 6, 0], [30 + index * 6, 0.9]] } })),
    words('Eid', 40, 780, 1000, 200, 'Eid Mubarak', { align: 'center', fontFamily: DIDONE, fontStyle: 'bold', fontSize: 150, letterSpacing: -3, ...fade('#fff2c9', '#e0ac49', 90), ...letters('rise', 'letter', 18, 2), inFrame: 24 }), words('Wish', 60, 980, 960, 46, 'Peace, joy and a full table', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', fill: '#f2dfb4', animate: appear(66) }), words('From', 60, 1066, 960, 44, 'from Your Family', { align: 'center', fontFamily: CLEAN, fill: '#9fd0c8', animate: appear(80) }),
  ], REEL)
}

const diwali = () => {
  const length = 210
  const lamp = (x: number, y: number, width: number, at: number) => [glowing(x + width / 2, y, width * 2.2, '#ffb13c', 0.6, { animate: appear(at) }), prop('diya', x, y, width, lift(20, 14)), rect('Flame', x + width * 0.76, y + width * 0.14, width * 0.08, width * 0.05, '#ffc46a', { ...flames(width * 0.4, 38, '#ffa52c', true), animate: appear(at, 10) })]
  const petals = (radius: number, count: number, size: number, fill: string, at: number) => times(count, (index) => { const angle = (index / count) * Math.PI * 2; return circle('Rangoli', 540 + Math.cos(angle) * radius, 700 + Math.sin(angle) * radius, size, fill, { height: size * 0.5, y: 700 + Math.sin(angle) * radius - size * 0.25, rotation: (angle * 180) / Math.PI, animate: { scale: [[at + index, 0, GLIDE], [at + index + 14, 1]] } }) })
  return assemble('Happy Diwali', length, '#3a0d3f', [
    rect('Backdrop', 0, 0, 1080, 1920, '#4a1150', fade('#2a0830', '#8c1f4d', 90)), ...body([...petals(470, 24, 130, '#ff8a1f', 0), ...petals(400, 20, 120, '#ffd23c', 8), ...petals(330, 16, 120, '#ff3f74', 16)], [[0, { rotation: -30 }], [length - 1, { rotation: 24 }, 'linear']], { x: 540, y: 700 }), circle('Middle', 540, 700, 580, '#2a0830'), slot('Family photo', 270, 430, 540, 540, { radius: 1, strokeColor: '#ffd23c', strokeWidth: 10, animate: { scale: [[20, 0, GLIDE], [44, 1]] } }),
    words('Happy', 40, 1230, 1000, 160, 'Happy Diwali', { align: 'center', fontFamily: DIDONE, fontStyle: 'bold', fontSize: 144, letterSpacing: -3, ...fade('#fff0bd', '#ffb02c', 90), ...letters('rise', 'letter', 18, 2), inFrame: 40 }), words('Wish', 60, 1420, 960, 46, 'May your year be full of light', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', fill: '#ffd9e4', animate: appear(80) }), ...lamp(60, 1640, 280, 50), ...lamp(390, 1580, 320, 60), ...lamp(750, 1640, 280, 70),
  ], REEL)
}

const lunar = () => {
  const length = 210
  return assemble('Lunar New Year', length, '#a80f16', [
    rect('Backdrop', 0, 0, 1080, 1920, '#b3121a', fade('#d3202a', '#7d0a10', 90)), ...times(28, (index) => circle('Cloud pattern', (index % 7) * 180, 1500 + Math.floor(index / 7) * 130, 260, '#ffffff00', { strokeColor: '#e9b64a', strokeWidth: 5, opacity: 0.32 })), circle('Moon', 540, 860, 860, '#f6c95a', { ...fade('#ffe9a8', '#e6a732', 90), animate: { scale: [[0, 0.5, GLIDE], [40, 1]] } }), slot('Photo', 170, 490, 740, 740, { radius: 1, animate: { scale: [[12, 0.4, GLIDE], [46, 1]], opacity: [[12, 0], [24, 1]] } }),
    ...hung('lantern', 40, 230, 220, length, 0, '#e9b64a', '#ff7a3c'), ...hung('lantern', 820, 190, 220, length, 1, '#e9b64a', '#ff7a3c'), ...hung('lantern', 290, 70, 140, length, 2, '#e9b64a', '#ff7a3c'), ...hung('lantern', 660, 60, 140, length, 3, '#e9b64a', '#ff7a3c'),
    words('Happy', 30, 1330, 1020, 150, 'Happy New Year', { align: 'center', fontFamily: DIDONE, fontStyle: 'bold', fontSize: 126, letterSpacing: -3, fill: '#ffe6a1', ...lift(20, 6, '#5a060a'), ...letters('drop', 'letter', 14, 2), inFrame: 36 }), words('Wish', 60, 1510, 960, 48, 'Good fortune at every door', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', fill: '#ffd3b0', animate: appear(80) }),
    ...times(34, (index) => circle('Gold flake', (index * 379) % 1080, -40, 16, '#ffd66b', { height: 10, animate: { y: [[(index * 7) % 80, -40, 'linear'], [length - 1, 500 + ((index * 173) % 1400)]], rotation: [[0, 0, 'linear'], [length - 1, 400]] } })),
  ], REEL)
}

const valentine = () => {
  const length = 180
  return assemble('Valentine', length, '#f7b8c4', [
    rect('Backdrop', 0, 0, 1080, 1920, '#f9c4ce', fade('#fde0e4', '#ee8ea2', 90)), ...times(12, (index) => { const x = index % 2 ? 880 + ((index * 37) % 120) : ((index * 53) % 130) - 40; return prop('heart', x, 1960, 70 + (index % 4) * 40, { opacity: 0.85, animate: { y: [[(index * 11) % 70, 1960, 'linear'], [length - 1, 100 + ((index * 271) % 900)]], rotation: [[0, -14, 'easeInOut'], [90, 14, 'easeInOut'], [length - 1, -10]] } }) }),
    slot('The two of you', 60, 310, 960, 960, { mask: { shape: 'heart', x: 0.5, y: 0.52, width: 0.76, height: 0.76, rotation: 0, feather: 0, round: 0, invert: false }, animate: { scale: [[0, 0, GLIDE], [24, 1, 'easeInOut'], [60, 1.05, 'easeInOut'], [90, 1, 'easeInOut'], [120, 1.05, 'easeInOut'], [length - 1, 1]] } }), prop('heart', 720, 960, 270, { rotation: 14, ...lift(30, 20, '#8a1c34'), animate: { scale: [[22, 0, GLIDE], [42, 1]] } }),
    words('Love', 40, 1280, 1000, 170, 'You + me', { align: 'center', fontFamily: DIDONE, fontStyle: 'bold', letterSpacing: -4, fill: '#a3173a', ...letters('pop', 'letter', 14, 3), inFrame: 34 }), words('Line', 60, 1500, 960, 60, 'every day, not only today', { align: 'center', fontFamily: SCRIPTED, fill: '#a3173a', animate: appear(70) }), words('Top', 60, 200, 960, 56, 'To my favourite person', { align: 'center', fontFamily: SCRIPTED, fontStyle: 'bold', fill: '#a3173a', animate: appear(20) }),
  ], REEL)
}

const mother = () => {
  const length = 210
  const leaves = [[-60, 1420, 20], [140, 1560, -10], [800, 1540, 40], [930, 1380, -20], [-40, 60, 130], [860, 40, 200]] as const
  return assemble('Mother’s Day', length, '#f3ead9', [
    material('paper', 0, 0, 1080, 1920), ...leaves.map(([x, y, turn], index) => prop('leaf', x, y, 240, { rotation: turn, ...lift(20, 12, '#5b5238'), animate: { scale: [[index * 5, 0, GLIDE], [26 + index * 5, 1]], rotation: [[index * 5, turn - 60, GLIDE], [40 + index * 5, turn, 'easeInOut'], [length - 1, turn + 8]] } })), ...picture('Mum', 230, 330, 620, 780, '#ffffff', 10, 0.6),
    ...[[90, 960, 210], [790, 1010, 240], [250, 1090, 160], [700, 250, 180]].map(([x, y, size], index) => prop('marigold', x, y, size, { ...lift(20, 12, '#5b5238'), animate: { scale: [[30 + index * 7, 0, GLIDE], [52 + index * 7, 1]], rotation: [[30 + index * 7, -180, GLIDE], [70 + index * 7, 0]] } })),
    words('Thank you', 40, 1280, 1000, 150, 'Thank you, Mum', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', fontSize: 124, fill: '#7d3b1e', ...letters('rise', 'word', 18, 6), inFrame: 44 }), words('Line', 90, 1470, 900, 48, 'For every meal, every prayer\nand every lift home', { align: 'center', fontFamily: DIDONE, lineHeight: 1.4, fill: '#5b4a33', animate: appear(84) }),
  ], REEL)
}

const baby = () => {
  const length = 210
  return assemble('Welcome, little one', length, '#cfe6f2', [
    rect('Sky', 0, 0, 1080, 1920, '#cfe6f2', fade('#b7d8ec', '#fdeee0', 90)), ...times(7, (index) => circle('Cloud', (index * 290) % 1150, 260 + (index % 4) * 420, 420, '#ffffff', { height: 190, opacity: 0.75, animate: { x: [[0, ((index * 290) % 1150) - 330, 'linear'], [length - 1, ((index * 290) % 1150) - 170]] } })),
    ...body([rect('Basket cord', 330, 900, 5, 190, '#8a6a4a'), rect('Basket cord', 745, 900, 5, 190, '#8a6a4a'), ...times(7, (index) => circle('Balloon', 540, 640, 800 - index * 118, index % 2 ? '#fff6ea' : '#f0a58f', { height: 820, y: 230 })), slot('Baby photo', 280, 370, 520, 520, { radius: 1, strokeColor: '#ffffff', strokeWidth: 12 }), rect('Basket', 320, 1080, 440, 170, '#c08a58', { cornerRadius: 36, ...fade('#d8a672', '#9b6a3e', 90) }), rect('Basket rim', 300, 1066, 480, 40, '#8a5c34', { cornerRadius: 20 })], [[0, { y: 1500 }], [60, { y: 0 }, 'easeInOut'], [110, { y: -26 }, 'easeInOut'], [160, { y: 6 }, 'easeInOut'], [length - 1, { y: -20 }, 'easeInOut']]),
    words('Welcome', 60, 1350, 960, 64, 'Welcome to the world', { align: 'center', fontFamily: SCRIPTED, fill: '#4a6b82', animate: appear(50) }), words('Name', 40, 1440, 1000, 180, 'Baby Name', { align: 'center', fontFamily: DIDONE, fontStyle: 'bold', letterSpacing: -4, fill: '#c4614a', ...letters('pop', 'letter', 14, 3), inFrame: 58 }), words('Facts', 60, 1670, 960, 46, '14 May, 3.4 kg, 6:12 in the morning', { align: 'center', fontFamily: CLEAN, fill: '#4a6b82', animate: appear(96) }),
  ], REEL)
}

const independence = () => {
  const length = 210
  const [red, white, blue] = ['#c8202f', '#ffffff', '#12357c']
  return assemble('Independence Day', length, blue, [
    rect('Night', 0, 0, 1080, 1920, '#0b1f52', fade('#071437', '#1d4aa3', 90)),
    ...[[250, 380, red], [820, 300, white], [560, 620, '#ffd23c']].flatMap(([x, y, color], ring) => times(18, (index) => { const angle = (index / 18) * Math.PI * 2; const at = 14 + ring * 34; return circle('Firework', x as number, y as number, 16, color as string, { ...glow(color as string, 24), animate: { x: [[at, (x as number) - 8, 'easeOut'], [at + 50, (x as number) - 8 + Math.cos(angle) * 260]], y: [[at, (y as number) - 8, 'easeOut'], [at + 50, (y as number) - 8 + Math.sin(angle) * 260 + 50]], opacity: [[at, 0, 'hold'], [at + 1, 1], [at + 30, 1], [at + 58, 0]] } }) })),
    ...times(11, (index) => rect('Ribbon', -200, 1320 + index * 56, 1500, 57, index % 2 ? white : red, { rotation: -5, animate: { x: [[index * 2, -1800, GLIDE], [34 + index * 2, -200]] } })), ...picture('Celebration', 250, 640, 580, 620, white, 30),
    words('Proud', 40, 1420, 1000, 190, 'PROUD & FREE', { rotation: -5, align: 'center', fontFamily: TALL, fontSize: 168, letterSpacing: 4, fill: blue, strokeColor: white, strokeWidth: 16, inFrame: 46, ...letters('stamp', 'word', 10, 8) }), words('Day', 60, 1690, 960, 62, 'Happy Independence Day', { rotation: -5, align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: blue, strokeColor: white, strokeWidth: 12, animate: appear(74) }), words('Star', 430, 110, 220, 200, '★', { align: 'center', fontFamily: 'Segoe UI Symbol, Arial, sans-serif', fill: white, animate: { rotation: [[0, -180, GLIDE], [50, 0]], scale: [[0, 0, GLIDE], [50, 1]] } }),
  ], REEL)
}

const halloween = () => {
  const length = 180
  const bat = (x: number, y: number, size: number, index: number) => body([circle('Bat', x, y, size * 0.34, '#0d0712', { height: size * 0.5, y: y - size * 0.2 }), rect('Wing', x - size, y - size * 0.12, size, size * 0.3, '#0d0712', { mask: { shape: 'cloud', x: 0.5, y: 0.7, width: 1, height: 1.2, rotation: 0, feather: 0, round: 0, invert: false } }), rect('Wing', x, y - size * 0.12, size, size * 0.3, '#0d0712', { mask: { shape: 'cloud', x: 0.5, y: 0.7, width: 1, height: 1.2, rotation: 0, feather: 0, round: 0, invert: false } })], [[0, { x: -500 + index * 60, y: 200 }, 'easeInOut'], [70, { x: 0, y: 0 }, 'easeInOut'], [length - 1, { x: 260, y: -120 }, 'easeInOut']])
  return assemble('Halloween', length, '#1a0a26', [
    rect('Night', 0, 0, 1080, 1920, '#1f0c30', fade('#0c0514', '#b0460e', 90)), circle('Moon', 760, 540, 480, '#ffe7b0', { ...glow('#ffb45c', 120) }), ...bat(720, 380, 130, 0), ...bat(480, 560, 90, 1), ...bat(880, 640, 70, 2), ...times(4, (index) => rect('Grave', 40 + index * 290, 1440 + (index % 2) * 40, 170, 500, '#0d0712', { cornerRadius: 80, rotation: index % 2 ? 4 : -5 })), rect('Ground', -40, 1720, 1160, 260, '#0d0712', { rotation: -2 }),
    ...picture('Costume', 90, 700, 440, 540, '#ff7a1a', 14), glowing(780, 1450, 760, '#ff9a2c', 0.55, { animate: { opacity: times(12, (index): [number, number, 'easeInOut'] => [index * 16, index % 2 ? 0.7 : 1, 'easeInOut']) } }), prop('pumpkin', 550, 1220, 470, { ...lift(30, 20), animate: { y: [[8, 1900, GLIDE], [40, 1220]] } }), prop('pumpkin', 330, 1510, 230, { ...lift(20, 14), animate: { y: [[18, 1960, GLIDE], [50, 1510]] } }),
    words('Trick', 20, 110, 1040, 146, 'Trick or treat', { align: 'center', fontFamily: 'Chiller, Papyrus, Bodoni Moda Variable, fantasy', fontStyle: 'bold', fill: '#ff8a1f', ...lift(20, 6), ...letters('swing', 'letter', 24, 2) }), words('When', 60, 1780, 960, 52, 'Come dressed to scare, 31 October', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffd7a8', animate: appear(60) }),
  ], REEL)
}

const holi = () => {
  const length = 180
  const colors = ['#ff2f7d', '#ffb800', '#16c7a3', '#5b5bff', '#ff6b1a', '#a83cf0']
  return assemble('Holi colours', length, '#ffffff', [
    rect('Backdrop', 0, 0, 1080, 1920, '#fffaf2'),
    ...times(30, (index) => { const angle = index * 2.4; const far = 180 + (index % 6) * 120; const size = 300 + (index % 5) * 110; const at = (index * 5) % 60; return glowing(540 + Math.cos(angle) * far, 850 + Math.sin(angle) * far * 1.3, size, colors[index % 6], 0.95, { animate: { scale: [[at, 0, GLIDE], [at + 44, 1, 'linear'], [length - 1, 1.12]], opacity: [[at, 0], [at + 6, 0.95]] } }) }),
    ...times(70, (index) => { const angle = index * 1.7; const far = 300 + ((index * 97) % 620); const at = 6 + ((index * 3) % 50); return circle('Powder', 540, 850, 8 + (index % 5) * 6, colors[index % 6], { animate: { x: [[at, 540, GLIDE], [at + 50, 540 + Math.cos(angle) * far]], y: [[at, 850, GLIDE], [at + 50, 850 + Math.sin(angle) * far]], opacity: [[at, 0], [at + 4, 1]] } }) }),
    slot('Colourful photo', 230, 540, 620, 620, { radius: 1, strokeColor: '#ffffff', strokeWidth: 18, animate: { scale: [[10, 0, GLIDE], [34, 1]] } }), words('Holi', 20, 1240, 1040, 250, 'Happy Holi', { align: 'center', fontFamily: HEAVY, fontStyle: 'bold', fontSize: 170, letterSpacing: -9, fill: '#ffffff', strokeColor: '#2d1b5e', strokeWidth: 26, ...letters('pop', 'letter', 14, 3), inFrame: 30 }), words('Line', 60, 1500, 960, 56, 'Play, laugh, forgive', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#2d1b5e', strokeColor: '#ffffff', strokeWidth: 10, animate: slide('y', 1500, 40, 70) }),
  ], REEL)
}

const muertos = () => {
  const length = 210
  const paper = (x: number, fill: string, index: number) => body([rect('Cut paper', x, 70, 200, 230, fill), ...times(6, (hole) => circle('Cut', x + 40 + (hole % 3) * 60, 130 + Math.floor(hole / 3) * 70, 34, '#26103a')), ...times(5, (edge) => circle('Fringe', x + 20 + edge * 40, 300, 40, fill))], swing(length, 3, index), { x: x + 100, y: 70 })
  return assemble('Día de Muertos', length, '#26103a', [
    rect('Backdrop', 0, 0, 1080, 1920, '#2b1242', fade('#1a0a2b', '#6d1f5b', 90)), rect('String', 0, 66, 1080, 6, '#ffd66b'), ...['#ff4f8b', '#ffb21f', '#18b7a6', '#ff6b2c', '#a34ff0'].flatMap((fill, index) => paper(8 + index * 216, fill, index)), glowing(540, 830, 1100, '#ffa12c', 0.45), ...picture('Loved one', 290, 480, 500, 640, '#d79a34', 12, 0.12),
    ...times(13, (index) => { const angle = Math.PI * (0.02 + (index / 12) * 0.96); return prop('marigold', 540 + Math.cos(angle) * 420 - 80, 960 + Math.sin(angle) * 300 - 70, 150 + (index % 3) * 30, { ...lift(16, 10), animate: { scale: [[24 + index * 3, 0, GLIDE], [46 + index * 3, 1]], rotation: [[24 + index * 3, -160, GLIDE], [70 + index * 3, 0]] } }) }),
    ...[20, 900].flatMap((x, index) => [glowing(x + 80, 1330, 460, '#ffc46a', 0.5), prop('candle', x, 1340, 160), rect('Flame', x + 69, 1348, 22, 12, '#ffc46a', { ...flames(100, 34, '#ffb03c', true), animate: appear(10 + index * 8) })]),
    words('Title', 40, 1440, 1000, 130, 'Día de Muertos', { align: 'center', fontFamily: DIDONE, fontStyle: 'bold', fontSize: 100, letterSpacing: -2, ...fade('#fff0bd', '#ffb02c', 90), ...letters('rise', 'letter', 16, 2), inFrame: 50 }), words('Line', 120, 1590, 840, 50, 'Remembered with love,\nsong and marigolds', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', lineHeight: 1.35, fill: '#ffd9e8', animate: appear(90) }),
  ], REEL)
}

const giving = () => {
  const length = 180
  return assemble('Gift for you', length, '#0f5a43', [
    rect('Backdrop', 0, 0, 1080, 1920, '#0f5a43', fade('#177a5b', '#083527', 90)), ...times(14, (index) => rect('Ray', 540, 1180, 1500, 110, '#ffe9a8', { opacity: 0.08, pivot: 'topLeft', animate: { rotation: [[0, index * 25.7, 'linear'], [length - 1, index * 25.7 + 24]] } })), glowing(540, 1180, 1300, '#ffe39a', 0.5),
    ...body([slot('What is inside', 270, 360, 540, 540, { radius: 0.1, strokeColor: '#ffffff', strokeWidth: 14, ...lift(40, 20) })], [[48, { y: 640, scale: 0.1, opacity: 0 }], [54, { opacity: 1 }], [80, { y: 0, scale: 1 }], [length - 1, { y: -20 }, 'easeInOut']]), prop('gift', 240, 960, 600, { ...lift(50, 30), animate: { rotation: [[10, 0, 'easeInOut'], [18, -5, 'easeInOut'], [26, 5, 'easeInOut'], [34, -5, 'easeInOut'], [42, 4, 'easeInOut'], [50, 0]], scale: [[0, 0.4, GLIDE], [14, 1, 'easeIn'], [48, 0.94, GLIDE], [60, 1]] } }),
    ...times(36, (index) => { const angle = -Math.PI * (0.1 + ((index * 37) % 80) / 100); const far = 500 + (index % 5) * 110; return rect('Confetti', 540, 1040, 18, 30, ['#ffd23c', '#ff5b6b', '#ffffff', '#54c7ff'][index % 4], { inFrame: 50, animate: { x: [[50, 540, GLIDE], [90, 540 + Math.cos(angle) * far, 'linear'], [length - 1, 540 + Math.cos(angle) * far * 1.08]], y: [[50, 1040, GLIDE], [90, 1040 + Math.sin(angle) * far * 1.1, 'easeIn'], [length - 1, 2000]], rotation: [[50, 0, 'linear'], [length - 1, 700 + index * 20]] } }) }),
    words('For you', 40, 150, 1000, 150, 'This is for you', { align: 'center', fontFamily: SCRIPTED, fontStyle: 'bold', fontSize: 108, fill: '#ffffff', ...lift(16, 6), ...letters('pop', 'word', 14, 5) }), rect('Rule', 440, 1680, 200, 5, '#ffe39a', { animate: grow('width', 200, 90) }), words('From', 60, 1710, 960, 56, 'with love from Your Name', { align: 'center', fontFamily: CLEAN, fill: '#ffe9b8', animate: appear(94) }),
  ], REEL)
}

const template = (id: string, name: string, description: string, posterFrame: number, create: ProTemplate['create'], samples?: ProTemplate['samples']): ProTemplate => ({ id, name, description, category: 'days', posterFrame, photos: true, samples, create })

export const DAYS: ProTemplate[] = [
  { ...template('eid', 'Eid Mubarak', 'Lanterns over the city', 110, eid), photos: undefined },
  template('diwali', 'Happy Diwali', 'Lamps and rangoli', 120, diwali, ['desert']),
  template('lunar-new-year', 'Lunar New Year', 'Red lanterns and gold', 120, lunar, ['city']),
  template('valentine', 'Valentine', 'The two of you in a heart', 100, valentine, ['ocean']),
  template('mothers-day', 'Mother’s Day', 'Leaves, flowers and thanks', 120, mother, ['collection']),
  template('baby', 'Welcome, little one', 'A balloon with a new name', 130, baby, ['ocean']),
  template('independence-day', 'Independence Day', 'Fireworks and ribbons', 110, independence, ['city']),
  template('halloween', 'Halloween', 'Pumpkins, bats and a moon', 90, halloween, ['city']),
  template('holi', 'Holi colours', 'Clouds of bright powder', 90, holi, ['collection']),
  template('dia-de-muertos', 'Día de Muertos', 'Marigolds and candles', 120, muertos, ['lake']),
  template('gift', 'Gift for you', 'A present that opens', 100, giving, ['serum']),
]
