import { createEffect, GOLD } from './effects'
import type { EffectId } from './effects'
import { cut, drift, photo, pop, REEL, rise, SCRIPT, SERIF, text } from './event-templates'
import { assemble, build } from './template-parts'
import type { LayerSpec, Tracks } from './template-parts'
import { createId } from '../utils/id'
import type { Layer } from './types'

/** Vertical templates for the holidays. */

/** The year people are about to celebrate: from July on it is the next one. */
export const celebratedYear = (now = new Date()): number => now.getFullYear() + (now.getMonth() >= 6 ? 1 : 0)

const effect = (id: EffectId, frame: number, durationFrames: number, span: { inFrame?: number; outFrame?: number } = {}): Layer[] =>
  createEffect(id, { frame, fps: 30, durationFrames, ...REEL }).map((layer) => ({ ...layer, ...span }))

const backdrop = (name: string, middle: string, edge: string, span: LayerSpec = {}) =>
  build('rectangle', name, { x: 0, y: 0, width: REEL.width, height: REEL.height, fill: middle, gradient: { type: 'radial', angle: 0, color: edge, startOpacity: 1, endOpacity: 1 }, ...span })

/** A photo in a gold frame. */
function framed(name: string, box: { x: number; y: number; width: number; height: number }, spec: LayerSpec): Layer[] {
  const edge = 16
  return [
    build('rectangle', 'Gold frame', { x: box.x - edge, y: box.y - edge, width: box.width + edge * 2, height: box.height + edge * 2, cornerRadius: 8, ...GOLD, shadow: { color: '#000000', blur: 50, offsetX: 0, offsetY: 20 }, ...spec }),
    photo(name, box, spec),
  ]
}

const gold = { ...GOLD, fontFamily: SERIF, fontStyle: 'bold', x: 40, width: 1000 } as const

/** Lights in the shape of a tree, lit from the bottom up. */
function lightTree(outFrame: number): Layer[] {
  const colors = ['#ffd76a', '#ff5a4d', '#fff3d6', '#ffd76a', '#5fe0a0']
  const groupId = createId()
  const count = 64
  return Array.from({ length: count }, (_, index) => {
    const down = Math.sqrt((index + 1) / count)
    const size = 22 + ((index * 7) % 19)
    const on = Math.round((1 - down) * 36)
    const color = colors[index % colors.length]
    const opacity: NonNullable<Tracks['opacity']> = [[on, 0.5], [on + 8, 1, 'easeInOut']]
    const beat = 14 + ((index * 5) % 11)
    for (let frame = on + 8 + beat, bright = false; frame < outFrame; frame += beat, bright = !bright) opacity.push([frame, bright ? 1 : 0.55, 'easeInOut'])
    return build('circle', 'Tree lights', {
      x: 540 + Math.sin(index * 2.399) * (24 + down * 350) - size / 2,
      y: 780 + down * 860 - size / 2,
      width: size,
      height: size,
      fill: color,
      shadow: { color, blur: 30, offsetX: 0, offsetY: 0 },
      outFrame,
      groupId,
      animate: { opacity },
    })
  })
}

export const newYear = () => {
  const length = 255
  const year = celebratedYear()
  const numbers = ['3', '2', '1'].map((number, index) => {
    const from = 72 + index * 18
    return text(`Countdown ${number}`, 660, 500, number, { ...gold, x: 0, width: 1080, inFrame: from, outFrame: from + 18, animate: { scale: [[from, 1.7, 'easeOut'], [from + 10, 1]], opacity: [[from, 0], [from + 5, 1]] } })
  })
  return assemble('New Year', length, '#070707', [
    backdrop('Night', '#2a2110', '#070707', { outFrame: 126 }),
    text('Thanks', 210, 84, 'Thank you,', { fontFamily: SERIF, fontStyle: 'italic', fill: '#fff6df', outFrame: 72, animate: rise(210, 0) }),
    text('Old year', 310, 210, String(year - 1), { ...gold, outFrame: 72, animate: rise(310, 4) }),
    ...framed('Photo 1', { x: 170, y: 660, width: 740, height: 860 }, { rotation: -3, outFrame: 72, animate: pop(4) }),
    ...numbers,
    photo('Photo 2', { x: 0, y: 0, width: 1080, height: 1920 }, { inFrame: 126, animate: drift(126, length - 1) }),
    build('rectangle', 'Shade', { x: 0, y: 0, width: 1080, height: 1920, fill: '#000000', gradient: { type: 'linear', angle: 90, color: '#000000', startOpacity: 0.45, endOpacity: 0.88 }, inFrame: 126 }),
    ...effect('fireworks', 128, length),
    ...effect('fireworks', 180, length),
    text('Happy', 1080, 104, 'Happy New Year', { fontFamily: SCRIPT, fontStyle: 'bold', fill: '#fff6df', x: 20, width: 1040, inFrame: 126, animate: rise(1080, 132) }),
    text('New year', 1210, 300, String(year), { ...gold, gradient: null, strokeColor: '#b8892b', strokeWidth: 4, inFrame: 126, solid: { material: 'gold', depth: 70, edge: 9, light: 0, floor: 0 }, shadow: { color: '#000000', blur: 60, offsetX: 0, offsetY: 30 }, tiltX: -8, animate: { opacity: [[138, 0], [148, 1]], tiltY: [[138, -80, 'easeOut'], [180, -14, 'easeInOut'], [254, 14]] } }),
    text('Wish', 1590, 50, 'Wishing you health, peace and success', { fill: '#ffffff', height: 64, inFrame: 126, animate: rise(1590, 152) }),
    text('From', 1680, 46, 'From our family to yours', { fontFamily: SERIF, fontStyle: 'italic', fill: '#f0d68c', inFrame: 126, animate: rise(1680, 160) }),
    ...effect('goldFrame', 0, length, { inFrame: 126 }),
    ...cut('flashWhite', 126, length),
  ], REEL)
}

export const christmas = () => {
  const length = 255
  return assemble('Christmas', length, '#04130d', [
    backdrop('Green', '#0f4a33', '#03100b', { outFrame: 90 }),
    ...lightTree(90),
    build('rectangle', 'Trunk', { x: 505, y: 1660, width: 70, height: 90, cornerRadius: 8, fill: '#7a4a1e', outFrame: 90 }),
    text('Star', 640, 160, '★', { fontFamily: 'Segoe UI Symbol, sans-serif', fill: '#ffe08a', shadow: { color: '#ffd34d', blur: 60, offsetX: 0, offsetY: 0 }, outFrame: 90, animate: { scale: [[30, 1, 'easeInOut'], [42, 1.25, 'easeInOut'], [54, 1]] } }),
    text('Merry', 170, 220, 'Merry', { fontFamily: SCRIPT, fontStyle: 'bold', fill: '#ffffff', outFrame: 90, animate: rise(170, 0) }),
    text('Christmas', 380, 176, 'Christmas', { ...gold, gradient: null, strokeColor: '#b8892b', strokeWidth: 4, outFrame: 90, solid: { material: 'gold', depth: 40, edge: 6, light: 0, floor: 0 }, shadow: { color: '#000000', blur: 40, offsetX: 0, offsetY: 20 }, tiltX: -8, animate: { opacity: [[8, 0], [20, 1]], tiltY: [[8, -70, 'easeOut'], [50, -12, 'easeInOut'], [89, 10]] } }),
    backdrop('Red', '#8c1420', '#1d0306', { inFrame: 90, outFrame: 170 }),
    text('Together', 210, 116, 'Better together', { ...gold, inFrame: 90, outFrame: 170, animate: rise(210, 96) }),
    ...framed('Photo 1', { x: 130, y: 460, width: 820, height: 1080 }, { inFrame: 90, outFrame: 170, animate: { rotation: [[90, -7], [112, -2.5]], scale: [[90, 1.12], [112, 1, 'linear'], [169, 1.04]] } }),
    backdrop('Green', '#0f4a33', '#03100b', { inFrame: 170 }),
    ...framed('Photo 2', { x: 90, y: 260, width: 500, height: 660 }, { rotation: -5, inFrame: 170, animate: pop(176) }),
    ...framed('Photo 3', { x: 490, y: 540, width: 500, height: 660 }, { rotation: 5, inFrame: 170, animate: pop(188) }),
    text('Wish', 1310, 88, 'Wishing you peace, love and joy', { fontFamily: SERIF, fontStyle: 'bold', fill: '#ffffff', height: 212, inFrame: 170, animate: rise(1310, 198) }),
    text('From', 1590, 56, 'From our family to yours', { ...gold, fontStyle: 'italic', inFrame: 170, animate: rise(1590, 210) }),
    ...effect('snow', 0, length),
    ...cut('wipeUp', 90, length, '#b8892b'),
    ...cut('circle', 170, length, '#b8892b'),
  ], REEL)
}
