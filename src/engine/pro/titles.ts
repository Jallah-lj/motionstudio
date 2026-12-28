import { GLIDE, WHIP } from '../edit-parts'
import { REEL } from '../event-templates'
import { assemble } from '../template-parts'
import type { Layer } from '../types'
import type { ProTemplate } from './types'
import { appear, body, circle, CLEAN, DIDONE, during, fade, glow, grow, HEAVY, letters, lift, material, NEUTRAL, prop, rect, shade, slide, slot, TALL, times, TYPED, WIDE, words } from './parts'

/** Openers, news, sport, lists and endings for channels. */

const opener = () => {
  const length = 150
  const beat = (from: number, to: number, back: string, layers: Layer[]) => during(from, to, [rect('Backdrop', 0, 0, 1920, 1080, back), ...layers])
  return assemble('Kinetic opener', length, '#101010', [
    ...beat(0, 24, '#ff4b1f', [words('Word 1', 0, 330, 1920, 420, 'THIS', { align: 'center', fontFamily: TALL, fill: '#101010', animate: { scale: [[0, 2.4, GLIDE], [12, 1, 'linear'], [23, 0.94]] } })]),
    ...beat(24, 46, '#101010', times(5, (index) => words('Word 2', 0, -140 + index * 270, 1920, 250, 'IS YOUR', { align: 'center', fontFamily: TALL, fill: index === 2 ? '#ffffff' : '#ffffff00', strokeColor: '#ffffff', strokeWidth: index === 2 ? 0 : 3, animate: { x: [[24, index % 2 ? 500 : -500, GLIDE], [40, 0]] } }))),
    ...beat(46, 70, '#f4f0e6', [circle('Dot', 960, 540, 1500, '#2f4bff', { animate: { scale: [[46, 0, GLIDE], [60, 1]] } }), words('Word 3', 0, 360, 1920, 340, 'moment', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', fill: '#ffffff', inFrame: 48, ...letters('rise', 'letter', 12, 2) })]),
    ...during(70, 100, [slot('Photo', 0, 0, 1920, 1080, { adjust: { ...NEUTRAL, contrast: 20 }, animate: { scale: [[70, 1.3, GLIDE], [99, 1]] } }), words('Word 4', 0, 400, 1920, 260, 'GO GET IT', { align: 'center', fontFamily: TALL, letterSpacing: 10, fill: '#ffffff', ...lift(30, 6), inFrame: 74, ...letters('stamp', 'word', 8, 5) })]),
    ...during(100, null, [rect('Backdrop', 0, 0, 1920, 1080, '#2f4bff'), rect('Band', 0, 0, 1920, 1080, '#ff4b1f', { animate: { x: [[100, 0, WHIP], [116, 1920]] } }), words('Channel', 0, 400, 1920, 180, 'Your Channel', { align: 'center', fontFamily: HEAVY, fontStyle: 'bold', letterSpacing: -8, fill: '#ffffff', inFrame: 108, ...letters('rise', 'word', 14, 5) }), words('Line', 0, 630, 1920, 48, 'New video every Friday', { align: 'center', fontFamily: CLEAN, fill: '#dfe4ff', animate: appear(124) })]),
  ], WIDE)
}

const glitch = () => {
  const length = 150
  const jolts = [6, 10, 14, 40, 43, 46, 88, 92, 95]
  const jitter = (reach: number, y: number, salt: number) => ({ x: [[0, 0, 'hold'], ...jolts.map((frame, index): [number, number, 'hold'] => [frame, index % 3 === 2 ? 0 : ((index * 37 + salt) % 17 - 8) * reach, 'hold']), [length - 1, 0]] as [number, number, 'hold'?][], y: [[0, y, 'hold'], [6, y + reach, 'hold'], [14, y, 'hold'], [length - 1, y]] as [number, number, 'hold'?][] })
  const title = (fill: string, reach: number, salt: number, spec = {}) => words('Title', 0, 400, 1920, 260, 'SYSTEM ERROR', { align: 'center', fontFamily: TYPED, fontStyle: 'bold', letterSpacing: -10, fill, animate: jitter(reach, 400, salt), ...spec })
  return assemble('Glitch title', length, '#05060a', [
    slot('Behind', 0, 0, 1920, 1080, { adjust: { ...NEUTRAL, brightness: -50, saturation: -60, contrast: 30, grain: 40, warmth: -60 } }), rect('Tint', 0, 0, 1920, 1080, '#04121c', { opacity: 0.5 }),
    title('#00f0ff', 4, 3, { x: -8 }), title('#ff0f5b', -4, 9), title('#ffffff', 0.8, 5),
    ...jolts.slice(0, 8).map((frame, index) => rect('Slice', 0, (index * 137) % 1000, 1920, 14 + (index % 4) * 22, ['#00f0ff', '#ff0f5b', '#ffffff'][index % 3], { opacity: 0.55, inFrame: frame, outFrame: frame + 3 })),
    ...times(68, (index) => rect('Scan line', 0, index * 16, 1920, 3, '#000000', { opacity: 0.26 })), words('Line', 0, 700, 1920, 46, '> rebooting your weekend_', { align: 'center', fontFamily: TYPED, fill: '#8af7ff', inFrame: 30, ...letters('fade', 'letter', 1, 2) }),
  ], WIDE)
}

const trailer = () => {
  const length = 270
  const line = (from: number, to: number, content: string) => during(from, to, [words('Words', 160, 470, 1600, 110, content, { align: 'center', fontFamily: DIDONE, letterSpacing: 18, ...fade('#ffffff', '#a8b0be', 90), animate: { opacity: [[from, 0], [from + 16, 1], [to - 14, 1], [to - 1, 0]], scale: [[from, 0.94, 'linear'], [to - 1, 1.05]] } })])
  const shot = (name: string, from: number, to: number) => during(from, to, [slot(name, 0, 0, 1920, 1080, { adjust: { ...NEUTRAL, contrast: 24, saturation: -18, tone: 60, vignette: 50, grain: 14 }, animate: { opacity: [[from, 0], [from + 10, 1], [to - 8, 1], [to - 1, 0]], scale: [[from, 1.02, 'linear'], [to - 1, 1.12]] } })])
  return assemble('Film trailer', length, '#000000', [
    ...line(0, 46, 'FROM A SMALL TOWN'), ...shot('Scene 1', 46, 90), ...line(90, 132, 'COMES A BIG DREAM'), ...shot('Scene 2', 132, 176),
    ...during(176, null, [slot('Scene 3', 0, 0, 1920, 1080, { adjust: { ...NEUTRAL, brightness: -36, contrast: 24, tone: 60, vignette: 60 }, animate: { opacity: [[176, 0], [194, 1]], scale: [[176, 1.1, 'linear'], [269, 1]] } }), words('Title', 60, 410, 1800, 190, 'HORIZON', { align: 'center', fontFamily: DIDONE, letterSpacing: 40, ...fade('#ffffff', '#f0c783', 90), animate: { opacity: [[188, 0], [220, 1]], scale: [[188, 1.12, 'easeOut'], [269, 1]] } }), rect('Flare', 160, 640, 1600, 4, '#ffdca0', { ...glow('#ffb44d', 60), animate: { ...grow('width', 1600, 196, 34), opacity: [[196, 0], [206, 1], [260, 0.6]] } }), words('Date', 60, 690, 1800, 44, 'In cinemas 12 June', { align: 'center', fontFamily: CLEAN, letterSpacing: 8, fill: '#e8dccb', animate: appear(222, 20) })]),
    rect('Top bar', 0, 0, 1920, 130, '#000000'), rect('Bottom bar', 0, 950, 1920, 130, '#000000'),
  ], WIDE)
}

const quote = () => {
  const length = 180
  return assemble('Big quote', length, '#17352b', [
    rect('Backdrop', 0, 0, 1080, 1350, '#17352b'), slot('Author photo', 540, 0, 540, 1350, { adjust: { ...NEUTRAL, saturation: -100, contrast: 14 }, animate: { x: [[0, 1080, GLIDE], [32, 540]] } }), rect('Tint', 540, 0, 540, 1350, '#1f5c48', { opacity: 0.32, animate: { x: [[0, 1080, GLIDE], [32, 540]] } }),
    words('Mark', 50, 20, 400, 480, '“', { fontFamily: DIDONE, fontStyle: 'bold', fill: '#f2a65a', animate: slide('y', 20, -120, 10) }),
    ...['Begin', 'before', 'you are', 'ready.'].map((line, index) => words(line, 70, 420 + index * 134, 900, 124, line, { fontFamily: DIDONE, fontStyle: index === 3 ? 'italic' : 'bold', letterSpacing: -5, fill: index === 3 ? '#f2a65a' : '#fbf4e4', ...lift(18, 4, '#0d211a'), inFrame: 22 + index * 12, ...letters('rise', 'letter', 14, 2) })),
    rect('Rule', 76, 1086, 120, 6, '#f2a65a', { animate: grow('width', 120, 80) }), words('Author', 76, 1120, 440, 48, 'Your Name', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#fbf4e4', animate: appear(86) }), words('Who', 76, 1186, 440, 36, 'Founder', { fontFamily: CLEAN, fill: '#a9c9bb', animate: appear(92) }),
  ], { width: 1080, height: 1350 })
}

const tips = () => {
  const length = 270
  const cards: [string, string, string, string][] = [['1', 'Shoot near a window', '#ffcf4a', '#3a2600'], ['2', 'Hold it level', '#ff8d6b', '#40120a'], ['3', 'Cut out the pauses', '#8fd6b4', '#0b3527']]
  return assemble('Three tips', length, '#f6f1e7', [
    rect('Backdrop', 0, 0, 1080, 1920, '#211d2e'), words('Title', 70, 150, 940, 128, '3 tips for\nbetter video', { fontFamily: HEAVY, fontStyle: 'bold', letterSpacing: -7, lineHeight: 1.05, fill: '#ffffff', ...letters('rise', 'word', 14, 4) }),
    ...cards.flatMap(([number, tip, fill, ink], index) => { const y = 520 + index * 130; const at = 26 + index * 74; return body([rect('Card', 50, y, 980, 1300, fill, { cornerRadius: 70, ...lift(40, -10) }), words('Number', 100, y + 20, 220, 96, number, { fontFamily: HEAVY, fontStyle: 'bold', fill: ink }), words('Tip', 230, y + 34, 780, 62, tip, { fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -2, fill: ink }), slot(`Tip ${number} picture`, 100, y + 160, 880, 1180 - index * 130, { radius: 0.08 })], [[at, { y: 1500 }], [at + 26, { y: 0 }]]) }),
  ], REEL)
}

const countdown = () => {
  const length = 300
  return assemble('Top five', length, '#0b0b10', [
    ...times(5, (index) => { const at = index * 60; const colors = ['#ff3d3d', '#ffb300', '#17c37b', '#2d7bff', '#c84bff']; return during(at, index === 4 ? null : at + 60, [slot(`Number ${5 - index} photo`, 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, contrast: 12 }, animate: { scale: [[at, 1.25, GLIDE], [at + 26, 1.04, 'linear'], [at + 59, 1.1]] } }), shade(0, 900, 1080, 1020, 90, 0.92), rect('Wipe', 0, 0, 1080, 1920, colors[index], { animate: { x: [[at, 0, WHIP], [at + 16, -1080]] } }), words('Number', 30, 1040, 600, 560, `${5 - index}`, { fontFamily: TALL, fill: colors[index], strokeColor: '#ffffff', strokeWidth: 10, animate: { scale: [[at + 6, 0.2, GLIDE], [at + 22, 1]], rotation: [[at + 6, -30, GLIDE], [at + 22, -4]] } }), words('Title', 70, 1620, 940, 92, ['Hidden beach', 'Night market', 'Red dunes', 'Mountain lake', 'The old town'][index], { fontFamily: HEAVY, fontStyle: 'bold', letterSpacing: -4, fill: '#ffffff', animate: slide('x', 70, 160, at + 14) })]) }).flat(),
    ...times(5, (index) => rect('Progress', 60 + index * 196, 100, 176, 10, '#ffffff', { cornerRadius: 5, opacity: 0.35 })), ...times(5, (index) => rect('Progress done', 60 + index * 196, 100, 176, 10, '#ffffff', { cornerRadius: 5, inFrame: index * 60, animate: { width: [[index * 60, 1, 'linear'], [index * 60 + 59, 176]] } })),
  ], REEL)
}

const goldLogo = () => {
  const length = 150
  return assemble('Gold logo reveal', length, '#07060a', [
    material('marble', 0, 0, 1920, 1080, { adjust: { ...NEUTRAL, brightness: -78, contrast: 30 } }), rect('Dark', 0, 0, 1920, 1080, '#07060a', { opacity: 0.66 }), circle('Glow', 960, 480, 1300, '#d79a34', { gradient: { type: 'radial', angle: 0, color: '#d79a34', startOpacity: 0.4, endOpacity: 0 }, animate: appear(16, 40) }),
    ...times(3, (index) => rect('Frame', 760 - index * 14, 200 - index * 14, 400 + index * 28, 400 + index * 28, '#ffffff00', { strokeColor: ['#fbeab4', '#b8892b', '#6d4c12'][index], strokeWidth: 5, rotation: 45, animate: { rotation: [[index * 5, -135, GLIDE], [50 + index * 5, 45]], scale: [[index * 5, 0, GLIDE], [50 + index * 5, 0.86]] } })),
    slot('Your logo', 850, 290, 220, 220, { radius: 1, animate: { opacity: [[34, 0], [50, 1]], scale: [[34, 0.6, GLIDE], [60, 1]] } }),
    words('Brand', 160, 720, 1600, 130, 'YOUR BRAND', { align: 'center', fontFamily: DIDONE, letterSpacing: 34, ...fade('#fbeab4', '#b8892b', 90), inFrame: 44, ...letters('rise', 'letter', 20, 2) }), rect('Shine', 300, 560, 160, 440, '#ffffff', { rotation: 20, opacity: 0.22, gradient: { type: 'linear', angle: 0, color: '#ffffff', startOpacity: 0, endOpacity: 0.9 }, inFrame: 84, outFrame: 112, animate: { x: [[84, 200, 'easeInOut'], [111, 1600]] } }),
    words('Line', 160, 890, 1600, 38, 'Since 2027', { align: 'center', fontFamily: CLEAN, letterSpacing: 6, fill: '#cbb27a', animate: appear(84, 20) }),
  ], WIDE)
}

const lowerThirds = () => {
  const length = 300
  const strap = (from: number, layers: Layer[], x: number) => during(from, from + 74, body(layers, [[from, { x: -x }], [from + 18, { x: 0 }], [from + 58, { x: 0 }, 'easeIn'], [from + 72, { x: -x }]]))
  return assemble('Name captions', length, '#2a2d34', [
    slot('Your video', 0, 0, 1920, 1080), shade(0, 620, 1920, 460, 90, 0.5),
    ...strap(4, [rect('Plate', 120, 800, 640, 130, '#ffffff', { cornerRadius: 18 }), rect('Accent', 120, 800, 20, 130, '#ff5a36', { cornerRadius: 6 }), words('Name', 172, 818, 560, 52, 'Your Name', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#16181d' }), words('Role', 172, 878, 560, 34, 'Founder and designer', { fontFamily: CLEAN, fill: '#5c616c' })], 900),
    ...strap(80, [rect('Plate', 120, 850, 760, 84, '#f2c84b'), rect('Plate', 120, 790, 420, 70, '#16181d'), words('Name', 146, 800, 380, 46, 'YOUR NAME', { fontFamily: TALL, letterSpacing: 2, fill: '#ffffff' }), words('Role', 146, 868, 720, 46, 'Reporting from the coast', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#16181d' })], 1000),
    ...strap(156, [circle('Portrait ring', 200, 860, 176, '#7c5cff'), slot('Portrait', 120, 780, 160, 160, { radius: 1 }), rect('Plate', 300, 812, 460, 96, '#7c5cff', { cornerRadius: 48 }), words('Name', 340, 834, 400, 50, '@yourname', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff' })], 900),
    ...strap(224, [rect('Line', 120, 800, 5, 130, '#ffffff'), words('Name', 156, 792, 900, 80, 'Your Name', { fontFamily: DIDONE, fill: '#ffffff', ...lift(14, 3) }), words('Role', 158, 888, 900, 36, 'Photographer', { fontFamily: DIDONE, fontStyle: 'italic', fill: '#ffffff', ...lift(14, 3) })], 1200),
  ], WIDE)
}

const endScreen = () => {
  const length = 240
  return assemble('End screen', length, '#10131c', [
    rect('Backdrop', 0, 0, 1920, 1080, '#11141f', fade('#141829', '#3a1f5c', 40)), circle('Ring', 380, 440, 520, '#ffffff00', { strokeColor: '#ff4f7b', strokeWidth: 8, animate: { scale: times(9, (step): [number, number, 'easeInOut'] => [step * 29, step % 2 ? 1.06 : 0.98, 'easeInOut']) } }), slot('Channel picture', 150, 210, 460, 460, { radius: 1 }),
    words('Thanks', 90, 750, 600, 76, 'Thanks for watching', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fontSize: 56, fill: '#ffffff', ...letters('rise', 'word', 14, 4) }), ...body([rect('Follow', 200, 860, 360, 104, '#ff4f7b', { cornerRadius: 52 }), words('Follow', 200, 886, 360, 46, 'Follow', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff' })], [[24, { scale: 0 }], [40, { scale: 1 }], [90, { scale: 1.07 }, 'easeInOut'], [110, { scale: 1 }, 'easeInOut'], [170, { scale: 1.07 }, 'easeInOut'], [190, { scale: 1 }, 'easeInOut']]),
    ...times(2, (index) => body([rect('Card', 800, 130 + index * 430, 700, 394, '#ffffff', { cornerRadius: 30, ...lift(40, 20) }), slot(['Newest video', 'Best for you'][index], 808, 138 + index * 430, 684, 378, { radius: 0.12 }), words('Label', 1540, 230 + index * 430, 340, 44, ['Newest\nvideo', 'Picked\nfor you'][index], { fontFamily: CLEAN, fontStyle: 'bold', fontSize: 56, lineHeight: 1.1, height: 130, fill: '#ffffff' }), words('How', 1540, 370 + index * 430, 340, 34, 'Tap to watch', { fontFamily: CLEAN, fill: '#b9b3d6' })], [[14 + index * 10, { x: 1200 }], [40 + index * 10, { x: 0 }]])).flat(),
  ], WIDE)
}

const breakingNews = () => {
  const length = 210
  const ticker = 'Read the full story tonight   •   Markets open higher   •   Rain expected on Sunday   •   Local team reaches the final   •   '
  return assemble('Breaking news', length, '#071a3a', [
    slot('Report', 0, 0, 1920, 1080, { animate: { scale: [[0, 1.08, 'linear'], [length - 1, 1]] } }), shade(0, 560, 1920, 520, 90, 0.7),
    rect('Live', 80, 70, 170, 74, '#d3121d', { cornerRadius: 8 }), words('Live', 112, 84, 130, 44, 'LIVE', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff' }), words('Place', 274, 86, 700, 42, 'City centre', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', ...lift(12, 2) }),
    ...body([rect('Breaking', 80, 706, 520, 86, '#d3121d', fade('#a50b14', '#ec2430', 0)), words('Breaking', 110, 719, 480, 58, 'BREAKING NEWS', { fontFamily: TALL, letterSpacing: 2, fill: '#ffffff' })], [[10, { x: -800 }], [28, { x: 0 }]]),
    ...body([rect('Headline plate', 80, 792, 1760, 150, '#ffffff', fade('#dfe5ef', '#ffffff', 90)), words('Headline', 116, 820, 1700, 88, 'Young inventor lights up her whole village', { fontFamily: CLEAN, fontStyle: 'bold', fontSize: 78, letterSpacing: -3, fill: '#071a3a' })], [[18, { x: -2000 }], [40, { x: 0 }]]),
    rect('Ticker', 0, 974, 1920, 76, '#071a3a'), words('Ticker', 0, 990, 6200, 40, ticker + ticker, { fontFamily: CLEAN, fill: '#ffffff', animate: { x: [[0, 280, 'linear'], [length - 1, -1300]] } }), rect('Clock plate', 0, 974, 230, 76, '#f2c21b'), words('Clock', 0, 990, 230, 42, '19:30', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#071a3a' }),
  ], WIDE)
}

const matchDay = () => {
  const length = 180
  return assemble('Match day', length, '#0a3d23', [
    ...times(10, (index) => rect('Pitch', 0, index * 192, 1080, 192, index % 2 ? '#0f6b38' : '#0c5c30')), rect('Night', 0, 0, 1080, 1920, '#03150b', { gradient: { type: 'radial', angle: 0, color: '#03150b', startOpacity: 0, endOpacity: 0.86 } }), circle('Circle', 540, 960, 620, '#ffffff00', { strokeColor: '#ffffff', strokeWidth: 6, opacity: 0.35 }), rect('Half line', 0, 957, 1080, 6, '#ffffff', { opacity: 0.35 }),
    words('Match day', 20, 150, 1040, 220, 'MATCH DAY', { align: 'center', fontFamily: TALL, fontSize: 200, letterSpacing: 4, fill: '#ffffff', ...letters('stamp', 'word', 10, 8) }), words('Cup', 40, 400, 1000, 50, 'Cup final, Sunday at 4 pm', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffe14a', animate: appear(24) }),
    ...body([rect('Home', 60, 560, 440, 620, '#d3222a', { cornerRadius: 30, ...lift(40, 20) }), slot('Home team', 84, 584, 392, 440, { radius: 0.06 }), words('Home name', 60, 1056, 440, 74, 'LIONS', { align: 'center', fontFamily: TALL, letterSpacing: 4, fill: '#ffffff' })], [[14, { x: -700, rotation: -12 }], [38, { x: 0, rotation: -3 }]]),
    ...body([rect('Away', 580, 560, 440, 620, '#1a49c8', { cornerRadius: 30, ...lift(40, 20) }), slot('Away team', 604, 584, 392, 440, { radius: 0.06 }), words('Away name', 580, 1056, 440, 74, 'EAGLES', { align: 'center', fontFamily: TALL, letterSpacing: 4, fill: '#ffffff' })], [[14, { x: 700, rotation: 12 }], [38, { x: 0, rotation: 3 }]]),
    ...body([circle('Versus', 540, 860, 170, '#ffe14a', lift(24, 8)), words('Versus', 455, 806, 170, 92, 'VS', { align: 'center', fontFamily: TALL, fill: '#0a3d23' })], [[38, { scale: 0 }], [52, { scale: 1 }]]),
    prop('football', 390, 1300, 300, { ...lift(30, 40), animate: { x: [[30, -400, 'easeOut'], [90, 390]], y: [[30, 900, 'easeIn'], [50, 1300, 'easeOut'], [64, 1130, 'easeIn'], [78, 1300, 'easeOut'], [86, 1250, 'easeIn'], [94, 1300]], rotation: [[30, -720, 'easeOut'], [94, 0]] } }), words('Where', 40, 1700, 1000, 48, 'City Stadium, bring your voice', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', animate: appear(80) }),
  ], REEL)
}

const route = () => {
  const length = 240
  const stops: [number, number, string][] = [[210, 1420, 'Monrovia'], [470, 1090, 'Accra'], [330, 740, 'Lagos'], [810, 520, 'Nairobi']]
  const legs = stops.slice(1).map((to, index) => ({ from: stops[index], to, at: 30 + index * 44 }))
  return assemble('Travel route', length, '#e9dcbd', [
    material('paper', 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, warmth: 34, saturation: 30 } }), ...times(9, (index) => circle('Contour', 300 + (index % 3) * 260, 500 + Math.floor(index / 3) * 420, 380 + (index % 4) * 120, '#ffffff00', { strokeColor: '#b99a63', strokeWidth: 3, opacity: 0.35 })),
    words('Title', 60, 120, 960, 130, 'The long way', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', fill: '#4a2c14', ...letters('fade', 'letter', 14, 2) }), words('Line', 60, 290, 960, 44, '4 cities, 21 days, one bag', { align: 'center', fontFamily: CLEAN, fill: '#7c5a34', animate: appear(24) }),
    ...legs.flatMap(({ from, to, at }) => times(12, (index) => { const t = (index + 0.5) / 12; const bend = Math.sin(t * Math.PI) * 70; return circle('Route', from[0] + (to[0] - from[0]) * t + bend, from[1] + (to[1] - from[1]) * t, 14, '#c2401f', { inFrame: at + index * 3 }) })),
    ...stops.flatMap(([x, y, city], index) => body([circle('Stop', x, y, 58, '#c2401f', lift(12, 6)), circle('Stop', x, y, 24, '#fff6e2'), words('City', x - 200, y + 40, 400, 46, city, { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#4a2c14' })], [[index === 0 ? 14 : legs[index - 1].at + 34, { scale: 0 }], [index === 0 ? 28 : legs[index - 1].at + 48, { scale: 1 }]], { x, y })),
    prop('plane', 60, 1240, 260, { ...lift(16, 26, '#6d4a20'), rotation: -30, animate: { x: [[30, 80, 'easeInOut'], [68, 340, 'easeInOut'], [74, 340, 'easeInOut'], [112, 200, 'easeInOut'], [118, 200, 'easeInOut'], [156, 680, 'easeIn'], [190, 1300]], y: [[30, 1330, 'easeInOut'], [68, 1000, 'easeInOut'], [74, 1000, 'easeInOut'], [112, 650, 'easeInOut'], [118, 650, 'easeInOut'], [156, 420, 'easeIn'], [190, 60]] } }),
    ...body([rect('Print', 560, 1200, 440, 500, '#ffffff', lift(30, 16, '#5a3a14')), slot('Trip photo', 584, 1224, 392, 390), words('Note', 584, 1630, 392, 44, 'day 21', { align: 'center', fontFamily: TYPED, fill: '#4a2c14' })], [[160, { scale: 1.5, opacity: 0, rotation: 14 }], [180, { scale: 1, opacity: 1, rotation: 5 }]]),
  ], REEL)
}

const recap = () => {
  const length = 300
  const months = ['January', 'March', 'June', 'August', 'December']
  return assemble('Year in review', length, '#0d0c12', [
    ...months.flatMap((month, index) => { const at = 40 + index * 40; return during(at, index === 4 ? 244 : at + 40, [slot(month, 0, 0, 1080, 1920, { animate: { scale: [[at, 1.22, GLIDE], [at + 39, 1.03]], rotation: [[at, index % 2 ? 3 : -3, GLIDE], [at + 20, 0]] } }), shade(0, 1200, 1080, 720, 90, 0.8), words('Month', 60, 1600, 960, 150, month, { fontFamily: DIDONE, fontStyle: 'italic', fill: '#ffffff', animate: slide('y', 1600, 90, at + 2, 14) }), rect('Flash', 0, 0, 1080, 1920, '#ffffff', { animate: { opacity: [[at, 0.9], [at + 7, 0]] } })]) }),
    ...during(0, 40, [rect('Backdrop', 0, 0, 1080, 1920, '#0d0c12'), words('Year', 0, 740, 1080, 380, '2026', { align: 'center', fontFamily: TALL, letterSpacing: 6, ...fade('#ffd56b', '#ff5f8f', 90), animate: { scale: [[0, 0.7, GLIDE], [16, 1, 'linear'], [39, 1.1]] } }), words('Line', 0, 1160, 1080, 54, 'What a year', { align: 'center', fontFamily: CLEAN, fill: '#ffffff', animate: appear(8) })]),
    ...during(244, null, [rect('Backdrop', 0, 0, 1080, 1920, '#0d0c12'), words('Thanks', 0, 760, 1080, 170, 'Thank you', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', fill: '#ffffff', ...letters('rise', 'letter', 14, 2) }), words('Next', 0, 990, 1080, 54, 'On to the next one', { align: 'center', fontFamily: CLEAN, fill: '#ffd56b', animate: appear(262) })]),
  ], REEL)
}

const template = (id: string, name: string, description: string, posterFrame: number, photos: true | undefined, create: ProTemplate['create'], samples?: ProTemplate['samples']): ProTemplate => ({ id, name, description, category: 'titles', posterFrame, photos, samples, create })

export const TITLES: ProTemplate[] = [
  template('breaking-news', 'Breaking news', 'A live report with a ticker', 90, true, breakingNews, ['city']),
  template('kinetic-opener', 'Kinetic opener', 'Fast words that hit the beat', 60, true, opener, ['city']),
  template('film-trailer', 'Film trailer', 'Dark scenes and a gold title', 236, true, trailer, ['desert', 'ocean', 'lake']),
  template('gold-logo', 'Gold logo reveal', 'Marble, gold and your logo', 118, true, goldLogo, ['perfume']),
  template('match-day', 'Match day', 'Two teams and a ball', 110, true, matchDay, ['desert', 'ocean']),
  template('top-five', 'Top five', 'Count down your favourites', 40, true, countdown, ['ocean', 'city', 'desert', 'lake', 'villa']),
  template('three-tips', 'Three tips', 'Cards that stack up', 160, true, tips, ['villa', 'ocean', 'city']),
  template('travel-route', 'Travel route', 'A plane that draws your trip', 200, true, route, ['ocean']),
  template('big-quote', 'Big quote', 'A line worth sharing', 110, true, quote, ['city']),
  template('glitch-title', 'Glitch title', 'Broken signal, bright letters', 42, true, glitch, ['city']),
  template('year-in-review', 'Year in review', 'A year in five moments', 60, true, recap, ['ocean', 'lake', 'desert', 'villa', 'city']),
  template('name-captions', 'Name captions', 'Four ways to show who speaks', 40, true, lowerThirds, ['ocean', 'perfume']),
  template('end-screen', 'End screen', 'Finish with your next videos', 80, true, endScreen, ['desert', 'ocean', 'city']),
]
