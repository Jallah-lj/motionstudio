import { REEL } from '../event-templates'
import { SERIF } from '../event-templates'
import { GLIDE } from '../edit-parts'
import { assemble } from '../template-parts'
import type { ProTemplate } from './types'
import { appear, body, circle, CLEAN, DIDONE, during, fade, footprint, framed, glow, grow, HEAVY, letters, lift, material, NEUTRAL, prop, rect, shade, slide, slot, TALL, tilted, times, TYPED, WIDE, words } from './parts'

/** The user's pictures on real screens and in real frames. */


const television = () => {
  const length = 210
  const tv = framed('tv', 60, 560, 960, 'On TV', { picture: { adjust: { ...NEUTRAL, contrast: 12, saturation: 14, glow: 22, grain: 14, vignette: 26 } } })
  return assemble('Retro TV', length, '#3a2316', [
    material('wood', 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, brightness: -34, saturation: -8 } }),
    circle('Light', 540, 980, 1500, '#ffb765', { opacity: 0.34, gradient: { type: 'radial', angle: 0, color: '#ffb765', startOpacity: 1, endOpacity: 0 } }),
    words('Headline', 90, 190, 900, 124, 'Stay tuned', { align: 'center', fontFamily: DIDONE, fontStyle: 'bold', fill: '#ffe9c2', ...letters('rise', 'letter', 16, 2) }),
    words('Line', 90, 352, 900, 46, 'Something good is coming on', { align: 'center', fontFamily: SERIF, fontStyle: 'italic', fill: '#e9c48a', animate: appear(24) }),
    ...body(
      [...tv, ...times(3, (index) => rect('Scan line', 176, 850 + index * 150, 536, 3, '#ffffff', { opacity: 0.1, animate: { y: [[0, 850 + index * 150, 'linear'], [length - 1, 1000 + index * 90]] } }))],
      [[0, { scale: 0.84, opacity: 0, tiltY: -19, tiltX: 5 }], [28, { scale: 0.94, opacity: 1, tiltY: -11, tiltX: 2 }, 'easeInOut'], [length - 1, { scale: 1, tiltY: 9, tiltX: -2 }]],
      { x: 540, y: 1010 },
    ),
    rect('Caption plate', 210, 1560, 660, 118, '#f4d9a4', { cornerRadius: 12, ...lift(26, 12), animate: slide('y', 1560, 60, 30) }),
    words('Caption', 210, 1590, 660, 52, 'Every Friday at 8', { align: 'center', fontFamily: SERIF, fontStyle: 'bold', fill: '#3a2110', animate: slide('y', 1590, 60, 30) }),
  ], REEL)
}

const tvWall = () => {
  const length = 180
  const sets = [[-40, 40, 540], [560, 90, 540], [-70, 590, 600], [540, 650, 560], [-30, 1200, 560], [530, 1220, 600]] as const
  return assemble('TV wall', length, '#0b0c12', [
    material('brick', 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, brightness: -42 } }),
    ...sets.flatMap(([x, y, width], index) => body(framed('tv', x, y, width, `Screen ${index + 1}`, { picture: { adjust: { ...NEUTRAL, glow: 30, contrast: 10, saturation: index % 2 ? 30 : -60 } } }), [[index * 4, { opacity: 0, scale: 1.12 }], [index * 4 + 14, { opacity: 1, scale: 1 }]])),
    rect('Band', 0, 1010, 1080, 300, '#f2d21b', { inFrame: 48, animate: grow('height', 300, 48, 14) }),
    words('Title', 40, 1052, 1000, 190, 'ON AIR', { align: 'center', fontFamily: TALL, letterSpacing: 10, fill: '#0b0c12', inFrame: 52, ...letters('stamp', 'letter', 10, 3) }),
  ], REEL)
}

const phoneShow = () => {
  const length = 210
  return assemble('Phone in 3D', length, '#e8e4ff', [
    rect('Backdrop', 0, 0, 1080, 1920, '#0a101e', fade('#070910', '#293955', 80)),
    circle('Studio light', 540, 1050, 1700, '#7fbfff', { opacity: 0.58, gradient: { type: 'radial', angle: 0, color: '#557cac', startOpacity: 1, endOpacity: 0 }, animate: { x: [[0, -740, 'easeInOut'], [135, -30, 'easeInOut'], [209, -480]] } }),
    footprint(540, 1640, 1000, 190, '#020308', 0.95, { animate: { scale: [[0, 0.4], [45, 1, 'easeInOut'], [126, 0.68, 'easeInOut'], [209, 1]] } }),
    words('Headline', 70, 150, 940, 132, 'Your app,\nin their hands', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff', lineHeight: 1.02, letterSpacing: -4, ...letters('rise', 'word', 18, 4) }),
    ...body(framed('phone', 262, 520, 556, 'Screen', { frame: lift(44, 30, '#030611') }), [[0, { y: 670, tiltY: -71, tiltX: 18, scale: 0.78 }], [42, { y: 0, tiltY: -32, tiltX: 6, scale: 0.94 }, 'easeInOut'], [130, { y: -42, tiltY: 34, tiltX: -6, scale: 1 }, 'easeInOut'], [length - 1, { y: 0, tiltY: -16, tiltX: 4, scale: 0.94 }]]),
    rect('Button', 300, 1722, 480, 116, '#ffffff', { cornerRadius: 58, ...lift(30, 14, '#1a0a66'), animate: slide('y', 1722, 120, 40) }),
    words('Button text', 300, 1751, 480, 48, 'Get it today', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#152340', animate: slide('y', 1751, 120, 40) }),
  ], REEL)
}

const phonePair = () => {
  const length = 180
  return assemble('Two phones', length, '#0d1f1a', [
    rect('Backdrop', 0, 0, 1080, 1920, '#0d2b22', fade('#07140f', '#176048', 60)),
    ...body(framed('phone', 80, 180, 500, 'Screen 1', { frame: lift(60, 40) }), [[0, { x: -700, tiltY: 50, rotation: -14 }], [34, { x: 0, tiltY: 22, rotation: -7 }], [length - 1, { tiltY: 8 }, 'linear']]),
    ...body(framed('phone', 500, 420, 500, 'Screen 2', { frame: lift(60, 40) }), [[8, { x: 760, tiltY: -50, rotation: 14 }], [42, { x: 0, tiltY: -22, rotation: 7 }], [length - 1, { tiltY: -8 }, 'linear']]),
    shade(0, 1200, 1080, 720, 90, 0.92, '#07140f'),
    words('Headline', 80, 1500, 920, 118, 'Twice as easy', { fontFamily: DIDONE, fontStyle: 'bold', fill: '#f5f1e4', animate: slide('y', 1500, 70, 36) }),
    words('Line', 80, 1656, 860, 46, 'Send and receive, all in one place', { fontFamily: CLEAN, fill: '#9fd8bf', animate: slide('y', 1656, 60, 44) }),
  ], REEL)
}

const laptopLaunch = () => {
  const length = 180
  return assemble('Laptop launch', length, '#f3f3f5', [
    rect('Backdrop', 0, 0, 1920, 1080, '#ffffff', fade('#ffffff', '#cfd3dc', 90)),
    words('Headline', 160, 74, 1600, 118, 'Meet your new website', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -4, fill: '#15171c', ...letters('rise', 'word', 18, 4) }),
    words('Line', 160, 222, 1600, 42, 'yourname.com', { align: 'center', fontFamily: CLEAN, fill: '#5d6472', animate: appear(28) }),
    footprint(960, 1010, 1750, 170, '#2a3040', 0.75),
    ...body(framed('laptop', 410, 300, 1100, 'Website'), [[0, { scale: 0.72, opacity: 0, tiltX: -34 }], [36, { scale: 0.97, opacity: 1, tiltX: 3, tiltY: 19 }, 'easeInOut'], [length - 1, { scale: 1.03, tiltX: -3, tiltY: -16 }]], { x: 960, y: 960 }),
  ], WIDE)
}

const cinema = () => {
  const length = 210
  const row = (y: number, size: number, count: number, color: string, delay: number) =>
    times(count, (index) => rect('Seat', (1920 / count) * (index - 0.5) + 14 + (delay % 2) * 50, y, 1920 / count - 26, size, color, { cornerRadius: 34, ...fade(color, '#0a0204', 90) }))
  return assemble('At the cinema', length, '#120609', [
    rect('Wall', 0, 0, 1920, 1080, '#1c0a0e', fade('#090305', '#2a0d12', 90)),
    rect('Screen light', 250, 50, 1420, 800, '#8fb6ff', { opacity: 0.24, ...glow('#a9c8ff', 200) }),
    slot('On screen', 300, 80, 1320, 720, { animate: { opacity: [[0, 0], [20, 1]], scale: [[0, 1, 'linear'], [length - 1, 1.02]] } }),
    ...[0, 1620].flatMap((x) => times(6, (index) => rect('Curtain', x + index * 50, 0, 52, 900, '#8e1220', { ...fade('#4a0610', '#b81e30', 0) }))),
    rect('Shade', 300, 520, 1320, 280, '#000000', { gradient: { type: 'linear', angle: 90, color: '#000000', startOpacity: 0, endOpacity: 0.85 } }),
    words('Title', 300, 620, 1320, 104, 'THE PREMIERE', { align: 'center', fontFamily: DIDONE, letterSpacing: 26, fill: '#f6e7c4', animate: { opacity: [[24, 0], [60, 1]], scale: [[24, 0.94, 'easeOut'], [length - 1, 1.04]] } }),
    words('Line', 300, 742, 1320, 34, 'Only in your city, this weekend', { align: 'center', fontFamily: CLEAN, letterSpacing: 4, fill: '#d8cbb0', animate: appear(56, 24) }),
    ...row(880, 160, 13, '#5c0f1b', 1),
    ...row(960, 200, 10, '#3a0911', 2),
  ], WIDE)
}

const billboard = () => {
  const length = 180
  return assemble('Billboard', length, '#1a2450', [
    rect('Sky', 0, 0, 1080, 1920, '#101a44', fade('#0a1033', '#e9805a', 90)),
    ...times(26, (index) => circle('Star', (index * 397) % 1080, (index * 211) % 760, 3 + (index % 3) * 2, '#ffffff', { opacity: 0.7, animate: { opacity: [[0, 0.2, 'easeInOut'], [30 + (index % 7) * 9, 0.9, 'easeInOut'], [length - 1, 0.25]] } })),
    ...times(9, (index) => rect('Building', index * 128 - 20, 1420 + ((index * 73) % 220), 140, 700, '#0b1029')),
    ...times(30, (index) => rect('Window', (index * 71) % 1060, 1660 + ((index * 53) % 230), 14, 20, '#ffcf7a', { opacity: 0.3 + (index % 4) * 0.2 })),
    ...body(framed('billboard', 20, 560, 1040, 'Your advert', { frame: lift(50, 30) }), [[0, { y: 700, scale: 0.9 }], [32, { y: 0, scale: 0.96, tiltY: -13 }, 'easeInOut'], [length - 1, { scale: 1, tiltY: 9 }]], { x: 540, y: 1200 }),
    ...times(4, (index) => rect('Light', 158 + index * 229, 612, 92, 420, '#ffe6b0', { opacity: 0.14, gradient: { type: 'linear', angle: 90, color: '#ffe6b0', startOpacity: 1, endOpacity: 0 }, animate: { opacity: [[34 + index * 4, 0, 'hold'], [37 + index * 4, 0.3, 'hold'], [40 + index * 4, 0, 'hold'], [44 + index * 4, 0.16]] } })),
    words('Headline', 60, 180, 960, 150, 'BIG NEWS', { align: 'center', fontFamily: HEAVY, fontStyle: 'bold', letterSpacing: -2, fill: '#ffffff', ...lift(20, 8), ...letters('drop', 'letter', 14, 3) }),
    words('Line', 60, 376, 960, 48, 'Now open on Broad Street', { align: 'center', fontFamily: CLEAN, fill: '#ffd9b8', animate: appear(34) }),
  ], REEL)
}

const goldFrame = () => {
  const length = 210
  return assemble('Museum frame', length, '#12342c', [
    rect('Wall', 0, 0, 1080, 1920, '#17443a', fade('#0b261f', '#1f5a4c', 90)),
    ...times(11, (index) => rect('Stripe', index * 108, 0, 2, 1480, '#c9a24c', { opacity: 0.14 })),
    rect('Rail', 0, 1500, 1080, 26, '#c9a24c', fade('#8a6420', '#f1d58e', 90)),
    rect('Panel', 0, 1526, 1080, 394, '#0a201a'),
    circle('Lamp light', 540, 700, 1500, '#ffe2a6', { gradient: { type: 'radial', angle: 0, color: '#ffe2a6', startOpacity: 0.5, endOpacity: 0 }, animate: { opacity: [[6, 0], [26, 1]] } }),
    ...body(framed('frame', 130, 250, 820, 'Portrait', { frame: lift(60, 40) }), [[0, { opacity: 0, scale: 0.94 }], [26, { opacity: 1, scale: 1, tiltY: -15 }, 'easeInOut'], [length - 1, { scale: 1.03, tiltY: 11 }]]),
    rect('Plaque', 300, 1330, 480, 124, '#e2bd6b', { cornerRadius: 6, ...fade('#a87b2b', '#f6dfa2', 30), ...lift(16, 8), animate: slide('y', 1330, 40, 34) }),
    words('Name', 300, 1348, 480, 46, 'Your Name', { align: 'center', fontFamily: SERIF, fontStyle: 'bold', fill: '#2c1d06', animate: slide('y', 1348, 40, 34) }),
    words('Year', 300, 1402, 480, 30, 'A masterpiece', { align: 'center', fontFamily: SERIF, fontStyle: 'italic', fill: '#4a340f', animate: slide('y', 1402, 40, 34) }),
    words('Headline', 80, 1620, 920, 96, 'One of a kind', { align: 'center', fontFamily: DIDONE, fontStyle: 'italic', fill: '#f3e3bb', ...letters('fade', 'letter', 14, 2), inFrame: 44 }),
  ], REEL)
}

const instantPhotos = () => {
  const length = 210
  const photos = [[90, 150, -9, 'Friday night'], [420, 480, 7, 'Us, laughing'], [70, 830, -5, 'That view'], [400, 1160, 10, 'Best day ever']] as const
  return assemble('Instant photos', length, '#2b1c12', [
    material('wood', 0, 0, 1080, 1920),
    ...photos.flatMap(([x, y, turn, note], index) =>
      body(
        [
          rect('Print', x, y, 580, 660, '#fbf8f0', { rotation: turn, cornerRadius: 6, ...lift(36, 18) }),
          ...tilted(x, y, 580, 660, turn, [
            { ...slot(`Photo ${index + 1}`, x + 32, y + 32, 516, 500), rotation: turn },
            { ...words('Note', x + 32, y + 560, 516, 48, note, { align: 'center', fontFamily: 'Segoe Script, Bradley Hand, Snell Roundhand, cursive', fill: '#2c2a28' }), rotation: turn },
          ]),
        ],
        [[8 + index * 20, { y: -1400, rotation: -30, scale: 1.4 }], [26 + index * 20, { y: 0, rotation: 0, scale: 1 }]],
      ),
    ),
  ], REEL)
}

const filmStrip = () => {
  const length = 210
  const strip = (x: number, tilt: number, from: number, to: number, name: string) =>
    body(
      [
        rect('Film', x, -500, 460, 3000, '#14100e', lift(40, 10)),
        ...times(30, (index) => [rect('Hole', x + 18, -480 + index * 100, 34, 52, '#e9dcc4', { cornerRadius: 8 }), rect('Hole', x + 408, -480 + index * 100, 34, 52, '#e9dcc4', { cornerRadius: 8 })]).flat(),
        ...times(5, (index) => slot(`${name} ${index + 1}`, x + 70, -470 + index * 600, 320, 560, { radius: 0.06, adjust: { ...NEUTRAL, warmth: 18, grain: 18, fade: 14 } })),
      ],
      [[0, { y: from, rotation: tilt }], [length - 1, { y: to }, 'linear']],
    )
  return assemble('Film strip', length, '#e9dcc4', [
    material('paper', 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, warmth: 30, saturation: 20 } }),
    ...strip(40, -6, 0, -420, 'Left'),
    ...strip(580, -6, -420, 0, 'Right'),
    rect('Label', 110, 800, 860, 300, '#d8432b', { rotation: -6, ...lift(40, 16), animate: { scale: [[16, 0, GLIDE], [34, 1]] } }),
    words('Title', 130, 838, 820, 132, 'The story\nso far', { rotation: -6, align: 'center', fontFamily: DIDONE, fontStyle: 'bold', lineHeight: 0.88, fill: '#fff4de', animate: { scale: [[20, 0, GLIDE], [38, 1]] } }),
  ], REEL)
}

const camcorder = () => {
  const length = 240
  const white = '#ffffff'
  const corner = (x: number, y: number, dx: number, dy: number) => [rect('Corner', dx > 0 ? x : x - 110, y, 110, 6, white), rect('Corner', x, dy > 0 ? y : y - 104, 6, 110, white)]
  return assemble('Camcorder', length, '#000000', [
    ...during(0, 80, [slot('Clip 1', 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, grain: 26, fade: 18, warmth: 14 }, animate: { scale: [[0, 1.02, 'linear'], [79, 1.12]] } })]),
    ...during(80, 160, [slot('Clip 2', 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, grain: 26, fade: 18, warmth: 14 }, animate: { scale: [[80, 1.14, 'linear'], [159, 1.03]] } })]),
    ...during(160, null, [slot('Clip 3', 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, grain: 26, fade: 18, warmth: 14 }, animate: { scale: [[160, 1.02, 'linear'], [239, 1.12]] } })]),
    ...[78, 158].map((frame) => rect('Flash', 0, 0, 1080, 1920, white, { inFrame: frame, outFrame: frame + 8, animate: { opacity: [[frame, 0.9], [frame + 7, 0]] } })),
    shade(0, 0, 1080, 480, 270, 0.62), shade(0, 1440, 1080, 480, 90, 0.62),
    ...corner(70, 150, 1, 1), ...corner(1010, 150, -1, 1), ...corner(70, 1770, 1, -1), ...corner(1010, 1770, -1, -1),
    circle('Recording', 140, 236, 34, '#ff2a2a', { animate: { opacity: times(8, (index): [number, number, 'hold'] => [index * 30, index % 2 ? 0 : 1, 'hold']) } }),
    words('REC', 172, 206, 260, 52, 'REC', { fontFamily: TYPED, fontStyle: 'bold', fill: white, ...lift(8, 0) }),
    ...times(8, (index) => words('Time', 640, 206, 330, 52, `00:00:0${index}`, { align: 'right', fontFamily: TYPED, fontStyle: 'bold', fill: white, ...lift(8, 0), inFrame: index * 30, outFrame: (index + 1) * 30 })),
    rect('Battery outline', 880, 290, 84, 6, white), rect('Battery outline', 880, 324, 84, 6, white), rect('Battery outline', 880, 290, 6, 40, white), rect('Battery outline', 958, 290, 6, 40, white),
    ...times(3, (index) => rect('Battery level', 892 + index * 21, 301, 16, 18, white)),
    words('Date', 110, 1640, 760, 56, 'SUMMER 2026', { fontFamily: TYPED, fontStyle: 'bold', fill: '#ffd23c', ...lift(8, 0) }),
  ], REEL)
}

const cassette = () => {
  const length = 210
  return assemble('Mixtape', length, '#f0673a', [
    rect('Backdrop', 0, 0, 1080, 1920, '#f0673a', fade('#ef5a36', '#f7b03d', 70)),
    ...times(9, (index) => circle('Ring', 540, 1060, 420 + index * 200, '#ffffff', { fill: '#ffffff00', strokeColor: '#ffe5b4', strokeWidth: 10, opacity: 0.32, animate: { scale: [[index * 3, 0.4, GLIDE], [index * 3 + 40, 1]] } })),
    words('Headline', 50, 180, 980, 210, 'MIXTAPE', { align: 'center', fontFamily: TALL, letterSpacing: 8, fill: '#26242b', ...letters('drop', 'letter', 14, 3) }),
    words('Line', 50, 440, 980, 50, 'Volume 01, made for you', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#fff4de', animate: appear(28) }),
    ...body(
      [
        prop('cassette', 90, 760, 900, lift(60, 40, '#6d1a08')),
        words('Label', 190, 842, 700, 52, 'Songs for the road', { align: 'center', fontFamily: 'Segoe Script, Bradley Hand, Snell Roundhand, cursive', fontStyle: 'bold', fill: '#2b2730' }),
      ],
      [[0, { tiltY: -80, tiltX: 20, scale: 0.7, opacity: 0 }], [36, { tiltY: 14, tiltX: 6, scale: 1, opacity: 1 }], [110, { tiltY: -14, tiltX: -4 }, 'easeInOut'], [length - 1, { tiltY: 12 }, 'easeInOut']],
    ),
    ...times(27, (index) => {
      const x = 90 + index * 34
      const high = 40 + ((index * 67) % 150)
      return rect('Sound', x, 1640 - high / 2, 18, high, '#26242b', { cornerRadius: 9, animate: { height: times(8, (step): [number, number, 'easeInOut'] => [step * 28 + (index % 5) * 2, step % 2 ? high : high * 0.35, 'easeInOut']), y: times(8, (step): [number, number, 'easeInOut'] => [step * 28 + (index % 5) * 2, 1640 - (step % 2 ? high : high * 0.35) / 2, 'easeInOut']) } })
    }),
  ], REEL)
}

const vinyl = () => {
  const length = 240
  const spin = { rotation: [[0, 0, 'linear'], [length - 1, 480]] as [number, number, 'linear'?][] }
  return assemble('Vinyl record', length, '#151216', [
    slot('Cover blur', 0, 0, 1080, 1920, { adjust: { ...NEUTRAL, blur: 70, brightness: -46 } }),
    ...body(
      [
        circle('Record', 640, 800, 820, '#0c0b0d', { ...lift(50, 26), strokeColor: '#2b2830', strokeWidth: 3 }),
        ...times(9, (index) => circle('Groove', 640, 800, 760 - index * 48, '#ffffff', { fill: '#ffffff00', strokeColor: '#3a3640', strokeWidth: 2, opacity: 0.7 })),
        circle('Shine', 640, 800, 816, '#ffffff', { opacity: 0.16, gradient: { type: 'linear', angle: 35, color: '#ffffff', startOpacity: 1, endOpacity: 0 } }),
      ],
      [[0, { x: -300, opacity: 0 }], [44, { x: 0, opacity: 1 }]],
    ),
    slot('Record label', 500, 660, 280, 280, { radius: 1, animate: { ...spin, opacity: [[30, 0], [44, 1]] } }),
    circle('Middle', 640, 800, 26, '#e9e4dc', { animate: appear(30, 14) }),
    ...body([slot('Cover', 80, 430, 740, 740, { ...lift(60, 30) })], [[0, { x: 120 }], [44, { x: 0 }]]),
    words('Song', 80, 1290, 920, 108, 'Song title', { fontFamily: CLEAN, fontStyle: 'bold', letterSpacing: -3, fill: '#ffffff', animate: slide('y', 1290, 50, 20) }),
    words('Artist', 80, 1424, 920, 52, 'Artist name', { fontFamily: CLEAN, fill: '#c9c2cf', animate: slide('y', 1424, 50, 26) }),
    rect('Track', 80, 1560, 920, 8, '#ffffff', { cornerRadius: 4, opacity: 0.25 }),
    rect('Played', 80, 1560, 920, 8, '#ffffff', { cornerRadius: 4, animate: { width: [[0, 60, 'linear'], [length - 1, 640]] } }),
    circle('Knob', 140, 1564, 28, '#ffffff', { animate: { x: [[0, 126, 'linear'], [length - 1, 706]] } }),
    words('From', 80, 1596, 200, 34, '1:04', { fontFamily: CLEAN, fill: '#c9c2cf' }),
    words('To', 800, 1596, 200, 34, '3:28', { align: 'right', fontFamily: CLEAN, fill: '#c9c2cf' }),
  ], REEL)
}

const desktopWindow = (x: number, y: number, width: number, height: number, title: string, content: ReturnType<typeof rect>[]) => [
  rect('Window', x, y, width, height, '#c6c3bd', { strokeColor: '#1c1b22', strokeWidth: 3, shadow: { color: '#0b2f3a', blur: 0, offsetX: 14, offsetY: 14 } }),
  rect('Title bar', x + 8, y + 8, width - 16, 56, '#1b2a8f', fade('#14208a', '#3f8be0', 0)),
  words('Window name', x + 24, y + 18, width - 180, 32, title, { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff' }),
  rect('Close', x + width - 58, y + 16, 42, 40, '#c6c3bd', { strokeColor: '#4a4842', strokeWidth: 2 }),
  words('Close', x + width - 58, y + 17, 42, 32, '×', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#1c1b22' }),
  ...content,
]

const retroDesktop = () => {
  const length = 180
  const open = (frame: number, layers: ReturnType<typeof rect>[]) => body(layers, [[frame, { scale: 0.05, opacity: 0 }], [frame + 3, { opacity: 1 }], [frame + 12, { scale: 1 }]])
  return assemble('Retro computer', length, '#0f8387', [
    rect('Desktop', 0, 0, 1080, 1920, '#12888b'),
    ...times(4, (index) => [rect('Folder', 70, 150 + index * 210, 110, 78, '#f2c84a', { strokeColor: '#1c1b22', strokeWidth: 3, cornerRadius: 6 }), rect('Folder tab', 70, 134 + index * 210, 52, 22, '#f2c84a', { strokeColor: '#1c1b22', strokeWidth: 3, cornerRadius: 4 }), words('Folder name', 30, 246 + index * 210, 190, 30, ['Photos', 'Music', 'Secrets', 'Bin'][index], { align: 'center', fontFamily: CLEAN, fill: '#ffffff' })]).flat(),
    ...open(8, desktopWindow(250, 170, 760, 800, 'photo_01.bmp', [slot('Photo 1', 266, 250, 728, 704, { adjust: { ...NEUTRAL, contrast: 14, saturation: 24 } })])),
    ...open(34, desktopWindow(70, 780, 720, 720, 'photo_02.bmp', [slot('Photo 2', 86, 860, 688, 624, { adjust: { ...NEUTRAL, contrast: 14, saturation: 24 } })])),
    ...open(62, desktopWindow(250, 1310, 740, 400, 'Message', [
      circle('Icon', 340, 1470, 96, '#f2d21b', { strokeColor: '#1c1b22', strokeWidth: 4 }), words('Icon', 292, 1428, 96, 72, '!', { align: 'center', fontFamily: HEAVY, fontStyle: 'bold', fill: '#1c1b22' }),
      words('Message', 420, 1416, 540, 46, 'You have one new memory', { fontFamily: CLEAN, height: 120, fill: '#1c1b22' }),
      rect('OK', 520, 1586, 200, 80, '#dedbd4', { strokeColor: '#1c1b22', strokeWidth: 3 }), words('OK', 520, 1606, 200, 36, 'Open', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#1c1b22' }),
    ])),
    rect('Task bar', 0, 1824, 1080, 96, '#c6c3bd', { strokeColor: '#f3f1ec', strokeWidth: 3 }),
    rect('Start', 16, 1840, 190, 64, '#dedbd4', { strokeColor: '#4a4842', strokeWidth: 3 }), words('Start', 16, 1852, 190, 36, 'Start', { align: 'center', fontFamily: CLEAN, fontStyle: 'bold', fill: '#1c1b22' }),
    words('Clock', 860, 1852, 200, 36, '11:11 PM', { align: 'right', fontFamily: CLEAN, fill: '#1c1b22' }),
    words('Pointer', 640, 1640, 80, 90, '➤', { rotation: -125, fill: '#ffffff', strokeColor: '#1c1b22', strokeWidth: 3, animate: { x: [[70, 980], [100, 640]], y: [[70, 1150], [100, 1640]] } }),
  ], REEL)
}

const chat = () => {
  const length = 240
  const lines: [string, boolean][] = [['Are you ready?', false], ['Ready for what?', true], ['Look at this', false]]
  const bubble = (y: number, content: string, mine: boolean, frame: number, width: number) =>
    body([rect('Bubble', mine ? 1010 - width : 70, y, width, 124, mine ? '#1f8f5f' : '#ffffff', { cornerRadius: 44, ...lift(18, 6, '#5b6b66') }), words('Message', (mine ? 1010 - width : 70) + 40, y + 34, width - 60, 48, content, { fontFamily: CLEAN, fill: mine ? '#ffffff' : '#17201d' })], [[frame, { scale: 0.4, opacity: 0, y: 60 }], [frame + 12, { scale: 1, opacity: 1, y: 0 }]], { x: mine ? 1010 : 70, y: y + 124 })
  return assemble('Chat story', length, '#dfe9e4', [
    rect('Backdrop', 0, 0, 1080, 1920, '#dfeae5', fade('#e8f1ec', '#c5dad0', 70)),
    rect('Header', 0, 0, 1080, 260, '#0f5b43'),
    slot('Profile photo', 60, 100, 120, 120, { radius: 1 }),
    words('Name', 210, 106, 700, 52, 'Best friend', { fontFamily: CLEAN, fontStyle: 'bold', fill: '#ffffff' }),
    words('Status', 210, 170, 700, 34, 'online', { fontFamily: CLEAN, fill: '#a9dcc6' }),
    ...bubble(330, lines[0][0], lines[0][1], 6, 470),
    ...bubble(490, lines[1][0], lines[1][1], 40, 480),
    ...bubble(650, lines[2][0], lines[2][1], 74, 420),
    ...body([rect('Photo bubble', 70, 810, 760, 760, '#ffffff', { cornerRadius: 44, ...lift(18, 6, '#5b6b66') }), slot('Photo', 88, 828, 724, 724, { radius: 0.1 })], [[92, { scale: 0.4, opacity: 0 }], [106, { scale: 1, opacity: 1 }]], { x: 70, y: 1570 }),
    ...bubble(1610, 'No way! I love it', true, 140, 540),
    rect('Reply bar', 40, 1780, 1000, 100, '#ffffff', { cornerRadius: 50 }), words('Reply', 90, 1806, 700, 42, 'Message', { fontFamily: CLEAN, fill: '#8a9994' }), circle('Send', 988, 1830, 80, '#1f8f5f'), words('Send', 948, 1800, 80, 50, '➤', { align: 'center', fill: '#ffffff' }),
  ], REEL)
}

const template = (id: string, name: string, description: string, posterFrame: number, create: ProTemplate['create'], samples?: ProTemplate['samples']): ProTemplate => ({ id, name, description, category: 'screens', posterFrame, photos: true, samples, create })

export const SCREENS: ProTemplate[] = [
  template('retro-tv', 'Retro TV', 'Your picture on a wooden TV', 80, television, ['concert']),
  template('phone-3d', 'Phone in 3D', 'A phone that turns in the air', 112, phoneShow, ['city']),
  template('museum-frame', 'Museum frame', 'A gold frame under a lamp', 100, goldFrame, ['model']),
  template('tv-wall', 'TV wall', 'Six screens and a bold title', 90, tvWall, ['city', 'ocean', 'collection', 'desert', 'lake', 'serum']),
  template('two-phones', 'Two phones', 'Show two screens side by side', 110, phonePair, ['lake', 'aurora']),
  template('laptop-launch', 'Laptop launch', 'Present a website or an app', 80, laptopLaunch, ['villa']),
  template('at-the-cinema', 'At the cinema', 'Your film on the big screen', 110, cinema, ['desert']),
  template('billboard', 'Billboard', 'An advert above the city', 100, billboard, ['watch']),
  template('instant-photos', 'Instant photos', 'Prints that land on the table', 120, instantPhotos, ['ocean', 'city', 'lake', 'desert']),
  template('film-strip', 'Film strip', 'Two strips of film that roll', 90, filmStrip, ['ocean', 'desert', 'city', 'lake', 'villa']),
  template('camcorder', 'Camcorder', 'Home video with a running clock', 40, camcorder, ['lake', 'ocean', 'city']),
  { ...template('mixtape', 'Mixtape', 'A cassette for your playlist', 60, cassette), photos: undefined },
  template('vinyl', 'Vinyl record', 'A record that spins to your song', 110, vinyl, ['concert', 'model', 'city']),
  template('retro-computer', 'Retro computer', 'Windows that open one by one', 120, retroDesktop, ['aurora', 'city']),
  template('chat-story', 'Chat story', 'A conversation with a reveal', 180, chat, ['hair', 'villa']),
]
