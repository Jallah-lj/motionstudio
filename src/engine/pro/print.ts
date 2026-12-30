import { GLIDE } from '../edit-parts'
import { REEL, SERIF } from '../event-templates'
import { assemble } from '../template-parts'
import type { Layer } from '../types'
import type { ProTemplate } from './types'
import { appear, body, card, circle, CLEAN, DIDONE, during, fade, grow, letters, lift, material, NEUTRAL, prop, rect, SCRIPTED, slide, slot, TALL, times, TYPED, words } from './parts'

/** Newspapers, tickets, letters and everything else that is made of paper. */

const INK = '#1d1a16'
const PRESS = { ...NEUTRAL, saturation: -100, contrast: 26, grain: 30, fade: 16, warmth: 14 }
const line = (x: number, y: number, width: number, height = 3, fill = INK) => rect('Rule', x, y, width, height, fill)
/** Rows of grey that stand for small print. */
const column = (x: number, y: number, width: number, rows: number, fill = INK, gap = 22) => times(rows, (index) => rect('Print', x, y + index * gap, index % 7 === 6 ? width * 0.6 : width - ((index * 37) % 5) * 4, 7, fill, { opacity: 0.42 }))
const dashed = (x: number, y: number, count: number, step: number, fill: string, upright = false) => times(count, (index) => rect('Tear line', upright ? x : x + index * step, upright ? y + index * step : y, upright ? 4 : step / 2, upright ? step / 2 : 4, fill))
const barcode = (x: number, y: number, width: number, height: number, fill = INK, upright = false) => {
  let at = 0
  return times(34, (index) => {
    const thick = 3 + ((index * 53) % 4) * 3
    const bar = upright ? rect('Bar', x, y + at, width, thick, fill) : rect('Bar', x + at, y, thick, height, fill)
    at += thick + 4 + ((index * 31) % 3) * 3
    return { bar, end: at }
  }).flatMap(({ bar, end }) => (end < (upright ? height : width) ? [bar] : []))
}

const newspaper = () => {
  const length = 210
  const page: Layer[] = [
    material('newsprint', 60, 130, 960, 1660, lift(70, 30)),
    words('Price', 110, 176, 400, 26, 'MORNING EDITION', { fontFamily: SERIF, fill: INK }), words('Date', 570, 176, 400, 26, 'No. 01, price: one smile', { align: 'right', fontFamily: SERIF, fill: INK }),
    line(110, 220, 860, 5), words('Name of the paper', 100, 238, 880, 126, 'The Good News', { align: 'center', fontFamily: 'Old English Text MT, Bodoni Moda Variable, Georgia, serif', fontStyle: 'bold', fill: INK }), line(110, 396, 860, 5), line(110, 406, 860, 2),
    words('Headline', 100, 432, 880, 150, 'SHE DID IT!', { align: 'center', fontFamily: TALL, letterSpacing: 2, fill: INK }),
    slot('Front page photo', 110, 636, 860, 640, { adjust: PRESS }),
    words('Caption', 110, 1292, 860, 30, 'The whole town came out to celebrate the news', { fontFamily: SERIF, fontStyle: 'italic', fill: INK }),
    line(110, 1344, 860, 2),
    ...column(110, 1372, 268, 15), ...column(406, 1372, 268, 15), ...column(702, 1372, 268, 15),
    line(391, 1366, 2, 340), line(687, 1366, 2, 340),
  ]
  return assemble('Newspaper', length, '#14110e', [
    material('stone', 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, brightness: -16 } }),
    ...body(page, [[0, { scale: 0.04, rotation: -1080, opacity: 0 }, [0.2, 0.6, 0.3, 1]], [6, { opacity: 1 }], [44, { scale: 1, rotation: -3 }], [length - 1, { scale: 1.07, rotation: 1 }, 'linear']]),
    ...body([rect('Stamp', 610, 1180, 370, 130, '#c1272d00', { strokeColor: '#c1272d', strokeWidth: 9, cornerRadius: 10 }), words('Stamp', 610, 1206, 370, 66, 'EXCLUSIVE', { align: 'center', fontFamily: TALL, letterSpacing: 6, fill: '#c1272d' })], [[62, { scale: 2.6, opacity: 0, rotation: -12 }, 'easeIn'], [70, { scale: 1, opacity: 0.94 }]]),
  ], REEL)
}

const magazine = () => {
  const length = 180
  return assemble('Magazine cover', length, '#d9d2c6', [
    slot('Cover photo', 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, contrast: 10, saturation: 6 }, animate: { scale: [[0, 1.12, GLIDE], [50, 1.02, 'linear'], [length - 1, 1.06]] } }),
    rect('Top shade', 0, 0, 1080, 620, '#000000', { gradient: { type: 'linear', angle: 90, color: '#000000', startOpacity: 0.6, endOpacity: 0 } }),
    rect('Shade', 0, 1050, 1080, 870, '#000000', { gradient: { type: 'linear', angle: 90, color: '#000000', startOpacity: 0, endOpacity: 0.78 } }),
    words('Title', 20, 84, 1040, 300, 'VISION', { align: 'center', fontFamily: DIDONE, letterSpacing: -4, fill: '#ffffff', ...letters('rise', 'letter', 20, 3) }),
    words('Issue', 70, 452, 460, 34, 'The founders issue', { fontFamily: CLEAN, fill: '#ffffff', animate: appear(26) }), words('Season', 550, 452, 460, 34, 'Spring 2027', { align: 'right', fontFamily: CLEAN, fill: '#ffffff', animate: appear(30) }),
    words('Story 1', 70, 700, 420, 54, 'How she\nbuilt it\nfrom nothing', { fontFamily: DIDONE, fontStyle: 'italic', fill: '#ffffff', lineHeight: 1.1, animate: slide('x', 70, -90, 36) }),
    words('Story 2', 590, 1010, 420, 54, '21 ideas\nfor a new\nstart', { align: 'right', fontFamily: DIDONE, fontStyle: 'italic', fill: '#ffffff', lineHeight: 1.1, animate: slide('x', 590, 90, 44) }),
    words('Name', 60, 1330, 960, 190, 'Your Name', { fontFamily: DIDONE, fontStyle: 'bold', letterSpacing: -5, fill: '#ffe08a', animate: slide('y', 1330, 80, 52) }),
    words('Line', 70, 1562, 620, 50, 'The interview everyone\nis talking about', { fontFamily: CLEAN, fill: '#ffffff', animate: slide('y', 1562, 60, 60) }),
    rect('Bar code', 790, 1620, 220, 170, '#ffffff', { animate: appear(66) }),
    ...barcode(806, 1636, 190, 110, '#000000').map((bar) => ({ ...bar, inFrame: 72 })), words('Number', 790, 1752, 220, 24, '9 771234 567003', { align: 'center', fontFamily: TYPED, fill: '#000000', inFrame: 72 }),
  ], REEL)
}

const wanted = () => {
  const length = 180
  const brown = '#3b2412'
  return assemble('Wanted poster', length, '#3a2413', [
    material('wood', 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, brightness: -22 } }),
    ...body([
      material('kraft', 110, 180, 860, 1500, { ...lift(50, 24), adjust: { ...NEUTRAL, brightness: 10, saturation: -14 } }),
      rect('Border', 146, 216, 788, 1428, '#ffffff00', { strokeColor: brown, strokeWidth: 6 }), rect('Border', 160, 230, 760, 1400, '#ffffff00', { strokeColor: brown, strokeWidth: 2 }),
      words('Wanted', 160, 262, 760, 212, 'WANTED', { align: 'center', fontFamily: 'Rockwell Extra Bold, Rockwell, Georgia, serif', fontStyle: 'bold', fontSize: 132, fill: brown }),
      words('For', 160, 486, 760, 46, 'for being far too kind', { align: 'center', fontFamily: SERIF, fontStyle: 'italic bold', fill: brown }),
      slot('Photo', 250, 580, 580, 640, { adjust: { ...PRESS, warmth: 60, saturation: -70 }, strokeColor: brown, strokeWidth: 8 }),
      words('Name', 160, 1260, 760, 92, 'Your Name', { align: 'center', fontFamily: SERIF, fontStyle: 'bold', fill: brown }),
      line(260, 1382, 560, 4, brown),
      words('Reward', 160, 1404, 760, 110, '$10,000', { align: 'center', fontFamily: 'Rockwell Extra Bold, Rockwell, Georgia, serif', fontStyle: 'bold', fill: brown }),
      words('Reward for', 160, 1540, 760, 42, 'reward in hugs', { align: 'center', fontFamily: SERIF, fontStyle: 'italic', fill: brown }),
    ], [[0, { y: -1700, rotation: 10 }], [24, { y: 0, rotation: -4 }, 'easeInOut'], [40, { rotation: 2.4 }, 'easeInOut'], [56, { rotation: -1.4 }]], { x: 540, y: 210 }),
    ...[540].flatMap((x) => [circle('Nail', x + 5, 222, 40, '#000000', { opacity: 0.4 }), circle('Nail', x, 214, 38, '#8d8f96', { ...fade('#d9dbe0', '#4c4e55', 50) })]),
  ], REEL)
}

const boarding = () => {
  const length = 210
  const navy = '#12305c'
  const field = (x: number, y: number, label: string, value: string, size = 62) => [words('Label', x, y, 400, 28, label, { fontFamily: CLEAN, fill: '#6f7f97' }), words(label, x, y + 38, 420, size, value, { fontFamily: CLEAN, fontStyle: 'bold', fill: navy })]
  return assemble('Boarding pass', length, '#77b7ea', [
    rect('Sky', 0, 0, 1080, 1920, '#3f8fdc', fade('#2f7bd0', '#cfe9fb', 90)),
    ...times(6, (index) => circle('Cloud', (index * 330) % 1200, 300 + index * 290, 460, '#ffffff', { height: 170, opacity: 0.4, animate: { x: [[0, ((index * 330) % 1200) - 300, 'linear'], [length - 1, ((index * 330) % 1200) - 120]] } })),
    ...body([
      rect('Ticket', 120, 420, 840, 1260, '#ffffff', { cornerRadius: 44, ...lift(60, 34, '#1b4a7d') }), rect('Head', 120, 420, 840, 170, navy, { cornerRadius: 44 }), rect('Head', 120, 520, 840, 70, navy),
      words('Title', 170, 470, 500, 54, 'Boarding pass', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff' }), words('Class', 610, 474, 300, 46, 'First class', { align: 'right', fontFamily: CLEAN, fill: '#ffc75f' }),
      words('From', 170, 640, 320, 150, 'ROB', { fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -4, fill: navy }), words('To', 590, 640, 320, 150, 'ACC', { align: 'right', fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -4, fill: navy }),
      words('From city', 170, 804, 320, 38, 'Monrovia', { fontFamily: CLEAN, fill: '#6f7f97' }), words('To city', 590, 804, 320, 38, 'Accra', { align: 'right', fontFamily: CLEAN, fill: '#6f7f97' }),
      ...dashed(470, 734, 6, 24, '#a9b8cc'),
      ...field(170, 900, 'Passenger', 'Your Name'), ...field(170, 1046, 'Date', '12 December'), ...field(630, 1046, 'Gate', 'B7'), ...field(170, 1192, 'Boarding', '08:45'), ...field(630, 1192, 'Seat', '1A'),
      circle('Notch', 120, 1370, 60, '#8fc3ee'), circle('Notch', 960, 1370, 60, '#a4d0f2'), ...dashed(166, 1368, 31, 24, '#b9c6d8'),
      ...barcode(180, 1440, 730, 170, navy),
    ], [[0, { y: 1700, rotation: 9 }], [40, { y: 0, rotation: -3 }], [length - 1, { rotation: 1.5, y: -16 }, 'linear']]),
    prop('plane', -500, 90, 560, { rotation: -12, animate: { x: [[24, -600, 'linear'], [130, 1200]], y: [[24, 420, 'linear'], [130, 200]] } }),
    words('Headline', 60, 110, 960, 118, 'We are going!', { align: 'center', fontFamily: SCRIPTED, fontStyle: 'bold', fill: '#ffffff', ...lift(18, 6, '#1b4a7d'), ...letters('pop', 'word', 14, 5) }),
  ], REEL)
}

const passport = () => {
  const length = 210
  const stamp = (x: number, y: number, turn: number, color: string, place: string, note: string, frame: number, round: boolean) =>
    body([
      ...(round ? [circle('Stamp', x + 170, y + 170, 340, '#ffffff00', { strokeColor: color, strokeWidth: 9 }), circle('Stamp', x + 170, y + 170, 290, '#ffffff00', { strokeColor: color, strokeWidth: 3 })] : [rect('Stamp', x, y + 60, 380, 220, '#ffffff00', { strokeColor: color, strokeWidth: 9, cornerRadius: 20 }), rect('Stamp', x + 16, y + 76, 348, 188, '#ffffff00', { strokeColor: color, strokeWidth: 3, cornerRadius: 12 })]),
      words('Place', x + (round ? 0 : 20), y + 116, 340, 58, place, { align: 'center', fontFamily: TALL, letterSpacing: 4, fill: color }), words('Date', x + (round ? 0 : 20), y + 192, 340, 32, note, { align: 'center', fontFamily: TYPED, fontStyle: 'bold', fill: color }),
    ], [[frame, { scale: 2.2, opacity: 0, rotation: turn }, 'easeIn'], [frame + 7, { scale: 1, opacity: 0.82 }]])
  return assemble('Passport stamps', length, '#123a3a', [
    rect('Desk', 0, 0, 1080, 1920, '#164646', fade('#1d5a58', '#0a2626', 80)),
    rect('Cover', 60, 150, 960, 1640, '#7c1f2b', { cornerRadius: 40, ...lift(70, 34) }), material('paper', 90, 176, 900, 780, { radius: 0.05, adjust: { ...NEUTRAL, tint: -18, warmth: -6 } }), material('paper', 90, 976, 900, 786, { radius: 0.05, adjust: { ...NEUTRAL, tint: -18, warmth: -6 } }), rect('Fold', 90, 950, 900, 34, '#3f4a40', { opacity: 0.35 }),
    ...times(12, (index) => circle('Pattern', 540, 566, 200 + index * 56, '#ffffff00', { strokeColor: '#6fa58d', strokeWidth: 2, opacity: 0.3, height: 120 + index * 50, y: 566 - 60 - index * 25 })),
    slot('Photo', 140, 1060, 330, 430, { radius: 0.06, adjust: { ...NEUTRAL, contrast: 6 } }),
    ...[['Name', 'Your Name'], ['Born to', 'Travel'], ['Issued', 'Summer 2027']].flatMap(([label, value], index) => [words('Label', 520, 1064 + index * 146, 420, 28, label, { fontFamily: CLEAN, fill: '#5e7268' }), words(label, 520, 1098 + index * 146, 440, 56, value, { fontFamily: SERIF, fontStyle: 'bold', fill: '#1f2f2a' })]),
    words('Machine line', 130, 1580, 820, 36, 'P<TRAVEL<<YOUR<NAME<<<<<<<<<<<<<<<<<', { fontFamily: TYPED, fontStyle: 'bold', fill: '#1f2f2a' }), words('Machine line', 130, 1640, 820, 36, '2027<<<<WORLD<<<<<<<<<<<<<<<<<<<07', { fontFamily: TYPED, fontStyle: 'bold', fill: '#1f2f2a' }),
    ...stamp(140, 230, -14, '#b3242b', 'PARIS', '04 JUN 2027', 24, true), ...stamp(560, 260, 9, '#1c4fa0', 'TOKYO', '18 JUN 2027', 48, false), ...stamp(180, 580, 8, '#23754a', 'ACCRA', '02 JUL 2027', 72, false), ...stamp(600, 570, -10, '#6a2f8f', 'LIMA', '21 JUL 2027', 96, true),
  ], REEL)
}

const concert = () => {
  const length = 180
  return assemble('Concert ticket', length, '#1a0b3b', [
    rect('Backdrop', 0, 0, 1080, 1920, '#2a0f5e', fade('#12062e', '#5a1fb5', 90)),
    ...times(5, (index) => rect('Beam', 140 + index * 200, -200, 90, 1700, index % 2 ? '#ff4fa3' : '#57c8ff', { opacity: 0.24, pivot: 'topLeft', gradient: { type: 'linear', angle: 90, color: index % 2 ? '#ff4fa3' : '#57c8ff', startOpacity: 1, endOpacity: 0 }, animate: { rotation: [[0, 24 - index * 12, 'easeInOut'], [60, -20 + index * 8, 'easeInOut'], [120, 18 - index * 9, 'easeInOut'], [length - 1, -12 + index * 6]] } })),
    ...body([
      rect('Ticket', 90, 520, 900, 880, '#ffd84d', { cornerRadius: 34, ...lift(70, 40) }), slot('Artist', 120, 550, 620, 820, { radius: 0.06, adjust: { ...NEUTRAL, contrast: 18, saturation: 10 } }), rect('Shade', 120, 1010, 620, 360, '#000000', { cornerRadius: 24, gradient: { type: 'linear', angle: 90, color: '#000000', startOpacity: 0, endOpacity: 0.85 } }),
      words('Artist name', 150, 1140, 560, 100, 'THE BAND', { fontFamily: TALL, letterSpacing: 3, fill: '#ffffff' }), words('Venue', 150, 1272, 560, 40, 'City Stadium, doors open 6 pm', { fontFamily: CLEAN, fill: '#ffe9a0' }),
      ...dashed(764, 540, 21, 40, '#1a0b3b', true), circle('Notch', 766, 520, 64, '#2f1168'), circle('Notch', 766, 1400, 64, '#4c1a9b'),
      words('Admit', 480, 880, 740, 104, 'ADMIT ONE', { rotation: 90, align: 'center', fontFamily: TALL, letterSpacing: 8, fill: '#1a0b3b' }), words('Seat', 640, 942, 600, 32, 'Row A, seat 12', { rotation: 90, align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#1a0b3b' }),
    ], [[0, { scale: 0.3, tiltY: -120, opacity: 0 }], [34, { scale: 1, tiltY: 12, opacity: 1 }], [100, { tiltY: -12 }, 'easeInOut'], [length - 1, { tiltY: 8 }, 'easeInOut']]),
    words('Headline', 60, 210, 960, 160, 'ONE NIGHT', { align: 'center', fontFamily: TALL, letterSpacing: 6, fill: '#ffffff', ...letters('stamp', 'word', 12, 6) }),
    words('Date', 60, 1520, 960, 90, 'SAT 14 AUGUST', { align: 'center', fontFamily: TALL, letterSpacing: 6, fill: '#ffd84d', animate: slide('y', 1520, 60, 40) }), words('Where', 60, 1640, 960, 44, 'Tickets at yourband.com', { align: 'center', fontFamily: CLEAN, fill: '#ffffff', animate: slide('y', 1640, 60, 46) }),
  ], REEL)
}

const comic = () => {
  const length = 180
  const pop = { ...NEUTRAL, contrast: 44, saturation: 60 }
  const panel = (frame: number, layers: Layer[]) => body(layers, [[frame, { scale: 0.4, opacity: 0, rotation: -6 }], [frame + 10, { scale: 1, opacity: 1, rotation: 0 }]])
  const burst = (x: number, y: number, size: number, fill: string) => times(8, (index) => rect('Burst', x - size / 2, y - size / 2, size, size, fill, { rotation: index * 11.25, strokeColor: '#101010', strokeWidth: 0 }))
  return assemble('Comic page', length, '#fffbe8', [
    material('paper', 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, brightness: 8 } }),
    ...panel(4, [slot('Panel 1', 50, 60, 980, 620, { adjust: pop, strokeColor: '#101010', strokeWidth: 12 }), rect('Narrator', 74, 84, 560, 96, '#ffe14a', { strokeColor: '#101010', strokeWidth: 6 }), words('Narrator', 96, 108, 540, 44, 'Meanwhile, downtown...', { fontFamily: 'Comic Sans MS, Chalkboard SE, Comic Neue, cursive', fontStyle: 'bold', fill: '#101010' })]),
    ...panel(28, [slot('Panel 2', 50, 716, 470, 600, { adjust: pop, strokeColor: '#101010', strokeWidth: 12 })]),
    ...panel(44, [rect('Panel 3', 560, 716, 470, 600, '#e4332b', { strokeColor: '#101010', strokeWidth: 12 }), ...times(9, (index) => circle('Dot', 620 + (index % 3) * 160, 790 + Math.floor(index / 3) * 190, 76, '#ff8a3c')), ...burst(795, 1016, 300, '#ffe14a'), words('Sound', 575, 936, 440, 150, 'BOOM!', { rotation: -10, align: 'center', fontFamily: TALL, letterSpacing: 4, fill: '#ffffff', strokeColor: '#101010', strokeWidth: 10 })]),
    ...panel(70, [slot('Panel 4', 50, 1352, 980, 510, { adjust: pop, strokeColor: '#101010', strokeWidth: 12 }), circle('Speech', 760, 1486, 460, '#ffffff', { height: 200, y: 1390, strokeColor: '#101010', strokeWidth: 7 }), words('Speech', 570, 1432, 380, 48, 'I knew you\nwould come!', { align: 'center', fontFamily: 'Comic Sans MS, Chalkboard SE, Comic Neue, cursive', fontStyle: 'bold', lineHeight: 1.1, fill: '#101010' })]),
  ], REEL)
}

const scrapbook = () => {
  const length = 210
  const tape = (x: number, y: number, turn: number, fill = '#f0d879') => rect('Tape', x, y, 190, 56, fill, { rotation: turn, opacity: 0.82 })
  const stick = (frame: number, layers: Layer[]) => body(layers, [[frame, { scale: 1.35, opacity: 0, rotation: 5 }], [frame + 14, { scale: 1, opacity: 1, rotation: 0 }]])
  return assemble('Scrapbook', length, '#c7a06d', [
    material('kraft', 0, 0, 1080, 1920),
    ...stick(6, card(70, 130, 640, 760, -5, { fill: '#fffdf6', ...lift(24, 12, '#4a3115') }, [slot('Photo 1', 96, 156, 588, 640)])), ...stick(14, [tape(290, 104, -8)]),
    prop('leaf', 780, 160, 230, { rotation: 28, ...lift(16, 8, '#4a3115'), animate: { scale: [[20, 0, GLIDE], [40, 1]] } }), prop('leaf', 850, 340, 150, { rotation: 64, ...lift(16, 8, '#4a3115'), animate: { scale: [[26, 0, GLIDE], [46, 1]] } }),
    ...stick(38, [material('torn', 0, 850, 1080, 160), rect('Torn paper', 0, 1000, 1080, 200, '#efe7d6'), words('Title', 60, 960, 960, 104, 'Little moments', { align: 'center', fontFamily: SCRIPTED, fontStyle: 'bold', fill: '#7a2f22' }), words('Date', 60, 1096, 960, 42, 'summer, wherever we were', { align: 'center', fontFamily: TYPED, fill: '#4d4034' })]),
    ...stick(64, card(90, 1260, 430, 500, 6, { fill: '#fffdf6', ...lift(24, 12, '#4a3115') }, [slot('Photo 2', 110, 1280, 390, 400)])), ...stick(72, [tape(220, 1236, 5, '#e79a8b')]),
    ...stick(82, card(560, 1230, 440, 540, -4, { fill: '#fffdf6', ...lift(24, 12, '#4a3115') }, [slot('Photo 3', 580, 1250, 400, 440)])), ...stick(90, [tape(700, 1204, -6, '#9fc7b2')]),
    prop('marigold', 420, 1600, 250, { ...lift(16, 8, '#4a3115'), animate: { scale: [[98, 0, GLIDE], [118, 1]], rotation: [[98, -120, GLIDE], [128, 0]] } }),
  ], REEL)
}

const postcard = () => {
  const length = 180
  const blue = '#23497a'
  return assemble('Postcard', length, '#e2b793', [
    material('marble', 0, 0, 1080, 1920), rect('Tint', 0, 0, 1080, 1920, '#d98f5c', { opacity: 0.34 }),
    ...body(card(70, 170, 940, 660, -4, { fill: '#ffffff', ...lift(50, 26, '#5b2e12') }, [slot('Photo', 96, 196, 888, 608), rect('Shade', 96, 196, 888, 260, '#000000', { gradient: { type: 'linear', angle: 90, color: '#000000', startOpacity: 0.5, endOpacity: 0 } }), words('Greeting', 130, 226, 820, 150, 'Hello!', { fontFamily: SCRIPTED, fontStyle: 'bold', fill: '#ffffff', ...lift(14, 6) })]), [[0, { x: -1200, rotation: -26 }], [30, { x: 0, rotation: 0 }]]),
    ...body(card(70, 960, 940, 660, 3, { fill: '#fbf5e6', ...lift(50, 26, '#5b2e12') }, [
      rect('Divider', 568, 1010, 3, 560, '#b9ac92'), words('Letter', 116, 1030, 420, 48, 'Wish you\nwere here.\nThe sea is\nwarm and so\nare we.', { fontFamily: SCRIPTED, fill: blue, lineHeight: 1.5 }), words('Signed', 116, 1476, 420, 60, 'Your Name', { fontFamily: SCRIPTED, fontStyle: 'bold', fill: blue }),
      rect('Stamp', 820, 1000, 146, 180, '#d8553b', { strokeColor: '#ffffff', strokeWidth: 8 }), slot('Stamp picture', 834, 1014, 118, 152), circle('Postmark', 780, 1110, 170, '#ffffff00', { strokeColor: '#3a3a44', strokeWidth: 5, opacity: 0.7 }), ...times(4, (index) => rect('Postmark', 640, 1070 + index * 24, 260, 4, '#3a3a44', { opacity: 0.6 })),
      ...times(4, (index) => line(610, 1310 + index * 74, 350, 3, '#8d8371')), words('To', 616, 1262, 340, 40, 'My best friend', { fontFamily: SCRIPTED, fill: blue }), words('Street', 616, 1336, 340, 40, 'Home', { fontFamily: SCRIPTED, fill: blue }),
    ]), [[34, { x: 1300, rotation: 24 }], [64, { x: 0, rotation: 0 }]]),
  ], REEL)
}

const receipt = () => {
  const length = 210
  const ink = '#24242a'
  const rows = [['1 x laughing till it hurt', '0.00'], ['3 x cups of coffee', '0.00'], ['2 x wrong turns', '0.00'], ['1 x perfect sunset', '0.00'], ['9 x good memories', 'FREE']]
  return assemble('Receipt', length, '#ef7b63', [
    rect('Backdrop', 0, 0, 1080, 1920, '#ee7a62', fade('#f28c6b', '#e4574f', 80)),
    ...body([
      rect('Paper', 190, 200, 700, 1500, '#fdfcf8', lift(60, 30, '#7a1f18')), ...times(18, (index) => rect('Zigzag', 194 + index * 39, 1686, 28, 28, '#fdfcf8', { rotation: 45 })),
      words('Shop', 230, 250, 620, 74, 'DAY WELL SPENT', { align: 'center', fontFamily: TALL, letterSpacing: 3, fill: ink }), words('Address', 230, 346, 620, 32, '14 August, 9 am to midnight', { align: 'center', fontFamily: TYPED, fill: ink }), ...dashed(240, 410, 30, 20, ink),
      slot('Photo', 240, 440, 600, 460, { adjust: { ...PRESS, warmth: 0 } }), ...dashed(240, 930, 30, 20, ink),
      ...rows.flatMap(([what, price], index) => [words('Item', 240, 966 + index * 62, 500, 32, what, { fontFamily: TYPED, fontStyle: 'bold', fill: ink, inFrame: 50 + index * 12, ...letters('fade', 'letter', 2, 1) }), words('Price', 680, 966 + index * 62, 160, 32, price, { align: 'right', fontFamily: TYPED, fontStyle: 'bold', fill: ink, inFrame: 60 + index * 12 })]),
      ...dashed(240, 1290, 30, 20, ink), words('Total', 240, 1318, 300, 64, 'TOTAL', { fontFamily: TALL, fill: ink, inFrame: 116 }), words('Amount', 480, 1318, 360, 64, 'PRICELESS', { align: 'right', fontFamily: TALL, fill: '#d23c34', inFrame: 122, ...letters('stamp', 'word', 10, 0) }),
      ...barcode(270, 1430, 560, 120, ink), words('Thanks', 230, 1580, 620, 34, 'Thank you, come again', { align: 'center', fontFamily: TYPED, fill: ink }),
    ], [[0, { y: -1640 }, 'linear'], [40, { y: 0 }, 'linear'], [length - 1, { rotation: 1.6 }, 'linear']], { x: 540, y: 200 }),
    rect('Printer', 130, 0, 820, 190, '#2b2530', { cornerRadius: 0, ...lift(30, 16, '#5a120e') }), rect('Slot', 170, 156, 740, 16, '#0f0c12', { cornerRadius: 8 }), circle('Light', 860, 84, 26, '#6ee27f'),
  ], REEL)
}

const storybook = () => {
  const length = 210
  return assemble('Storybook', length, '#1c2150', [
    rect('Night', 0, 0, 1920, 1080, '#1a1f52', fade('#0e1138', '#4a3f94', 90)),
    ...times(40, (index) => circle('Star', (index * 577) % 1920, (index * 263) % 1000, 4 + (index % 3) * 3, '#fff3c4', { animate: { opacity: [[0, 0.2, 'easeInOut'], [40 + (index % 9) * 8, 1, 'easeInOut'], [length - 1, 0.3]] } })),
    ...body([
      rect('Cover', 190, 130, 1540, 850, '#8a2f3a', { cornerRadius: 26, ...lift(70, 34) }), rect('Pages', 220, 150, 1480, 806, '#dccfae', { cornerRadius: 10 }), material('paper', 220, 144, 740, 800), material('paper', 960, 144, 740, 800),
      rect('Fold', 890, 144, 70, 800, '#6b5636', { gradient: { type: 'linear', angle: 0, color: '#6b5636', startOpacity: 0, endOpacity: 0.55 } }), rect('Fold', 960, 144, 70, 800, '#6b5636', { gradient: { type: 'linear', angle: 0, color: '#6b5636', startOpacity: 0.55, endOpacity: 0 } }),
      slot('Picture', 280, 214, 580, 660, { radius: 0.06, adjust: { ...NEUTRAL, warmth: 22, saturation: 16 } }), rect('Picture frame', 268, 202, 604, 684, '#ffffff00', { strokeColor: '#b98b3e', strokeWidth: 5, cornerRadius: 26 }),
      words('First letter', 1040, 216, 170, 190, 'O', { fontFamily: DIDONE, fontStyle: 'bold', fill: '#8a2f3a' }), words('Opening', 1196, 246, 440, 56, 'nce upon a time,', { fontFamily: DIDONE, fill: '#3a2c1c' }),
      words('Story', 1040, 420, 590, 48, 'there was a child who believed that every dream could come true.', { height: 300, fontFamily: DIDONE, fill: '#3a2c1c', lineHeight: 1.45, inFrame: 34, ...letters('fade', 'word', 10, 5) }),
      words('Chapter', 1040, 800, 590, 36, 'Chapter one', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', fill: '#8a2f3a' }),
    ], [[0, { scale: 0.6, opacity: 0, tiltX: -50 }], [36, { scale: 1, opacity: 1, tiltX: 0 }], [length - 1, { scale: 1.04 }, 'linear']]),
  ], { width: 1920, height: 1080 })
}

const blueprint = () => {
  const length = 210
  const chalk = '#e8f4ff'
  const drawn = (x: number, y: number, width: number, height: number, frame: number) => [rect('Wall', x, y, width, 6, chalk, { animate: grow('width', width, frame, 16) }), rect('Wall', x + width - 6, y, 6, height, chalk, { animate: grow('height', height, frame + 10, 16) }), rect('Wall', x, y + height - 6, width, 6, chalk, { animate: grow('width', width, frame + 18, 16) }), rect('Wall', x, y, 6, height, chalk, { animate: grow('height', height, frame + 4, 16) })]
  const label = (x: number, y: number, content: string, frame: number) => words('Room', x, y, 300, 34, content, { align: 'center', fontFamily: TYPED, fill: '#9fd0ff', animate: appear(frame) })
  return assemble('Blueprint', length, '#0f4c9a', [
    rect('Sheet', 0, 0, 1080, 1920, '#0f4c9a', fade('#1258ad', '#0a3a7c', 80)), ...times(28, (index) => rect('Grid', index * 40, 0, 2, 1920, '#5fa2e8', { opacity: index % 5 ? 0.16 : 0.36 })), ...times(49, (index) => rect('Grid', 0, index * 40, 1080, 2, '#5fa2e8', { opacity: index % 5 ? 0.16 : 0.36 })),
    words('Title', 80, 110, 920, 120, 'The plan', { fontFamily: TYPED, fontStyle: 'bold', letterSpacing: -4, fill: chalk, ...letters('fade', 'letter', 2, 3) }), words('Subtitle', 84, 258, 900, 40, 'Our new home, step by step', { fontFamily: TYPED, fill: '#9fd0ff', animate: appear(24) }),
    ...drawn(120, 400, 840, 620, 10), ...drawn(120, 400, 460, 340, 26), ...drawn(580, 400, 380, 340, 36), ...drawn(120, 740, 300, 280, 46), label(200, 540, 'Living room', 48), label(620, 540, 'Kitchen', 56), label(120, 860, 'Bath', 64), label(540, 860, 'Bedroom', 70),
    rect('Measure', 120, 1070, 840, 3, '#9fd0ff', { animate: grow('width', 840, 66) }), words('Measure', 390, 1086, 300, 34, '12.4 m', { align: 'center', fontFamily: TYPED, fill: '#9fd0ff', animate: appear(76) }),
    ...body([rect('Photo frame', 120, 1190, 840, 560, chalk, lift(40, 20, '#062352')), slot('The real thing', 134, 1204, 812, 532)], [[84, { y: 160, opacity: 0, scale: 0.92 }], [110, { y: 0, opacity: 1, scale: 1 }]]), words('Note', 120, 1786, 840, 36, 'Finished on schedule', { align: 'center', fontFamily: TYPED, fill: chalk, animate: appear(116) }),
  ], REEL)
}

const pinboard = () => {
  const length = 210
  const pin = (x: number, y: number, fill: string) => [circle('Pin shadow', x + 8, y + 10, 40, '#000000', { opacity: 0.35 }), circle('Pin', x, y, 40, fill, fade('#ffffff', fill, 55))]
  const put = (frame: number, layers: Layer[]) => body(layers, [[frame, { scale: 1.3, opacity: 0 }], [frame + 12, { scale: 1, opacity: 1 }]])
  const string = (x: number, y: number, to: [number, number], frame: number) => { const size = Math.hypot(to[0] - x, to[1] - y); return rect('String', x, y - 3, size, 6, '#c9282d', { pivot: 'topLeft', rotation: (Math.atan2(to[1] - y, to[0] - x) * 180) / Math.PI, ...lift(6, 6), animate: grow('width', size, frame, 14) }) }
  return assemble('Detective board', length, '#a6743f', [
    material('cork', 0, 0, 1080, 1920), rect('Frame', 0, 0, 1080, 1920, '#ffffff00', { strokeColor: '#4a2b14', strokeWidth: 60 }),
    ...put(4, card(90, 160, 420, 470, -6, { fill: '#fdfbf4', ...lift(20, 10) }, [slot('Clue 1', 110, 180, 380, 360, { adjust: PRESS }), words('Clue', 110, 560, 380, 40, 'Who was here?', { align: 'center', fontFamily: SCRIPTED, fill: INK })])),
    ...put(24, card(570, 420, 420, 470, 5, { fill: '#fdfbf4', ...lift(20, 10) }, [slot('Clue 2', 590, 440, 380, 360, { adjust: PRESS }), words('Clue', 590, 820, 380, 40, 'Seen at 9 pm', { align: 'center', fontFamily: SCRIPTED, fill: INK })])),
    ...put(44, card(110, 820, 380, 330, 4, { fill: '#f7e07a', ...lift(20, 10) }, [words('Note', 140, 870, 320, 60, 'Follow the\nmusic...', { fontFamily: SCRIPTED, fontStyle: 'bold', fill: INK, lineHeight: 1.3 })])),
    ...put(70, card(250, 1240, 600, 500, -3, { fill: '#fdfbf4', ...lift(24, 12) }, [slot('The answer', 274, 1264, 552, 340), words('Answer', 274, 1624, 552, 64, 'Party at mine!', { align: 'center', fontFamily: SCRIPTED, fontStyle: 'bold', fill: '#b3242b' })])),
    string(300, 176, [780, 436], 36), string(780, 436, [300, 840], 56), string(300, 840, [550, 1256], 84),
    ...during(8, null, pin(300, 176, '#d8282d')), ...during(28, null, pin(780, 436, '#2467c9')), ...during(48, null, pin(300, 840, '#1f8f5f')), ...during(74, null, pin(550, 1256, '#d8282d')),
  ], REEL)
}

const template = (id: string, name: string, description: string, posterFrame: number, create: ProTemplate['create'], samples?: ProTemplate['samples']): ProTemplate => ({ id, name, description, category: 'print', posterFrame, photos: true, samples, create })

export const PRINT: ProTemplate[] = [
  template('newspaper', 'Newspaper', 'A front page that spins in', 90, newspaper, ['city']),
  template('magazine-cover', 'Magazine cover', 'You on the cover', 110, magazine, ['hair']),
  { ...template('boarding-pass', 'Boarding pass', 'Announce a trip', 140, boarding), photos: undefined },
  template('concert-ticket', 'Concert ticket', 'A gig, a party or a show', 70, concert, ['concert']),
  template('comic-page', 'Comic page', 'Panels, dots and a big boom', 130, comic, ['city', 'lake', 'desert']),
  template('scrapbook', 'Scrapbook', 'Tape, leaves and torn paper', 150, scrapbook, ['wedding', 'lake', 'villa']),
  template('passport', 'Passport stamps', 'Stamps for every stop', 140, passport, ['hair']),
  template('postcard', 'Postcard', 'Greetings from anywhere', 100, postcard, ['ocean', 'desert']),
  template('wanted', 'Wanted poster', 'A joke for a good friend', 90, wanted, ['boxer']),
  template('receipt', 'Receipt', 'A day, itemised', 160, receipt, ['ocean']),
  template('storybook', 'Storybook', 'Once upon a time', 130, storybook, ['desert']),
  template('blueprint', 'Blueprint', 'From drawing to finished', 140, blueprint, ['villa']),
  template('detective-board', 'Detective board', 'Clues tied with red string', 140, pinboard, ['city', 'villa', 'ocean']),
]
