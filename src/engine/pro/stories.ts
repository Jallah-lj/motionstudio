import { GLIDE, WHIP } from '../edit-parts'
import { REEL } from '../event-templates'
import { assemble } from '../template-parts'
import type { Layer } from '../types'
import type { ProTemplate } from './types'
import { appear, body, circle, CLEAN, CODE, DIDONE, during, fade, glow, grow, HEAVY, letters, lift, NEUTRAL, rect, SCRIPTED, shade, slide, slot, SQUARE, times, WIDE, words } from './parts'

/** For channels, companies, teachers and apps: posts, figures, lessons and interfaces. */

const TALL_POST = { width: 1080, height: 1350 }

const slats = () => {
  const length = 150
  const count = 8
  const wide = 1920 / count
  return assemble('Slat intro', length, '#0e1a2b', [
    slot('Scene', 0, 0, 1920, 1080, { adjust: { ...NEUTRAL, contrast: 12, vignette: 30 }, animate: { scale: [[0, 1.22, GLIDE], [70, 1.04, 'linear'], [length - 1, 1.1]] } }), shade(0, 0, 1250, 1080, 180, 0.8, '#0e1a2b'),
    ...times(count, (index) => rect('Slat', index * wide, 0, wide + 1, 1080, index % 2 ? '#f3b61f' : '#f7c64b', { animate: { y: [[index * 3, 0, WHIP], [26 + index * 3, index % 2 ? 1090 : -1090]] } })),
    ...during(30, null, [words('Channel', 130, 390, 1300, 210, 'Out\nthere', { fontFamily: HEAVY, letterSpacing: -9, lineHeight: 0.96, fill: '#ffffff', ...letters('rise', 'letter', 16, 2) })]),
    rect('Rule', 138, 836, 1, 8, '#f3b61f', { inFrame: 60, animate: { width: [[60, 1, GLIDE], [84, 260]] } }), words('Line', 134, 880, 1100, 52, 'Slow travel, one valley at a time', { fontFamily: CLEAN, fill: '#e8eef7', animate: slide('y', 880, 40, 70) }),
  ], WIDE)
}

const credits = () => {
  const length = 270
  const roles = [['Directed by', 'Your Name'], ['Camera', 'First Last'], ['Edit', 'First Last'], ['Music', 'Song, by artist'], ['Thanks to', 'Everyone who came']]
  return assemble('End credits', length, '#0a0a0a', [
    rect('Black', 0, 0, 1920, 1080, '#0a0a0a'),
    ...roles.flatMap(([role, name], index) => { const y = 1140 + index * 250; const up: Layer[] = [words('Role', 1060, y, 700, 34, role, { fontFamily: CLEAN, letterSpacing: 1, fill: '#9b958a' }), words('Name', 1056, y + 52, 760, 84, name, { fontFamily: DIDONE, fill: '#f6f1e6' })]; return body(up, [[30, { y: 0 }, 'linear'], [length - 1, { y: -1900 }]]) }),
    shade(1000, 0, 920, 200, 270, 1, '#0a0a0a'), shade(1000, 880, 920, 200, 90, 1, '#0a0a0a'),
    slot('Last scene', 120, 140, 700, 800, { animate: { scale: [[0, 2.8, WHIP], [34, 1]], x: [[0, 610, WHIP], [34, 120]] } }),
    rect('Fade out', 0, 0, 1920, 1080, '#0a0a0a', { animate: { opacity: [[length - 24, 0, 'linear'], [length - 2, 1]] } }),
  ], WIDE)
}

const poll = () => {
  const length = 180
  const answer = (y: number, label: string, share: number, color: string, at: number) => [
    rect('Answer', 170, y, 740, 130, '#eef0f6', { cornerRadius: 34 }), rect('Votes', 170, y, 740, 130, color, { cornerRadius: 34, animate: { width: [[at, 70, GLIDE], [at + 44, 7.4 * share]] } }),
    words('Label', 214, y + 38, 460, 46, label, { fontFamily: CLEAN, fontStyle: 'bold', fill: '#15171f' }),
    ...times(5, (step) => words('Share', 690, y + 38, 180, 46, `${Math.round((share * (step + 1)) / 5)}%`, { align: 'right', fontFamily: CLEAN, fontStyle: 'bold', fill: '#15171f', inFrame: at + step * 6, outFrame: step === 4 ? null : at + (step + 1) * 6 })),
  ]
  return assemble('Story poll', length, '#20242f', [
    slot('Your photo', 0, 0, 1080, 1920, { animate: { scale: [[0, 1.02, 'linear'], [length - 1, 1.12]] } }), shade(0, 960, 1080, 960, 90, 0.7), shade(0, 0, 1080, 420, 270, 0.5),
    ...body([rect('Card', 110, 1080, 860, 580, '#ffffff', { cornerRadius: 60, ...lift(60, 30) }), words('Question', 170, 1136, 740, 74, 'Sea or city?', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -3, fill: '#15171f' }), ...answer(1286, 'Take me to sea', 68, '#8fd3ff', 48), ...answer(1446, 'City lights', 32, '#ffc9a3', 56)], [[8, { y: 900, rotation: 5 }], [36, { y: 0, rotation: -2 }], [length - 1, { rotation: 1 }, 'easeInOut']]),
    words('Hint', 60, 190, 960, 84, 'Settle this for us', { align: 'center', fontFamily: SCRIPTED, fontStyle: 'bold', fontSize: 100, fill: '#ffffff', ...lift(16, 4), animate: slide('y', 190, -60, 20) }),
  ], REEL)
}

const profile = () => {
  const length = 180
  const count = (x: number, steps: string[], label: string) => [...steps.map((value, step) => words('Number', x, 1160, 260, 76, value, { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -3, fill: '#191320', inFrame: 40 + step * 6, outFrame: step === steps.length - 1 ? null : 46 + step * 6 })), words('What', x, 1252, 260, 36, label, { align: 'center', fontFamily: CLEAN, fill: '#7b7088', animate: appear(40) })]
  return assemble('Profile card', length, '#ffd9c7', [
    rect('Backdrop', 0, 0, 1080, 1920, '#ffd0ba', fade('#ffe6d8', '#ffa98a', 80)), circle('Shape', 980, 260, 760, '#ff7f5c', { opacity: 0.5, animate: { scale: [[0, 0.6, 'easeOut'], [60, 1]] } }), circle('Shape', 60, 1760, 620, '#ffffff', { opacity: 0.4 }),
    ...body([rect('Card', 120, 440, 840, 1090, '#ffffff', { cornerRadius: 64, ...lift(80, 40, '#a04a2c') }), slot('Cover', 120, 440, 840, 330, { radius: 0.19 }), circle('Ring', 540, 790, 300, '#ffffff'), slot('Your photo', 406, 656, 268, 268, { radius: 1 }), words('Name', 160, 966, 760, 80, 'Your Name', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -3, fill: '#191320' }), words('About', 160, 1064, 760, 40, 'Photos from the road', { align: 'center', fontFamily: CLEAN, fill: '#7b7088' }), ...count(160, ['12', '96', '180', '214'], 'posts'), ...count(410, ['2k', '9k', '14k', '18k'], 'followers'), ...count(660, ['40', '120', '260', '312'], 'following'), rect('Button', 200, 1350, 680, 116, '#ff5c35', { cornerRadius: 58, animate: { fill: [[104, '#ff5c35', 'hold'], [106, '#191320']] } }), words('Follow', 200, 1381, 680, 48, 'Follow', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', outFrame: 106 }), words('Following', 200, 1381, 680, 48, 'Following ✓', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', inFrame: 106 })], [[0, { y: 1500, tiltX: 40 }], [38, { y: 0, tiltX: 0 }], [98, { scale: 1 }, 'easeIn'], [104, { scale: 0.97 }, 'easeOut'], [116, { scale: 1 }]]),
    circle('Tap', 640, 1410, 150, '#ffffff', { opacity: 0.7, inFrame: 90, outFrame: 124, animate: { scale: [[90, 1.8, 'easeIn'], [104, 0.8, 'easeOut'], [123, 2.2]], opacity: [[90, 0], [100, 0.75], [108, 0.6], [123, 0]] } }),
    words('Hello', 60, 220, 960, 130, 'Come along', { align: 'center', fontFamily: SCRIPTED, fontStyle: 'bold', fontSize: 170, fill: '#7a2410', animate: slide('y', 200, -60, 14) }),
  ], REEL)
}

const photoDump = () => {
  const length = 180
  const box = (index: number, x: number, y: number, width: number, height: number) => slot(`Photo ${index + 1}`, x, y, width, height, { radius: 0.06, animate: { scale: [[index * 6, 0.7, GLIDE], [index * 6 + 26, 1]], opacity: [[index * 6, 0], [index * 6 + 10, 1]] } })
  return assemble('Photo grid', length, '#f4efe6', [
    rect('Paper', 0, 0, 1080, 1350, '#f4efe6'),
    ...body([box(0, 40, 40, 620, 800), box(1, 690, 40, 620, 480), box(2, 690, 550, 620, 800), box(3, 40, 870, 620, 480), box(4, 1340, 40, 620, 800), box(5, 1340, 870, 620, 480)], [[40, { x: 0 }, 'easeInOut'], [110, { x: -520 }, 'easeInOut'], [length - 1, { x: -920 }]]),
    ...during(118, null, [rect('Label', 40, 1080, 660, 230, '#17140f', { cornerRadius: 28, animate: slide('y', 1080, 200, 118) }), words('Title', 84, 1118, 580, 90, 'June, briefly', { fontFamily: DIDONE, fontStyle: 'italic', fill: '#f4efe6', animate: slide('y', 1118, 200, 122) }), words('Line', 88, 1232, 580, 38, 'swipe for the rest', { fontFamily: CLEAN, fill: '#b9b0a0', animate: slide('y', 1232, 200, 126) })]),
  ], TALL_POST)
}

const results = () => {
  const length = 180
  const bars = [38, 46, 44, 61, 78, 100]
  const base = 880
  return assemble('Quarter results', length, '#f5f7fa', [
    rect('Paper', 0, 0, 1920, 1080, '#f5f7fa'), rect('Side', 0, 0, 660, 1080, '#0c2d48', { animate: { x: [[0, -660, GLIDE], [28, 0]] } }),
    words('Quarter', 90, 120, 500, 40, 'Results, third quarter', { fontFamily: CLEAN, fill: '#9cc3dd', animate: appear(20) }), ...['+8%', '+19%', '+31%', '+42%'].map((value, step, all) => words('Growth', 80, 360, 560, 220, value, { fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -7, fill: '#ffffff', inFrame: 30 + step * 9, outFrame: step === all.length - 1 ? null : 39 + step * 9 })), words('What', 90, 620, 500, 50, 'more orders than\na year ago', { fontFamily: CLEAN, lineHeight: 1.35, fill: '#cfe3f0', animate: appear(62) }), words('Company', 90, 940, 500, 38, 'Your Company', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', animate: appear(70) }),
    ...times(5, (index) => rect('Grid line', 780, base - index * 170, 1040, 2, '#d5dde6', { animate: grow('width', 1040, 14 + index * 2) })),
    ...bars.flatMap((value, index) => { const height = value * 6.4; const x = 800 + index * 172; const at = 26 + index * 6; return [rect('Bar', x, base - height, 124, height, index === 5 ? '#ff7a45' : '#4d8fb8', { cornerRadius: 12, animate: { height: [[at, 1, GLIDE], [at + 34, height]], y: [[at, base, GLIDE], [at + 34, base - height]] } }), words('Month', x - 20, base + 24, 164, 36, ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep'][index], { align: 'center', fontFamily: CLEAN, fill: '#57697a', animate: appear(at) }), words('Value', x - 20, base - height - 58, 164, 38, `${value * 12}`, { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: index === 5 ? '#d9531e' : '#24445c', animate: appear(at + 26) })] }),
  ], WIDE)
}

const conference = () => {
  const length = 210
  const talks = [['09:30', 'Doors and coffee'], ['10:00', 'Building for slow networks'], ['11:15', 'Money that moves'], ['14:00', 'Workshops, all rooms']]
  return assemble('Conference', length, '#0f3d2e', [
    rect('Backdrop', 0, 0, 1080, 1920, '#0f3d2e'), ...times(7, (index) => circle('Rings', 900, 330, 260 + index * 190, '#ffffff00', { strokeColor: '#d7ff5f', strokeWidth: 3, opacity: 0.55 - index * 0.07, animate: { scale: [[index * 3, 0.3, GLIDE], [40 + index * 3, 1, 'easeInOut'], [length - 1, 1.08]] } })),
    words('Day', 64, 130, 700, 420, '17', { fontFamily: HEAVY, letterSpacing: -20, fill: '#d7ff5f', ...letters('rise', 'letter', 20, 5) }), words('Month', 84, 600, 800, 64, 'October, City Hall', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', animate: slide('y', 600, 40, 16) }),
    words('Name', 80, 720, 940, 124, 'Build Here Conference', { fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -6, lineHeight: 1.02, height: 256, fill: '#ffffff', ...letters('rise', 'word', 16, 5), inFrame: 24 }),
    ...talks.flatMap(([time, talk], index) => { const y = 1060 + index * 124; const at = 52 + index * 8; return [rect('Line', 84, y - 26, 912, 2, '#3f7a63', { animate: grow('width', 912, at) }), words('Time', 84, y, 200, 48, time, { fontFamily: CODE, fill: '#d7ff5f', animate: appear(at + 6) }), words('Talk', 300, y, 700, 48, talk, { fontFamily: CLEAN, fill: '#ffffff', animate: slide('x', 300, 60, at + 6) })] }),
    ...times(3, (index) => slot(`Speaker ${index + 1}`, 84 + index * 124, 1640, 160, 160, { radius: 1, strokeColor: '#0f3d2e', strokeWidth: 10, animate: { scale: [[96 + index * 6, 0, GLIDE], [114 + index * 6, 1]] } })), words('Tickets', 530, 1668, 480, 48, 'Twelve speakers.\nTickets are free.', { fontFamily: CLEAN, lineHeight: 1.35, fill: '#cfe5db', animate: appear(118) }),
  ], REEL)
}

const colourDrop = () => {
  const length = 180
  const looks = [['Clay', '#c9653f', '#fff0e6'], ['Moss', '#5d6b3a', '#f3f6e4'], ['Night', '#1f2a4a', '#e7ecff']]
  return assemble('Colour drop', length, looks[0][1], [
    ...looks.flatMap(([name, back, ink], index) => { const at = index * 60; return during(at, index === 2 ? null : at + 64, [
      circle('Backdrop', 540, 540, 1600, back, { animate: { scale: [[at, index ? 0 : 1, GLIDE], [at + 26, 1]] } }), words('Colour', -200, 330, 1480, 400, name, { align: 'center', fontFamily: HEAVY, letterSpacing: -16, fill: ink, opacity: 0.2, animate: { x: [[at, 100, GLIDE], [at + 40, -200, 'linear'], [Math.min(length - 1, at + 63), -230]] } }),
      slot(`Product, ${name}`, 300, 190, 480, 640, { radius: 0.5, ...lift(60, 40), animate: { y: [[at, index % 2 ? -900 : 1200, GLIDE], [at + 28, 190]], rotation: [[at, index % 2 ? 24 : -24, GLIDE], [at + 34, 0]] } }),
      words('Name', 70, 900, 700, 80, name, { fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -3, fill: ink, animate: slide('y', 900, 50, at + 12) }),
    ]) }),
    ...looks.map(([, color], index) => circle('Swatch', 860 + index * 66, 948, 48, color, { strokeColor: '#ffffff', strokeWidth: 5, animate: { scale: [[index * 60, 1, GLIDE], [index * 60 + 14, 1.35, GLIDE], [Math.min(length - 1, index * 60 + 66), 1]] } })), words('Drop', 70, 70, 700, 46, 'The new three', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', animate: appear(6) }), words('Price', 710, 70, 300, 46, '$24 each', { align: 'right', fontFamily: CLEAN, fill: '#ffffff', animate: appear(6) }),
  ], SQUARE)
}

const rollingWords = () => {
  const length = 180
  const roll = ['brands', 'films', 'games', 'ideas']
  return assemble('Rolling words', length, '#f2efe9', [
    rect('Paper', 0, 0, 1920, 1080, '#f2efe9'), words('We make', 150, 250, 1200, 210, 'We make', { fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -6, fill: '#16130e', ...letters('rise', 'word', 16, 5) }),
    ...roll.map((word, index) => { const at = 18 + index * 34; const last = index === roll.length - 1; return words(word, 146, 440, 1500, 250, word, { fontFamily: DIDONE, fontStyle: 'italic', letterSpacing: -6, fill: ['#e23d28', '#2456d6', '#0d8a5f', '#c2701b'][index], inFrame: at, outFrame: last ? null : at + 40, animate: { y: [[at, 530, GLIDE], [at + 18, 440, 'easeIn'], ...(last ? [] : [[at + 30, 440, 'easeIn'], [at + 39, 300]] as [number, number, 'easeIn'][])], opacity: [[at, 0], [at + 8, 1], ...(last ? [] : [[at + 31, 1], [at + 38, 0]] as [number, number][])] } }) }),
    words('Move', 150, 700, 1200, 210, 'move.', { fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -6, fill: '#16130e', ...letters('rise', 'word', 16, 5), inFrame: 10 }), circle('Dot', 1560, 540, 420, '#e23d28', { animate: { fill: [[18, '#e23d28', 'hold'], [52, '#2456d6', 'hold'], [86, '#0d8a5f', 'hold'], [120, '#c2701b']], scale: roll.flatMap((_, index): [number, number, typeof GLIDE][] => [[18 + index * 34, 0.72, GLIDE], [40 + index * 34, 1, GLIDE]]) } }),
  ], WIDE)
}

const markerQuote = () => {
  const length = 180
  const lines = ['Nobody is born', 'good at this.', 'You get good', 'by staying.']
  return assemble('Marker quote', length, '#fbf8f1', [
    rect('Paper', 0, 0, 1080, 1350, '#fbf8f1'), rect('Margin', 150, 0, 3, 1350, '#f0a9a0'), ...times(13, (index) => rect('Ruled line', 0, 150 + index * 96, 1080, 2, '#cfdcea')),
    rect('Marker', 190, 684, 712, 112, '#fff07a', { rotation: -0.8, inFrame: 70, animate: { width: [[70, 1, 'easeInOut'], [92, 712]] } }), rect('Marker', 190, 846, 610, 112, '#fff07a', { rotation: 0.6, inFrame: 92, animate: { width: [[92, 1, 'easeInOut'], [112, 610]] } }),
    ...lines.map((line, index) => words('Line', 206, 350 + index * 162, 840, 116, line, { fontFamily: DIDONE, fontStyle: 'bold', letterSpacing: -4, fill: '#1c2430', animate: slide('y', 350 + index * 162, 50, 6 + index * 10) })),
    words('Who', 210, 1090, 760, 64, 'a note to myself', { fontFamily: SCRIPTED, fontStyle: 'bold', fontSize: 76, rotation: -2, fill: '#2456a6', ...letters('fade', 'letter', 4, 2), inFrame: 116 }),
  ], TALL_POST)
}

const colourFlow = () => {
  const length = 240
  const cloud = (name: string, color: string, size: number, path: [number, number][]) => circle(name, 0, 0, size, color, { mask: { shape: 'ellipse', x: 0.5, y: 0.5, width: 0.4, height: 0.4, rotation: 0, feather: 100, round: 0, invert: false }, animate: { x: path.map(([x], index): [number, number, 'easeInOut'] => [index * 80 - (index === 3 ? 1 : 0), x - size / 2, 'easeInOut']), y: path.map(([, y], index): [number, number, 'easeInOut'] => [index * 80 - (index === 3 ? 1 : 0), y - size / 2, 'easeInOut']) } })
  return assemble('Colour flow', length, '#1b0b3a', [
    rect('Night', 0, 0, 1080, 1920, '#1b0b3a', fade('#2a0f52', '#0b0a2a', 90)),
    cloud('Coral', '#ff5d5d', 2600, [[180, 420], [760, 700], [300, 1100], [180, 420]]), cloud('Violet', '#7a3cff', 2700, [[900, 1500], [300, 1300], [860, 900], [900, 1500]]), cloud('Amber', '#ffb13d', 2000, [[860, 300], [380, 260], [760, 620], [860, 300]]), cloud('Sea', '#16c7c0', 2200, [[160, 1650], [640, 1750], [200, 1300], [160, 1650]]),
    words('Title', 80, 780, 920, 200, 'Breathe\nin', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', letterSpacing: -4, lineHeight: 1, fill: '#ffffff', animate: { opacity: [[10, 0, 'easeInOut'], [50, 1, 'easeInOut'], [100, 1, 'easeInOut'], [122, 0]] }, outFrame: 124 }), words('Title 2', 80, 780, 920, 200, 'and let\ngo', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', letterSpacing: -4, lineHeight: 1, fill: '#ffffff', inFrame: 124, animate: { opacity: [[124, 0, 'easeInOut'], [160, 1, 'easeInOut'], [212, 1, 'easeInOut'], [length - 1, 0]] } }),
    circle('Breath', 540, 980, 900, '#ffffff00', { strokeColor: '#ffffff', strokeWidth: 3, opacity: 0.6, animate: { scale: [[0, 0.72, 'easeInOut'], [110, 1.06, 'easeInOut'], [length - 1, 0.72]] } }),
  ], REEL)
}

const howItWorks = () => {
  const length = 210
  const steps = [['Order', 'Pick a time in the app', '#ff8a5b'], ['Collect', 'We come to your door', '#5b8cff'], ['Deliver', 'Back in one day, folded', '#2fb67c']]
  return assemble('How it works', length, '#fffaf2', [
    rect('Paper', 0, 0, 1920, 1080, '#fffaf2'), words('Title', 0, 120, 1920, 110, 'Clean clothes in three steps', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -5, fill: '#1e2333', ...letters('rise', 'word', 14, 4) }),
    rect('Path', 390, 526, 1140, 8, '#d9dbe6', { cornerRadius: 4, animate: grow('width', 1140, 20, 30) }), rect('Progress', 390, 526, 1140, 8, '#1e2333', { cornerRadius: 4, animate: { width: [[50, 1, 'easeInOut'], [84, 570, 'easeInOut'], [104, 570, 'easeInOut'], [138, 1140]] } }),
    ...steps.flatMap(([name, what, color], index) => { const x = 390 + index * 570; const at = 30 + index * 54; return [
      ...body([circle('Step', x, 530, 250, color, lift(40, 20, '#c9bda6')), words('Number', x - 125, 456, 250, 120, `${index + 1}`, { align: 'center', fontFamily: HEAVY, fill: '#ffffff' })], [[at, { scale: 0, rotation: -40 }], [at + 22, { scale: 1, rotation: 0 }]]),
      words(name, x - 260, 710, 520, 72, name, { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -2, fill: '#1e2333', animate: slide('y', 710, 40, at + 10) }), words('What', x - 260, 806, 520, 42, what, { align: 'center', fontFamily: CLEAN, fill: '#666d82', animate: slide('y', 806, 40, at + 16) }),
    ] }),
  ], WIDE)
}

const wordOfTheDay = () => {
  const length = 180
  return assemble('Word of the day', length, '#efe9dc', [
    rect('Page', 0, 0, 1080, 1350, '#f3eee2'), rect('Edge', 0, 0, 1080, 26, '#b23a2e'),
    words('Heading', 80, 110, 900, 40, 'Word of the day', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#b23a2e', animate: appear(4) }), words('Word', 70, 250, 960, 190, 'saudade', { fontFamily: DIDONE, fontStyle: 'bold', letterSpacing: -8, fill: '#201a12', ...letters('rise', 'letter', 18, 3), inFrame: 8 }),
    words('Sound', 82, 500, 900, 50, '/ sow-DAH-djee /   noun, Portuguese', { fontFamily: CODE, fontSize: 38, fill: '#7d7261', animate: appear(34) }), rect('Rule', 82, 590, 916, 3, '#201a12', { animate: grow('width', 916, 40) }),
    words('Number', 82, 646, 60, 54, '1', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#b23a2e', animate: appear(52) }), words('Meaning', 150, 640, 850, 62, 'a deep longing for something loved that is far away, or gone', { fontFamily: DIDONE, lineHeight: 1.3, height: 246, fill: '#201a12', ...letters('fade', 'word', 8, 3), inFrame: 54 }),
    rect('Bar', 82, 990, 6, 210, '#b23a2e', { animate: grow('height', 210, 100) }), words('Example', 120, 994, 860, 66, 'She kept his letters in a tin, and opened it when the saudade came.', { fontFamily: SCRIPTED, fontSize: 70, lineHeight: 1.05, height: 230, fill: '#4b4233', animate: { opacity: [[104, 0], [124, 1]] } }),
  ], TALL_POST)
}

const solarSystem = () => {
  const length = 300
  const planets: [string, number, number, string, string, number][] = [['Mercury', 180, 26, '#d8c3a5', '#7d6a50', 4], ['Venus', 260, 40, '#ffe0a3', '#b9772e', 2.6], ['Earth', 350, 44, '#8fd0ff', '#1c5fa8', 2], ['Mars', 440, 34, '#ff9f73', '#9c3a1b', 1.4], ['Jupiter', 580, 92, '#f3d3ab', '#a06a3f', 0.8]]
  return assemble('Solar system', length, '#05070f', [
    rect('Space', 0, 0, 1920, 1080, '#05070f', fade('#0d1530', '#04050b', 60)), ...times(70, (index) => circle('Star', (index * 577) % 1920, (index * 331) % 1080, 2 + (index % 3) * 1.6, '#ffffff', { opacity: 0.25 + (index % 4) * 0.17 })),
    circle('Glow', 1240, 540, 700, '#ffb347', { gradient: { type: 'radial', angle: 0, color: '#ff8a1f', startOpacity: 0.55, endOpacity: 0 } }), circle('Sun', 1240, 540, 190, '#fff2c2', { gradient: { type: 'radial', angle: 0, color: '#ff9d1e', startOpacity: 1, endOpacity: 1 }, ...glow('#ffab3d', 80) }),
    ...planets.flatMap(([name, orbit, size, light, dark, turns], index) => {
      const at = (frame: number) => (index * 71 * Math.PI) / 180 + (frame / (length - 1)) * turns * Math.PI
      const frames = times(Math.round(turns * 9) + 2, (step) => Math.round((step * (length - 1)) / (Math.round(turns * 9) + 1)))
      const around = (radius: number, value: (angle: number) => number, off: number): [number, number, 'linear'][] => frames.map((frame) => [frame, value(at(frame)) * radius - off, 'linear'])
      return [
        circle('Orbit', 1240, 540, orbit * 2, '#ffffff00', { strokeColor: '#8fa4d6', strokeWidth: 2, opacity: 0.35, animate: { scale: [[index * 5, 0, GLIDE], [34 + index * 5, 1]] } }),
        circle(name, 1240, 540, size, light, { gradient: { type: 'linear', angle: 35, color: dark, startOpacity: 1, endOpacity: 1 }, animate: { x: around(orbit, Math.cos, size / 2 - 1240), y: around(orbit, Math.sin, size / 2 - 540), opacity: [[20 + index * 5, 0], [34 + index * 5, 1]] } }),
      ]
    }),
    shade(0, 0, 900, 1080, 180, 0.9, '#05070f'), words('Title', 100, 250, 620, 120, 'Closer in, faster round', { fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -5, lineHeight: 1.04, height: 375, fill: '#ffffff', ...letters('rise', 'word', 16, 5) }),
    words('Fact', 104, 690, 520, 46, 'Mercury needs 88 days to circle the Sun. Jupiter needs almost 12 years.', { fontFamily: CLEAN, lineHeight: 1.45, height: 270, fill: '#b9c6e8', animate: appear(50, 20) }),
  ], WIDE)
}

const quiz = () => {
  const length = 210
  const right = 1
  return assemble('Quiz question', length, '#4527c9', [
    rect('Backdrop', 0, 0, 1080, 1920, '#4a2bd1', fade('#5f3df0', '#2c1690', 90)), ...times(6, (index) => words('Mark', [-40, 780, 120, 860, 380, 640][index], [140, 60, 1500, 1360, 1720, 700][index], 300, 260, '?', { fontFamily: HEAVY, fill: '#ffffff', opacity: 0.06, rotation: index * 17 - 40 })),
    words('Round', 90, 170, 900, 44, 'Question 3 of 5', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#c9bcff', animate: appear(2) }), rect('Time', 90, 250, 900, 18, '#2a1680', { cornerRadius: 9 }), rect('Time left', 90, 250, 900, 18, '#ffd447', { cornerRadius: 9, animate: { width: [[30, 900, 'linear'], [130, 18]], fill: [[90, '#ffd447'], [126, '#ff5c5c']] } }),
    words('Question', 86, 350, 920, 108, 'Which country has the most pyramids?', { fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -5, lineHeight: 1.06, height: 344, fill: '#ffffff', ...letters('rise', 'word', 14, 4) }),
    ...['Egypt', 'Sudan', 'Mexico', 'Peru'].flatMap((name, index) => { const y = 860 + index * 200; const at = 22 + index * 6; const wins = index === right; return body([rect('Answer', 90, y, 900, 164, '#ffffff', { cornerRadius: 44, ...lift(24, 12, '#1c0c6b'), animate: { fill: [[136, '#ffffff'], [144, wins ? '#37d67a' : '#8672e6']] } }), circle('Letter', 178, y + 82, 92, '#4527c9'), words('Letter', 132, y + 56, 92, 46, 'ABCD'[index], { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff' }), words(name, 268, y + 50, 640, 58, name, { fontFamily: CLEAN, fontStyle: 'bold', fill: '#1f1250' })], wins ? [[at, { x: 1100 }], [at + 24, { x: 0 }], [140, { scale: 1 }], [154, { scale: 1.06 }]] : [[at, { x: 1100 }], [at + 24, { x: 0 }]]) }),
    words('Because', 90, 1710, 900, 46, 'Sudan has over 200, twice as many as Egypt', { align: 'center', fontFamily: CLEAN, fill: '#ffffff', animate: slide('y', 1710, 40, 152) }),
  ], REEL)
}

const dashboard = () => {
  const length = 180
  const float = (layers: Layer[], at: number, x: number, y: number) => body(layers, [[at, { x: x + 300, y: y + 500, opacity: 0, tiltX: 34, tiltY: -46 }], [at + 40, { x, y, opacity: 1, tiltX: 12, tiltY: -22 }], [length - 1, { y: y - 14, tiltX: 6, tiltY: -12 }, 'easeInOut']], { x: 1200, y: 540 })
  const panel = (x: number, y: number, width: number, height: number, fill = '#161c2e') => rect('Panel', x, y, width, height, fill, { cornerRadius: 28, strokeColor: '#32406a', strokeWidth: 2, ...lift(60, 34) })
  const line = [30, 44, 38, 60, 56, 82, 74, 98]
  return assemble('Floating dashboard', length, '#0a0e1a', [
    rect('Backdrop', 0, 0, 1920, 1080, '#0a0e1a', fade('#141d3a', '#070a13', 50)), circle('Glow', 1300, 560, 1500, '#3e6bff', { gradient: { type: 'radial', angle: 0, color: '#3e6bff', startOpacity: 0.36, endOpacity: 0 } }),
    ...float([panel(830, 190, 860, 520), words('Heading', 880, 236, 500, 34, 'Active users', { fontFamily: CLEAN, fill: '#93a3cf' }), words('Figure', 876, 284, 600, 92, '48,210', { fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -4, fill: '#ffffff' }), ...line.map((value, index) => rect('Column', 886 + index * 96, 660 - value * 2.5, 62, value * 2.5, index === 7 ? '#5ef0c0' : '#3e6bff', { cornerRadius: 10, animate: { height: [[36 + index * 4, 1, GLIDE], [66 + index * 4, value * 2.5]], y: [[36 + index * 4, 660, GLIDE], [66 + index * 4, 660 - value * 2.5]] } }))], 4, 0, 0),
    ...float([panel(1440, 610, 380, 290, '#1b2340'), words('Heading', 1480, 646, 300, 32, 'Happy with it', { fontFamily: CLEAN, fill: '#93a3cf' }), words('Figure', 1476, 700, 320, 110, '97%', { fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -5, fill: '#5ef0c0' }), rect('Track', 1480, 842, 300, 12, '#32406a', { cornerRadius: 6 }), rect('Share', 1480, 842, 291, 12, '#5ef0c0', { cornerRadius: 6, animate: grow('width', 291, 60, 30) })], 16, 0, 0),
    ...float([panel(740, 744, 420, 150, '#1b2340'), circle('Dot', 806, 819, 64, '#ff7d5c'), words('Event', 858, 776, 290, 34, 'New sign-up', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff' }), words('When', 858, 826, 290, 30, 'Accra, just now', { fontFamily: CLEAN, fill: '#93a3cf' })], 26, 0, 0),
    words('Title', 110, 330, 640, 130, 'See it all, live', { fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -6, lineHeight: 1.02, height: 268, fill: '#ffffff', ...letters('rise', 'word', 16, 5) }), words('Line', 114, 640, 540, 46, 'One screen for sales, users and support.', { fontFamily: CLEAN, lineHeight: 1.4, height: 130, fill: '#aebbe0', animate: appear(40) }),
  ], WIDE)
}

const terminal = () => {
  const length = 180
  const line = (y: number, content: string, fill: string, at: number, by: 1 | 0 = 0) => words('Code', 360, y, 1300, 46, content, { fontFamily: CODE, fill, inFrame: at, ...(by ? letters('fade', 'letter', 1, 1) : { animate: appear(at, 4) }) })
  return assemble('Terminal launch', length, '#10151f', [
    rect('Backdrop', 0, 0, 1920, 1080, '#132033', fade('#1b3550', '#0b0f18', 60)),
    ...during(0, 122, body([rect('Window', 280, 200, 1360, 680, '#0b0e14', { cornerRadius: 26, strokeColor: '#2c3950', strokeWidth: 2, ...lift(90, 50) }), rect('Bar', 280, 200, 1360, 74, '#182030', { cornerRadius: 26 }), rect('Bar', 280, 244, 1360, 30, '#182030'), ...['#ff5f57', '#febc2e', '#28c840'].map((color, index) => circle('Button', 330 + index * 40, 238, 22, color)), words('Name', 280, 222, 1360, 30, 'launch.sh', { align: 'center', fontFamily: CODE, fill: '#7f8da8' }), line(330, '$ npm run launch', '#e8eefb', 10, 1), line(420, '✓ tests passed (312)', '#5ee08a', 34), line(490, '✓ built in 1.9 s', '#5ee08a', 42), line(560, '✓ live in 14 regions', '#5ee08a', 50), line(650, 'Ready. Say hello to the world', '#ffd479', 64, 1)], [[0, { scale: 0.9, opacity: 0 }], [14, { scale: 1, opacity: 1 }], [100, { scale: 1 }, WHIP], [120, { scale: 7, opacity: 0 }]])),
    ...during(112, null, [words('Product', 0, 380, 1920, 230, 'relay 2.0', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -6, fill: '#ffffff', animate: { scale: [[112, 0.5, GLIDE], [138, 1, 'linear'], [length - 1, 1.03]], opacity: [[112, 0], [122, 1]] } }), words('Line', 0, 640, 1920, 52, 'Deploys that finish before your coffee', { align: 'center', fontFamily: CLEAN, fill: '#b8c7e2', animate: appear(132) })]),
  ], WIDE)
}

const promptPicture = () => {
  const length = 210
  return assemble('Prompt to picture', length, '#f4f2fb', [
    rect('Backdrop', 0, 0, 1080, 1920, '#ece8fb', fade('#f8f6ff', '#d9d0fb', 90)), words('Title', 80, 150, 920, 110, 'Say it. See it.', { fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -5, fill: '#1d1740', ...letters('rise', 'word', 14, 5) }),
    ...body([rect('Box', 80, 340, 920, 250, '#ffffff', { cornerRadius: 48, ...lift(40, 20, '#8d7fd0') }), rect('Send', 850, 470, 110, 84, '#5b3df5', { cornerRadius: 30, animate: { scale: [[84, 1, 'easeOut'], [90, 0.8, 'easeOut'], [98, 1]] } }), words('Arrow', 850, 484, 110, 56, '↑', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff' })], [[4, { y: 80, opacity: 0 }], [26, { y: 0, opacity: 1 }]]), words('Prompt', 130, 386, 800, 48, 'A red canoe on a still mountain lake at first light', { fontFamily: CLEAN, lineHeight: 1.35, height: 130, fill: '#1d1740', inFrame: 24, ...letters('fade', 'letter', 1, 1) }),
    rect('Canvas', 80, 660, 920, 1040, '#cfc5f7', { cornerRadius: 56, animate: { opacity: [[88, 0], [96, 1]] } }), rect('Shimmer', 80, 660, 920, 1040, '#ffffff', { cornerRadius: 56, inFrame: 96, outFrame: 150, gradient: { type: 'linear', angle: 60, color: '#5b3df5', startOpacity: 0.1, endOpacity: 0.55 }, animate: { opacity: [[96, 0, 'easeInOut'], [108, 1, 'easeInOut'], [120, 0.15, 'easeInOut'], [132, 1, 'easeInOut'], [149, 0]] } }),
    slot('Picture', 80, 660, 920, 1040, { radius: 0.12, inFrame: 122, mask: { shape: 'ellipse', x: 0.5, y: 0.5, width: 3, height: 3, rotation: 0, feather: 40, round: 0, invert: false }, animate: { maskWidth: [[122, 0.05, 'easeInOut'], [168, 3]], maskHeight: [[122, 0.05, 'easeInOut'], [168, 3]], scale: [[122, 1.06, 'easeOut'], [length - 1, 1]] } }), words('Done', 80, 1756, 920, 44, 'Made in 4 seconds', { align: 'center', fontFamily: CLEAN, fill: '#5a5185', animate: appear(170) }),
  ], REEL)
}

const template = (id: string, name: string, description: string, category: ProTemplate['category'], posterFrame: number, create: ProTemplate['create'], samples?: ProTemplate['samples']): ProTemplate => ({ id, name, description, category, posterFrame, ...(samples ? { photos: true as const, samples } : {}), create })

export const STORIES: ProTemplate[] = [
  template('story-poll', 'Story poll', 'A question with live votes', 'social', 100, poll, ['surf']),
  template('profile-card', 'Profile card', 'Ask people to follow you', 'social', 86, profile, ['ocean', 'hair']),
  template('photo-grid', 'Photo grid', 'Six photos and a slow pan', 'social', 150, photoDump, ['model', 'city', 'lake', 'burger', 'ocean', 'concert']),
  template('quarter-results', 'Quarter results', 'Figures and bars that grow', 'business', 120, results),
  template('conference', 'Conference', 'Date, programme and speakers', 'business', 150, conference, ['model', 'boxer', 'hair']),
  template('colour-drop', 'Colour drop', 'One product in three colours', 'products', 40, colourDrop, ['cream', 'serum', 'watch']),
  template('slat-intro', 'Slat intro', 'Bright slats open on your scene', 'intros', 110, slats, ['desert']),
  template('end-credits', 'End credits', 'Names that roll past the last shot', 'intros', 130, credits, ['wedding']),
  template('rolling-words', 'Rolling words', 'One sentence, four endings', 'type', 44, rollingWords),
  template('marker-quote', 'Marker quote', 'A line worth underlining', 'type', 140, markerQuote),
  template('colour-flow', 'Colour flow', 'Slow light for calm words', 'abstract', 70, colourFlow),
  template('how-it-works', 'How it works', 'Three steps along a line', 'learn', 180, howItWorks),
  template('word-of-the-day', 'Word of the day', 'A dictionary page that writes itself', 'learn', 150, wordOfTheDay),
  template('solar-system', 'Solar system', 'Planets on their orbits', 'learn', 90, solarSystem),
  template('quiz-question', 'Quiz question', 'A timer, four answers, one is right', 'learn', 70, quiz),
  template('floating-dashboard', 'Floating dashboard', 'Your app’s figures in the air', 'tech', 130, dashboard),
  template('terminal-launch', 'Terminal launch', 'From a command to a release', 'tech', 90, terminal),
  template('prompt-to-picture', 'Prompt to picture', 'Words typed, a picture appears', 'tech', 180, promptPicture, ['lake']),
]
