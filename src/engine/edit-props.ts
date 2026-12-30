import { createId } from '../utils/id'
import { animate, boxAround, cover, GLIDE, inFrames, plate } from './edit-parts'
import type { Box, Canvas, Key, Picture, Times } from './edit-parts'
import type { StageContext } from './edit-stages'
import { NEUTRAL_ADJUST } from './layer-looks'
import { body, material, prop, TALL, times as repeat, words } from './pro/parts'
import { PROPS } from './props'
import type { FrameId, PropId } from './props'
import { backdropOf } from './resize'
import type { Layer } from './types'

/** Stages on which the pictures are inside something real: a television, a phone, a newspaper, a fire. */

/** Where a device stands and how one picture follows another on it. */
interface Device {
  /** Largest share of the canvas its screen takes: across and down. */
  room: readonly [number, number]
  /** Middle of the screen, as a share of the height. */
  at: number
  change: 'static' | 'swipe' | 'fade' | 'wipe'
  /** Degrees it turns to either side. */
  sway: number
  radius: number
}
const DEVICES: Record<FrameId, Device> = {
  tv: { room: [0.66, 0.6], at: 0.46, change: 'static', sway: 7, radius: 0.42 },
  phone: { room: [0.64, 0.8], at: 0.48, change: 'swipe', sway: 23, radius: 0.28 },
  laptop: { room: [0.86, 0.68], at: 0.44, change: 'wipe', sway: 15, radius: 0.02 },
  billboard: { room: [0.92, 0.62], at: 0.4, change: 'wipe', sway: 7, radius: 0 },
  frame: { room: [0.74, 0.64], at: 0.46, change: 'fade', sway: 7, radius: 0 },
}

const whole = ({ width, height }: Canvas): Box => ({ x: 0, y: 0, width, height })
const spread = (id: PropId, box: Box, end: number): Layer => inFrames(material(id, box.x, box.y, box.width, box.height), 0, end)

/** A mask that uncovers what cropping has left of a picture, from one side. */
function uncovered(picture: Picture, from: number, land: number, side: 'up' | 'across'): Picture {
  const { left = 0, right = 0, top = 0, bottom = 0 } = picture.crop ?? {}
  const [w, h] = [1 - left - right, 1 - top - bottom]
  const masked: Picture = { ...picture, mask: { shape: 'rectangle', x: left + w / 2, y: top + h / 2, width: w, height: h, rotation: 0, feather: 0, round: 0, invert: false } }
  return side === 'up'
    ? animate(masked, { maskHeight: [[from, 0.01, GLIDE], [land, h]], maskY: [[from, 1 - bottom, GLIDE], [land, top + h / 2]] })
    : animate(masked, { maskWidth: [[from, 0.01, GLIDE], [land, w]], maskX: [[from, left, GLIDE], [land, left + w / 2]] })
}

/** Snow and torn lines of a television between two channels. */
function snow(box: Box, land: number, salt: number): Layer[] {
  const until = land + 5
  return [
    inFrames(plate('Static', box, { fill: '#c9d2d6', opacity: 0.55 }), land - 1, land + 2),
    ...repeat(9, (index) => {
      const y = box.y + ((index * 137 + salt * 53) % 100) * 0.01 * box.height * 0.94
      return inFrames(plate('Static', { x: box.x, y, width: box.width, height: box.height * (0.012 + (index % 3) * 0.014) }, { fill: index % 2 ? '#ffffff' : '#11161a', opacity: 0.8 }), land - 1 + (index % 3), until - (index % 2))
    }),
  ]
}

/** Dark houses with lights in some of their windows. */
function skyline({ width, height }: Canvas, end: number): Layer[] {
  const count = 8
  const wide = width / count
  return repeat(count, (index) => {
    const tall = height * (0.16 + ((index * 37) % 23) / 100)
    const house: Box = { x: index * wide - 2, y: height - tall, width: wide + 4, height: tall }
    return [plate('House', house, { fill: index % 2 ? '#0d1024' : '#141834' }), ...repeat(4, (light) => plate('Window', { x: house.x + wide * (0.2 + 0.4 * ((light + index) % 2)), y: house.y + tall * (0.12 + light * 0.17), width: wide * 0.16, height: wide * 0.2 }, { fill: '#ffcf7a', opacity: 0.35 + ((index + light) % 3) * 0.25 }))]
  })
    .flat()
    .map((layer) => inFrames(layer, 0, end))
}

/** One device; the pictures change on its screen while the camera moves in. */
function device({ shots, times, style, canvas }: StageContext): Layer[] {
  const { width, height } = canvas
  const { id, wall, floor } = style.scene ?? { id: 'tv' }
  const { room, at, change, sway, radius } = DEVICES[id]
  const { hole, ...size } = PROPS[id]
  const end = shots[shots.length - 1].end
  const k = Math.min((width * room[0]) / hole.width, (height * room[1]) / hole.height)
  const place = { x: width / 2 - (hole.x + hole.width / 2) * k, y: height * at - (hole.y + hole.height / 2) * k }
  const screen: Box = { x: place.x + hole.x * k - 3, y: place.y + hole.y * k - 3, width: hole.width * k + 6, height: hole.height * k + 6 }
  const behind: Layer[] = []
  if (wall) behind.push(spread(wall, whole(canvas), end))
  else {
    const [middle, edge] = style.ground ?? ['#2a2a30', '#050506']
    behind.push(inFrames(plate('Backdrop', whole(canvas), { fill: middle, gradient: { type: 'radial', angle: 0, color: edge, startOpacity: 1, endOpacity: 1 } }), 0, end))
  }
  if (id === 'billboard') behind.push(...skyline(canvas, end))
  const foot = place.y + size.height * k
  if (floor) behind.push(spread(floor, { x: 0, y: foot - height * 0.03, width, height: Math.max(height * 0.1, height - foot + height * 0.03) }, end))
  if (wall) behind.push(inFrames(plate('Evening', whole(canvas), { fill: '#00000000', gradient: { type: 'radial', angle: 0, color: '#000000', startOpacity: 0, endOpacity: 0.72 } }), 0, end))

  const inside = shots.flatMap((shot, index): Layer[] => {
    const { from, land, to } = times[index]
    // The one before stays until this one covers it.
    const until = index === shots.length - 1 ? end : Math.max(to, times[index + 1].land + 1)
    const starts = change === 'static' ? shot.start : from
    const placed = cover(shot.picture(starts, until), screen, 0.4)
    const picture: Picture = { ...placed, crop: { ...(placed.crop ?? { left: 0, right: 0, top: 0, bottom: 0 }), radius } }
    if (index === 0 || starts >= land) return [picture, ...(change === 'static' ? snow(screen, Math.max(1, land), index) : [])]
    if (change === 'fade') return [animate(picture, { opacity: [[from, 0], [land, 1]] })]
    return [uncovered(picture, from, land, change === 'swipe' ? 'up' : 'across')]
  })
  const frame = inFrames(prop(id, place.x, place.y, size.width * k, { shadow: { color: '#000000', blur: Math.min(width, height) * 0.07, offsetX: 0, offsetY: height * 0.015 } }), 0, end)
  const settled = Math.min(30, Math.floor(end / 3))
  const swings = Math.max(1, Math.round((end - settled) / 110))
  const moves = [
    [0, { scale: 1.22, tiltY: sway * 2.6 }, GLIDE] as const,
    ...repeat(swings + 1, (index) => [Math.round(settled + ((end - settled) * index) / swings), { scale: 1 + (index % 2) * 0.05, tiltY: sway * (index % 2 ? 1 : -1) }, 'easeInOut'] as const),
  ]
  return [...behind, ...body([...inside, frame], moves.map(([at, pose, ease]) => [at, pose, ease]), { x: width / 2, y: height * at })]
}

const HEADLINES = ['FRONT PAGE NEWS', 'TALK OF THE TOWN', 'A DAY TO REMEMBER', 'EXTRA! EXTRA!', 'PICTURE OF THE DAY', 'THE WHOLE STORY']

/** Newspapers that come spinning out of the distance, each with a picture on its front page. */
function press({ shots, times, canvas }: StageContext): Layer[] {
  const { width, height } = canvas
  const end = shots[shots.length - 1].end
  const page = { height: Math.min(height * 0.84, (width * 0.94) / 0.74), width: 0 }
  page.width = page.height * 0.74
  const [cx, cy] = [width / 2, height * 0.48]
  const [left, top] = [cx - page.width / 2, cy - page.height / 2]
  const [w, h] = [page.width, page.height]
  const ink = '#1d1a16'
  return [
    spread('wood', whole(canvas), end),
    inFrames(plate('Evening', whole(canvas), { fill: '#00000000', gradient: { type: 'radial', angle: 0, color: '#000000', startOpacity: 0.1, endOpacity: 0.7 } }), 0, end),
    ...shots.flatMap((shot, index) => {
      const { from, land } = times[index]
      const until = index === shots.length - 1 ? end : Math.min(end, times[index + 1].land + 1)
      const lean = (index % 2 ? 1 : -1) * (2 + (index % 3))
      const text = (name: string, y: number, size: number, value: string, spec = {}) => words(name, left + w * 0.05, top + h * y, w * 0.9, size * w, value, { align: 'center', fill: ink, ...spec })
      const rule = (y: number, thick = 0.003) => plate('Rule', { x: left + w * 0.05, y: top + h * y, width: w * 0.9, height: Math.max(1.5, w * thick) }, { fill: ink })
      const parts: Layer[] = [
        material('newsprint', left, top, w, h, { shadow: { color: '#000000', blur: w * 0.07, offsetX: 0, offsetY: w * 0.03 } }),
        text('Masthead', 0.03, 0.105, 'The Good News', { fontFamily: 'Old English Text MT, UnifrakturCook, Bodoni Moda Variable, Georgia, serif', fontStyle: 'normal' }),
        rule(0.122, 0.005), text('Edition', 0.128, 0.026, `Special edition     No. ${index + 1}     Price: a smile`, { fontFamily: 'Georgia, serif' }), rule(0.152),
        text('Headline', 0.164, 0.096, HEADLINES[index % HEADLINES.length], { fontFamily: TALL }),
        cover(shot.picture(from, until), { x: left + w * 0.05, y: top + h * 0.265, width: w * 0.9, height: h * 0.5 }, 0.4),
        ...repeat(3, (column) => repeat(7, (line) => plate('Print', { x: left + w * (0.05 + column * 0.31), y: top + h * (0.79 + line * 0.024), width: w * (line === 6 ? 0.17 : 0.28), height: h * 0.008 }, { fill: ink, opacity: 0.42 }))).flat(),
      ].map((layer) => inFrames(layer, from, until))
      const starts = index === 0 ? 0 : from
      const lands = index === 0 ? Math.min(24, Math.floor(until / 2)) : land
      return body(parts, [[starts, { scale: 0.04, rotation: -720 + lean }, GLIDE], [Math.max(starts + 1, lands), { scale: 1, rotation: lean }, 'linear'], [until, { scale: 1.05, rotation: lean * 0.5 }]], { x: cx, y: cy })
    }),
  ]
}

/** Every picture burns away from below, and the next one is behind it. */
function burning({ shots, times, canvas }: StageContext): Layer[] {
  const { width, height } = canvas
  const end = shots[shots.length - 1].end
  const pages = shots.map((shot, index): Layer[] => {
    const { leave, to }: Times = times[index]
    const last = index === shots.length - 1
    const starts = index === 0 ? 0 : times[index].from
    const zoom: Key[] = [[starts, 1.02 + (index % 2) * 0.1], [to, 1.12 - (index % 2) * 0.1]]
    const picture = animate(cover(shot.picture(starts, to), whole(canvas), 0.4), { scale: zoom })
    if (last || to - leave < 4) return [picture]
    const { top = 0, bottom = 0 } = picture.crop ?? {}
    const h = 1 - top - bottom
    const charred: Picture = { ...picture, id: createId(), name: 'Burning', inFrame: leave, adjust: { ...(picture.adjust ?? NEUTRAL_ADJUST), warmth: 45, contrast: 24 }, mask: { shape: 'rectangle', x: 0.5, y: 0.5, width: 1, height: 1, rotation: 0, feather: 5, round: 0, invert: false } }
    const gone = animate(charred, { maskHeight: [[leave, h * 1.06, 'easeIn'], [to, 0.01]], maskY: [[leave, top + h / 2, 'easeIn'], [to, top]] })
    const edge = height * 0.03
    // The band of fire that eats its way up.
    const flames = (heat: number, tall: number, color: string, down = false) => inFrames(animate({ ...plate('Fire', { x: -width * 0.02, y: 0, width: width * 1.04, height: edge }, { fill: color }), fire: { height: Math.round(height * tall), heat, color, only: true, ...(down ? { down } : {}) } } as Layer, { y: [[leave, height * 1.05, 'easeIn'], [to, -edge]] }), leave, Math.min(end, to + 8))
    return [{ ...picture, outFrame: leave }, gone, flames(80, 0.1, '#ff5a10', true), flames(85, 0.34, '#ff6a14')]
  })
  return pages.reverse().flat()
}

/** Cards that turn through a deep room, over their own blurred picture. */
function space({ shots, times, style, canvas }: StageContext): Layer[] {
  const { width, height } = canvas
  const short = Math.min(width, height)
  const end = shots[shots.length - 1].end
  const [middle, edge] = style.ground ?? ['#23232b', '#050507']
  const layers: Layer[] = [inFrames(plate('Backdrop', whole(canvas), { fill: middle, gradient: { type: 'radial', angle: 0, color: edge, startOpacity: 1, endOpacity: 1 } }), 0, end)]
  shots.forEach((shot, index) => {
    const { from, land, leave, to } = times[index]
    const side = index % 2 ? 1 : -1
    const picture = shot.picture(from, to)
    if (picture.type === 'image' && !style.ground) layers.push(animate(cover(backdropOf(picture), whole(canvas)), { opacity: [[from, index === 0 ? 1 : 0], [land, 1]], scale: [[from, 1.3], [to, 1.12]] }))
    const ratio = Math.min(1.5, Math.max(0.72, picture.width / picture.height))
    const wide = Math.min(width * 0.8, height * 0.68 * ratio)
    const placed = cover(picture, boxAround(width / 2, height * 0.47, wide, wide / ratio), 0.4)
    const { radius = 0.06, edge: line = 0, edgeColor = '#ffffff', glow } = style.card ?? {}
    const card: Picture = { ...placed, crop: { ...(placed.crop ?? { left: 0, right: 0, top: 0, bottom: 0 }), radius }, strokeColor: edgeColor, strokeWidth: short * line, shadow: { color: glow ?? '#000000', blur: short * 0.08, offsetX: 0, offsetY: glow ? 0 : short * 0.03 } }
    const lands = index === 0 ? Math.min(24, Math.floor(leave / 2)) : land
    const [ways, over] = [index % 3, index === shots.length - 1]
    const arrive: Key = [from, ways === 1 ? 0 : 100 * side, GLIDE]
    layers.push({
      ...animate(card, {
        x: [[from, ways === 1 ? 0 : width * 0.9 * side, GLIDE], [lands, 0, 'linear'], [leave, -width * 0.02 * side, 'easeIn'], ...(over ? [] : [[to, -width * 1.05 * side] as Key])],
        y: [[from, ways === 1 ? height * 0.8 : 0, GLIDE], [lands, 0]],
        scale: [[from, ways === 2 ? 0.3 : 1.25, GLIDE], [lands, 1, 'linear'], [leave, 1.05]],
        tiltY: [arrive, [lands, 14 * side, 'easeInOut'], [leave, -12 * side, 'easeIn'], ...(over ? [] : [[to, -80 * side] as Key])],
        tiltX: [[from, ways === 1 ? -75 : 0, GLIDE], [lands, -4, 'easeInOut'], [leave, 5]],
      }),
    })
  })
  return layers
}

export const PROP_STAGES = { device, press, burning, space } as const
