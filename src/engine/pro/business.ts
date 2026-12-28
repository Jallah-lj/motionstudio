import { GLIDE } from '../edit-parts'
import { REEL } from '../event-templates'
import { assemble } from '../template-parts'
import type { ProTemplate } from './types'
import { appear, body, circle, CLEAN, DIDONE, during, fade, framed, grow, HEAVY, letters, lift, material, NEUTRAL, prop, rect, SCRIPTED, shade, slide, slot, SQUARE, TALL, times, WIDE, words } from './parts'

/** Adverts and announcements for shops, restaurants, salons, homes and jobs. */

const spotlight = () => {
  const length = 180
  return assemble('Product spotlight', length, '#efe6d8', [
    rect('Wall', 0, 0, 1080, 1350, '#f4ecdf', fade('#fbf6ed', '#e2d3bd', 90)), rect('Floor', 0, 1350, 1080, 570, '#d8c5a8', fade('#cdb794', '#eadcc6', 90)),
    rect('Arch', 200, 340, 680, 1120, '#b5532f', { cornerRadius: 340, ...fade('#c96a42', '#943a1c', 90), animate: { y: [[0, 1400, GLIDE], [34, 340]], height: [[0, 60, GLIDE], [34, 1120]] } }),
    ...body([slot('Product', 240, 400, 600, 900, { radius: 1 })], [[16, { scale: 0.7, opacity: 0 }], [44, { scale: 1, opacity: 1 }], [length - 1, { scale: 1.04 }, 'linear']]),
    circle('Step shadow', 540, 1500, 820, '#6b4a2c', { height: 90, y: 1470, opacity: 0.5, gradient: { type: 'radial', angle: 0, color: '#6b4a2c', startOpacity: 1, endOpacity: 0 } }), circle('Step', 540, 1420, 760, '#fbf6ed', { height: 130, y: 1390, ...fade('#ffffff', '#e2d3bd', 0) }),
    words('Name', 60, 130, 960, 120, 'The new classic', { align: 'center', fontFamily: DIDONE, letterSpacing: -2, fill: '#3b2114', ...letters('rise', 'word', 18, 5), inFrame: 26 }),
    words('Line', 60, 1580, 960, 50, 'Made slowly, by hand', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', fill: '#5d3a24', animate: slide('y', 1580, 40, 50) }),
    rect('Price tag', 390, 1680, 300, 110, '#3b2114', { cornerRadius: 55, animate: slide('y', 1680, 60, 58) }), words('Price', 390, 1706, 300, 52, '$48', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#fbf6ed', animate: slide('y', 1706, 60, 58) }),
  ], REEL)
}

const kineticSale = () => {
  const length = 150
  const row = (y: number, content: string, fill: string, from: number, to: number) => words('Row', from, y, 2900, 330, content, { fontFamily: TALL, letterSpacing: 4, fill, animate: { x: [[0, from, 'linear'], [length - 1, to]] } })
  return assemble('Kinetic sale', length, '#e8ff4a', [
    rect('Backdrop', 0, 0, 1080, 1920, '#dcff3c'),
    row(20, 'SALE SALE SALE SALE', '#11130a', 0, -760), row(330, 'SALE SALE SALE SALE', '#ffffff', -760, 0), row(1240, 'SALE SALE SALE SALE', '#ffffff', 0, -760), row(1550, 'SALE SALE SALE SALE', '#11130a', -760, 0),
    ...body([rect('Card', 110, 560, 860, 800, '#11130a', { cornerRadius: 60, ...lift(70, 30, '#4b5a08') }), slot('Product', 140, 590, 800, 540, { radius: 0.1 }), words('Offer', 160, 1148, 540, 160, '40% off', { fontFamily: HEAVY, fontStyle: 'bold', fontSize: 104, letterSpacing: -5, fill: '#dcff3c' }), words('When', 160, 1272, 560, 40, 'Everything, until Sunday', { fontFamily: CLEAN, fill: '#ffffff' }), circle('Arrow', 860, 1240, 130, '#dcff3c'), words('Arrow', 795, 1196, 130, 74, '→', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#11130a' })],
      [[8, { scale: 0, rotation: -14 }], [28, { scale: 1, rotation: -3 }], [90, { rotation: 3 }, 'easeInOut'], [length - 1, { rotation: -2 }, 'easeInOut']]),
  ], REEL)
}

const menu = () => {
  const length = 210
  const dishes = [['Grilled snapper', 'lime, pepper, rice', '14'], ['Jollof bowl', 'smoky tomato, plantain', '11'], ['Coconut cake', 'warm, with cream', '6']]
  return assemble('Restaurant menu', length, '#14100d', [
    material('wood', 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, brightness: -52, saturation: -30 } }), slot('Dish', 0, 0, 1080, 860, { animate: { scale: [[0, 1.14, 'easeOut'], [length - 1, 1]] } }), shade(0, 420, 1080, 442, 90, 1, '#17110c'),
    words('Restaurant', 60, 650, 960, 130, 'Chef’s table', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', fill: '#fff4e0', ...letters('fade', 'letter', 14, 2) }), rect('Rule', 440, 832, 200, 4, '#d9a441', { animate: grow('width', 200, 20) }),
    ...dishes.flatMap(([name, with_, price], index) => { const y = 910 + index * 216; const at = 30 + index * 14; return [words(name, 100, y, 700, 72, name, { fontFamily: DIDONE, fontStyle: 'bold', fill: '#fff4e0', animate: slide('x', 100, -80, at) }), words('With', 100, y + 92, 700, 40, with_, { fontFamily: CLEAN, fill: '#c9b69c', animate: slide('x', 100, -80, at + 4) }), words('Price', 820, y + 4, 160, 72, price, { align: 'right', fontFamily: DIDONE, fontStyle: 'bold', fill: '#e9b95a', animate: slide('x', 820, 80, at) }), rect('Line', 100, y + 170, 880, 2, '#6b563e', { animate: grow('width', 880, at + 6) })] }),
    rect('Button', 290, 1640, 500, 120, '#d9a441', { cornerRadius: 60, animate: slide('y', 1640, 80, 86) }), words('Button text', 290, 1672, 500, 48, 'Book a table', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#1c130b', animate: slide('y', 1672, 80, 86) }),
  ], REEL)
}

const realEstate = () => {
  const length = 210
  const fact = (x: number, number: string, what: string, at: number) => [words('Number', x, 1310, 280, 100, number, { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -4, fill: '#0f2b2a', animate: slide('y', 1310, 60, at) }), words('What', x, 1424, 280, 38, what, { align: 'center', fontFamily: CLEAN, fill: '#55706c', animate: slide('y', 1424, 60, at) })]
  return assemble('Home for sale', length, '#f2f0ea', [
    slot('House', 0, 0, 1080, 1180, { animate: { scale: [[0, 1.16, 'easeOut'], [length - 1, 1]] } }), shade(0, 0, 1080, 560, 270, 0.6),
    words('Just listed', 70, 110, 940, 150, 'Just listed', { fontFamily: DIDONE, fontStyle: 'bold', letterSpacing: -4, fill: '#ffffff', ...letters('rise', 'letter', 18, 2) }), words('Place', 76, 288, 900, 46, '12 Harbour Road', { fontFamily: CLEAN, fill: '#ffffff', animate: appear(24) }),
    rect('Sheet', 0, 1100, 1080, 820, '#f7f5ef', { cornerRadius: 56, animate: { y: [[16, 1920, GLIDE], [42, 1100]] } }), rect('Sheet', 0, 1500, 1080, 420, '#f7f5ef', { animate: { y: [[16, 2320, GLIDE], [42, 1500]] } }),
    words('Price', 90, 1160, 700, 100, '$245,000', { fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -5, fill: '#c2572b', animate: slide('y', 1160, 60, 34) }),
    ...fact(80, '4', 'bedrooms', 46), ...fact(400, '3', 'bathrooms', 52), ...fact(720, '1', 'pool', 58), rect('Divider', 390, 1330, 2, 120, '#c9d1cc', { animate: appear(56) }), rect('Divider', 710, 1330, 2, 120, '#c9d1cc', { animate: appear(56) }),
    slot('Agent', 90, 1590, 190, 190, { radius: 1, animate: { scale: [[62, 0, GLIDE], [80, 1]] } }), words('Agent name', 320, 1620, 500, 54, 'Your Name', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#0f2b2a', animate: appear(70) }), words('Phone', 320, 1694, 500, 42, 'Call or write today', { fontFamily: CLEAN, fill: '#55706c', animate: appear(74) }),
    prop('key', 770, 1590, 260, { rotation: -24, ...lift(20, 10), animate: { rotation: [[70, -90, GLIDE], [96, -24]], opacity: [[70, 0], [78, 1]] } }),
  ], REEL)
}

const hiring = () => {
  const length = 180
  return assemble('We are hiring', length, '#1b3bff', [
    rect('Backdrop', 0, 0, 1080, 1080, '#1b3bff'), circle('Shape', 900, 180, 620, '#ff6b3d', { animate: { scale: [[0, 0, GLIDE], [28, 1]] } }), rect('Shape', -140, 720, 560, 560, '#ffd23c', { cornerRadius: 40, animate: { rotation: [[0, -60, GLIDE], [40, 18]] } }), rect('Shape', 0, 916, 1080, 164, '#0b1a80'),
    slot('Team photo', 590, 90, 420, 520, { radius: 0.5, animate: { y: [[8, -600, GLIDE], [34, 90]] } }),
    words('We are', 70, 330, 700, 150, 'We’re', { fontFamily: HEAVY, fontStyle: 'bold', letterSpacing: -6, fill: '#ffffff', ...letters('rise', 'letter', 12, 2), inFrame: 14 }), words('Hiring', 64, 480, 980, 230, 'hiring', { fontFamily: HEAVY, fontStyle: 'bold', letterSpacing: -7, fill: '#ffffff', ...letters('rise', 'letter', 14, 3), inFrame: 22 }),
    ...['Designer', 'Driver', 'Shop manager'].map((job, index) => body([rect('Job', 70 + [0, 290, 510][index], 790, [270, 200, 390][index], 92, '#ffffff', { cornerRadius: 46 }), words('Job', 70 + [0, 290, 510][index], 814, [270, 200, 390][index], 40, job, { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#0b1a80' })], [[52 + index * 8, { scale: 0 }], [68 + index * 8, { scale: 1 }]])).flat(),
    words('Apply', 70, 944, 940, 46, 'Apply at yourcompany.com', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', animate: appear(86) }),
  ], SQUARE)
}

const review = () => {
  const length = 180
  return assemble('Customer review', length, '#f7d9d0', [
    rect('Backdrop', 0, 0, 1080, 1080, '#f6cfc4', fade('#fbe6df', '#f1b3a4', 70)), circle('Shape', 80, 990, 720, '#ea8d7a', { opacity: 0.5 }), circle('Shape', 1000, 110, 480, '#ffffff', { opacity: 0.5 }),
    ...body([rect('Card', 120, 190, 840, 700, '#ffffff', { cornerRadius: 48, ...lift(70, 34, '#9b4636') }), words('Quote mark', 170, 200, 200, 260, '“', { fontFamily: DIDONE, fontStyle: 'bold', fill: '#ea8d7a' }), words('Review', 180, 430, 720, 60, 'The best service I have ever had. They remembered my name!', { height: 240, fontFamily: DIDONE, fill: '#3b1d17', lineHeight: 1.25, inFrame: 30, ...letters('fade', 'word', 8, 3) }), slot('Customer', 180, 710, 130, 130, { radius: 1 }), words('Name', 340, 726, 400, 46, 'Happy customer', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#3b1d17' }), words('From', 340, 784, 400, 34, 'visited in June', { fontFamily: CLEAN, fill: '#946a60' })], [[0, { y: 700, rotation: 8 }], [28, { y: 0, rotation: 0 }]]),
    ...times(5, (index) => words('Star', 420 + index * 92, 270, 92, 84, '★', { align: 'center', fontFamily: 'Segoe UI Symbol, Arial, sans-serif', fill: '#f5a623', animate: { scale: [[70 + index * 6, 0, GLIDE], [82 + index * 6, 1]], rotation: [[70 + index * 6, -90, GLIDE], [86 + index * 6, 0]] } })),
  ], SQUARE)
}

const beforeAfter = () => {
  const length = 180
  const tag = (name: string, x: number, y: number, fill: string, ink: string, at: number) => body([rect('Label', x, y, 300, 96, fill, { cornerRadius: 48 }), words('Label', x, y + 24, 300, 46, name, { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: ink })], [[at, { scale: 0 }], [at + 14, { scale: 1 }]])
  return assemble('Before and after', length, '#ffffff', [
    slot('Before', 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, saturation: -60, brightness: -8 } }),
    slot('After', 0, 0, 1080, 1920, { mask: { shape: 'rectangle', x: 0.5, y: 0.5, width: 1, height: 1, rotation: 0, feather: 0, round: 0, invert: false }, animate: { maskX: [[20, 1.5, GLIDE], [60, 1.018, 'easeInOut'], [100, 0.648, 'easeInOut'], [150, 0.5]] } }),
    ...body([rect('Handle', 536, 0, 8, 1920, '#ffffff', lift(20, 0)), circle('Handle', 540, 960, 110, '#ffffff', lift(24, 4)), words('Handle', 480, 926, 120, 56, '‹ ›', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#1a1a1f' })], [[20, { x: 540 }], [60, { x: 20 }, 'easeInOut'], [100, { x: -380 }, 'easeInOut'], [150, { x: -540 }]]),
    shade(0, 1320, 1080, 600, 90, 0.8), ...tag('Before', 60, 130, '#1a1a1f', '#ffffff', 6), ...tag('After', 720, 130, '#ffffff', '#1a1a1f', 56),
    words('Headline', 70, 1540, 940, 130, 'What a change', { fontFamily: DIDONE, fontStyle: 'bold', letterSpacing: -4, fill: '#ffffff', animate: slide('y', 1540, 60, 70) }), words('Line', 76, 1702, 900, 46, 'Book yours this week', { fontFamily: CLEAN, fill: '#ffffff', animate: slide('y', 1702, 60, 78) }),
  ], REEL)
}

const salon = () => {
  const length = 210
  const prices = [['Knotless braids', '45'], ['Silk press', '30'], ['Bridal hair', '90'], ['Trim and care', '15']]
  return assemble('Salon prices', length, '#f3dfe4', [
    rect('Backdrop', 0, 0, 1080, 1920, '#f5e3e6'), rect('Side', 0, 0, 430, 1920, '#7b2340', { animate: grow('width', 430, 0, 26) }), slot('Style', 90, 150, 680, 860, { radius: 0.5, animate: { y: [[10, -900, GLIDE], [40, 150]] } }),
    words('Hair', 560, 1020, 480, 200, 'Hair', { fontFamily: DIDONE, fontStyle: 'italic', letterSpacing: -6, fill: '#7b2340', ...lift(10, 0, '#f5e3e6'), animate: slide('x', 560, 100, 32) }), words('And care', 790, 1196, 250, 50, '& care', { fontFamily: DIDONE, fill: '#7b2340', animate: slide('x', 780, 100, 38) }),
    ...prices.flatMap(([what, price], index) => { const y = 1280 + index * 124; const at = 50 + index * 9; return [words(what, 480, y, 420, 48, what, { fontFamily: CLEAN, fill: '#4b1a2b', animate: slide('y', y, 40, at) }), words('Price', 880, y - 6, 140, 58, '$' + price, { align: 'right', fontFamily: DIDONE, fontStyle: 'bold', fill: '#7b2340', animate: slide('y', y - 6, 40, at) }), rect('Line', 480, y + 82, 540, 2, '#c993a5', { animate: grow('width', 540, at) })] }),
    words('Book', 50, 1300, 330, 72, 'Book\nyour\nchair', { fontFamily: DIDONE, fontStyle: 'italic', lineHeight: 1.1, fill: '#ffe9ee', animate: appear(66) }), words('Open', 50, 1600, 330, 38, 'Tuesday to\nSaturday,\n9 to 6', { fontFamily: CLEAN, lineHeight: 1.4, fill: '#f0bfcc', animate: appear(76) }),
  ], REEL)
}

const lookbook = () => {
  const length = 240
  const looks = [0, 1, 2]
  return assemble('Fashion lookbook', length, '#f4f1ea', [
    rect('Backdrop', 0, 0, 1080, 1920, '#f4f1ea'),
    ...looks.flatMap((index) => { const at = index * 80; const end = index === 2 ? null : at + 80; return during(at, end, [slot(`Look ${index + 1}`, [0, 200, 90][index], [0, 260, 420][index], [820, 880, 900][index], [1360, 1220, 1220][index], { animate: { y: [[at, [160, 460, 620][index], GLIDE], [at + 26, [0, 260, 420][index]]], opacity: [[at, 0], [at + 10, 1]] } }), words('Number', [842, 30, 60][index], [80, 60, 60][index], 240, 200, `0${index + 1}`, { fontFamily: DIDONE, fill: '#17140f', animate: appear(at + 8) }), words('Look name', [80, 200, 90][index], [1420, 1530, 1690][index], 840, 96, ['The linen suit', 'Sunday dress', 'Evening gold'][index], { fontFamily: DIDONE, fontStyle: 'italic', fill: '#17140f', animate: slide('y', [1420, 1530, 1690][index], 60, at + 14) }), words('Detail', [84, 204, 94][index], [1546, 1656, 1816][index], 840, 38, ['Undyed, cut in Monrovia', 'Cotton, in six colours', 'Silk, made to order'][index], { fontFamily: CLEAN, fill: '#6b6457', animate: appear(at + 26) })]) }),
    words('Brand', 895, 900, 700, 40, 'Your Label, spring 2027', { x: 692, y: 1180, rotation: 90, align: 'center', fontFamily: CLEAN, fill: '#17140f' }),
  ], REEL)
}

const podcast = () => {
  const length = 210
  return assemble('Podcast episode', length, '#231942', [
    rect('Backdrop', 0, 0, 1080, 1080, '#2c1f57', fade('#1b1236', '#5a3a9b', 60)), circle('Glow', 800, 480, 900, '#ff7d5c', { gradient: { type: 'radial', angle: 0, color: '#ff7d5c', startOpacity: 0.6, endOpacity: 0 } }),
    slot('Guest', 560, 90, 440, 560, { radius: 0.5, strokeColor: '#ffb35c', strokeWidth: 8, animate: { scale: [[8, 0, GLIDE], [30, 1]] } }), prop('mic', 400, 330, 250, { rotation: -14, ...lift(40, 20), animate: { y: [[14, 1200, GLIDE], [42, 330]] } }),
    words('Episode', 70, 100, 400, 46, 'Episode 24', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffb35c', animate: appear(16) }), words('Show', 66, 170, 440, 84, 'Late\nnight\nstories', { fontFamily: HEAVY, fontStyle: 'bold', letterSpacing: -4, lineHeight: 1, fill: '#ffffff', ...letters('rise', 'word', 14, 5) }),
    ...times(44, (index) => { const x = 70 + index * 21.6; const high = 24 + ((index * 67) % 110); return rect('Voice', x, 800 - high / 2, 11, high, index < 20 ? '#ffb35c' : '#ffffff', { cornerRadius: 5, animate: { height: times(9, (step): [number, number, 'easeInOut'] => [step * 25 + (index % 6), step % 2 ? high : high * 0.3, 'easeInOut']), y: times(9, (step): [number, number, 'easeInOut'] => [step * 25 + (index % 6), 800 - (step % 2 ? high : high * 0.3) / 2, 'easeInOut']) } }) }),
    words('Topic', 70, 900, 940, 58, 'How I started with nothing', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', animate: slide('y', 900, 40, 40) }), words('Guest name', 70, 980, 940, 40, 'with Your Guest, out now', { fontFamily: CLEAN, fill: '#d6caf2', animate: slide('y', 980, 40, 46) }),
  ], SQUARE)
}

const party = () => {
  const length = 180
  const colors = ['#ff5a1f', '#ffc21a', '#12a05c', '#e4245c', '#1b6fe0']
  return assemble('Party flyer', length, '#160a1c', [
    rect('Backdrop', 0, 0, 1080, 1920, '#f5a312'), ...times(20, (index) => rect('Sunray', 540, 860, 1700, 150, colors[index % 5], { pivot: 'topLeft', animate: { rotation: [[0, index * 18, 'linear'], [length - 1, index * 18 + 36]] } })), circle('Sun', 540, 860, 900, '#160a1c'), ...times(24, (index) => circle('Dot', 540 + Math.cos((index * Math.PI) / 12) * 430, 860 + Math.sin((index * Math.PI) / 12) * 430, 34, index % 2 ? '#ffc21a' : '#ffffff', { animate: { opacity: times(10, (step): [number, number, 'hold'] => [step * 18, (step + index) % 2 ? 0.25 : 1, 'hold']) } })),
    slot('DJ', 190, 510, 700, 700, { radius: 1, animate: { scale: times(10, (step): [number, number, 'easeOut'] => [step * 18, step % 2 ? 1 : 1.05, 'easeOut']) } }),
    rect('Ribbon', -40, 1220, 1160, 230, '#e4245c', { rotation: -4, animate: { x: [[10, -1300, GLIDE], [30, -40]] } }), words('Title', 20, 1248, 1040, 178, 'AFRO NIGHT', { rotation: -4, align: 'center', fontFamily: TALL, letterSpacing: 4, fill: '#ffffff', inFrame: 20, ...letters('stamp', 'letter', 10, 2) }),
    rect('Info', 0, 1500, 1080, 420, '#160a1c'), words('Date', 60, 1550, 960, 110, 'FRIDAY 20 NOV', { align: 'center', fontFamily: TALL, letterSpacing: 4, fill: '#ffc21a', animate: slide('y', 1550, 50, 40) }), words('Place', 60, 1694, 960, 50, 'Beach House, from 9 till late', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', animate: slide('y', 1694, 50, 46) }),
    words('Hosts', 60, 1772, 960, 42, 'DJ One, DJ Two, live drums', { align: 'center', fontFamily: CLEAN, fill: '#f0c7d6', animate: slide('y', 1772, 50, 52) }), words('Topline', 60, 130, 960, 150, 'ALL NIGHT', { align: 'center', fontFamily: TALL, letterSpacing: 12, fill: '#ffffff', strokeColor: '#160a1c', strokeWidth: 14, ...letters('bounce', 'letter', 18, 3) }),
  ], REEL)
}

const course = () => {
  const length = 210
  return assemble('Online class', length, '#fdf7e7', [
    rect('Paper', 0, 0, 1920, 1080, '#fdf7e7'), ...times(48, (index) => rect('Square paper', index * 40, 0, 2, 1080, '#b9d4e8', { opacity: 0.5 })), ...times(27, (index) => rect('Square paper', 0, index * 40, 1920, 2, '#b9d4e8', { opacity: 0.5 })),
    ...body(framed('laptop', 860, 190, 1000, 'Lesson'), [[0, { x: 1100 }], [34, { x: 0 }], [length - 1, { scale: 1.03 }, 'linear']]),
    words('Learn', 110, 190, 760, 76, 'Learn to', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#1d2b53', animate: slide('x', 110, -80, 14) }), rect('Marker', 100, 330, 640, 90, '#ffd84a', { rotation: -1, animate: grow('width', 640, 30) }), words('Topic', 104, 270, 800, 150, 'edit video', { fontFamily: HEAVY, fontStyle: 'bold', fontSize: 128, letterSpacing: -7, fill: '#1d2b53', animate: slide('x', 104, -80, 20) }),
    ...['8 short lessons', 'No experience needed', 'Start any day'].flatMap((line, index) => [circle('Tick', 140, 548 + index * 92, 54, '#1f9d6b', { animate: { scale: [[48 + index * 10, 0, GLIDE], [60 + index * 10, 1]] } }), words('Tick', 113, 526 + index * 92, 54, 36, '✓', { align: 'center', fontFamily: 'Segoe UI Symbol, Arial, sans-serif', fontStyle: 'bold', fill: '#ffffff', animate: appear(54 + index * 10, 6) }), words('Point', 190, 522 + index * 92, 640, 46, line, { fontFamily: CLEAN, fill: '#1d2b53', animate: slide('x', 190, -40, 50 + index * 10) })]),
    rect('Button', 110, 850, 440, 116, '#1d2b53', { cornerRadius: 24, animate: slide('y', 850, 60, 84) }), words('Button text', 110, 880, 440, 48, 'Join for free', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', animate: slide('y', 880, 60, 84) }), words('Note', 590, 868, 400, 60, 'see you there!', { rotation: -5, fontFamily: SCRIPTED, fill: '#d8553b', animate: appear(100) }),
  ], WIDE)
}

const fitness = () => {
  const length = 180
  return assemble('Gym challenge', length, '#0c0d0f', [
    slot('Training', 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, saturation: -100, contrast: 34, brightness: -14, grain: 18 }, animate: { scale: [[0, 1.2, GLIDE], [40, 1.04, 'linear'], [length - 1, 1.1]] } }), shade(0, 700, 1080, 1220, 90, 0.95),
    rect('Slash', -300, 780, 1800, 170, '#c8ff1f', { rotation: -12, opacity: 0.94, animate: { x: [[6, -2100, GLIDE], [24, -300]] } }), words('No excuses', -40, 806, 1160, 120, 'NO EXCUSES  NO EXCUSES', { rotation: -12, align: 'center', fontFamily: TALL, fontSize: 104, letterSpacing: 6, fill: '#0c0d0f', inFrame: 20 }),
    words('Number', 40, 1110, 700, 420, '30', { fontFamily: TALL, letterSpacing: -4, fill: '#c8ff1f', animate: { scale: [[28, 2, 'easeIn'], [38, 1]], opacity: [[28, 0], [34, 1]] } }), words('Days', 470, 1190, 560, 130, 'DAYS', { fontFamily: TALL, letterSpacing: 4, fill: '#ffffff', animate: slide('x', 470, 120, 40) }), words('Challenge', 474, 1334, 560, 76, 'CHALLENGE', { fontFamily: TALL, letterSpacing: 4, fill: '#ffffff', animate: slide('x', 474, 120, 46) }),
    prop('dumbbell', 560, 1480, 480, { rotation: -16, ...lift(40, 20), animate: { rotation: [[50, 120, GLIDE], [76, -16]], x: [[50, 1200, GLIDE], [76, 560]] } }), words('Join', 60, 1680, 520, 46, 'Starts Monday.\nFirst week free.', { fontFamily: CLEAN, fontStyle: 'bold', lineHeight: 1.4, fill: '#ffffff', animate: appear(70) }),
  ], REEL)
}

const opening = () => {
  const length = 180
  return assemble('Grand opening', length, '#f7f0e2', [
    slot('New shop', 0, 0, 1080, 1920, { animate: { scale: [[60, 1.12, 'easeOut'], [length - 1, 1]] } }), shade(0, 1050, 1080, 870, 90, 0.86),
    ...[0, 1].flatMap((side) => body(times(6, (index) => rect('Curtain', side * 540 + index * 90, 0, 92, 1920, '#a5121f', fade('#6d0913', '#d02b3a', 0))), [[0, { x: 0 }], [46, { x: 0 }, [0.6, 0, 0.2, 1]], [86, { x: side ? 560 : -560 }]])),
    ...body([rect('Ribbon', -20, 880, 562, 90, '#f2c84b', fade('#c89322', '#fbe7a0', 90))], [[30, { x: 0, rotation: 0 }, 'easeIn'], [62, { x: -700, rotation: 14 }]]), ...body([rect('Ribbon', 538, 880, 562, 90, '#f2c84b', fade('#c89322', '#fbe7a0', 90))], [[30, { x: 0, rotation: 0 }, 'easeIn'], [62, { x: 700, rotation: -14 }]]),
    words('We are', 60, 1250, 960, 70, 'We are', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', fill: '#ffeec6', animate: appear(80) }), words('Open', 60, 1310, 960, 300, 'Open', { align: 'center', fontFamily: DIDONE, fontStyle: 'bold', letterSpacing: -8, fill: '#ffffff', inFrame: 84, ...letters('rise', 'letter', 20, 4) }), words('Come by', 60, 1680, 960, 50, 'Free coffee all Saturday', { align: 'center', fontFamily: CLEAN, fill: '#ffffff', animate: appear(108) }),
  ], REEL)
}

const template = (id: string, name: string, description: string, posterFrame: number, create: ProTemplate['create'], samples?: ProTemplate['samples']): ProTemplate => ({ id, name, description, category: 'business', posterFrame, photos: true, samples, create })

export const BUSINESS: ProTemplate[] = [
  template('product-spotlight', 'Product spotlight', 'One product on a quiet stage', 90, spotlight, ['cream']),
  template('home-for-sale', 'Home for sale', 'A house, its price and the facts', 110, realEstate, ['villa', 'ocean']),
  template('restaurant-menu', 'Restaurant menu', 'Dishes and prices', 110, menu, ['collection']),
  template('kinetic-sale', 'Kinetic sale', 'Huge words that never stop', 60, kineticSale, ['serum']),
  template('fashion-lookbook', 'Fashion lookbook', 'Three looks, one after another', 50, lookbook, ['cream', 'desert', 'perfume']),
  template('party-flyer', 'Party flyer', 'Sun rays, drums and a date', 90, party, ['city']),
  template('before-after', 'Before and after', 'A slider that shows the change', 100, beforeAfter, ['villa', 'villa']),
  template('gym-challenge', 'Gym challenge', 'Loud, dark and on the move', 100, fitness, ['lake']),
  template('salon-prices', 'Salon prices', 'Services with a price list', 110, salon, ['serum']),
  template('podcast-episode', 'Podcast episode', 'A guest and a moving voice', 90, podcast, ['ocean']),
  template('grand-opening', 'Grand opening', 'Curtains open, ribbon cut', 130, opening, ['villa']),
  template('we-are-hiring', 'We are hiring', 'Open jobs in bold shapes', 100, hiring, ['city']),
  template('customer-review', 'Customer review', 'Kind words and five stars', 120, review, ['desert']),
  template('online-class', 'Online class', 'Invite people to a course', 120, course, ['aurora']),
]
