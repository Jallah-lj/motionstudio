import { createId } from '../utils/id'
import { clamp } from '../utils/math'
import { animate, boxAround, cover, GLIDE, grown, inFrames, moveBetween, plate, PUSH, scatter, shifted, strip, WHIP } from './edit-parts'
import type { Box, BoxKey, Canvas, Ease, Key, Picture, Shot, Times } from './edit-parts'
import { PROP_STAGES } from './edit-props'
import type { Cut, EditStyle } from './edit-styles'
import { material } from './pro/parts'
import { createShapeLayer } from './project-factory'
import { backdropOf } from './resize'
import { build } from './template-parts'
import type { Layer, ShapeId } from './types'

/** Stages on which pictures are things in a room: cards, film, a wall, a table. Lowest layer first. */

export interface StageContext {
  shots: readonly Shot[]
  times: readonly Times[]
  cuts: readonly Cut[]
  style: EditStyle
  canvas: Canvas
}

const SPRING: Ease = [0.2, 1.25, 0.35, 1]
const LEAVE: Ease = [0.6, 0, 0.9, 0.4]
const TRAVEL: Ease = [0.66, 0, 0.14, 1]

const whole = ({ width, height }: Canvas): Box => ({ x: 0, y: 0, width, height })

export function ground(style: EditStyle, canvas: Canvas, end: number): Layer {
  if (style.scene?.wall) return inFrames(material(style.scene.wall, 0, 0, canvas.width, canvas.height), 0, end)
  const [middle, edge] = style.ground ?? ['#1b1b20', '#050506']
  return inFrames(plate('Backdrop', whole(canvas), { fill: middle, gradient: { type: 'radial', angle: 0, color: edge, startOpacity: 1, endOpacity: 1 } }), 0, end)
}

/** A picture as a card: rounded, with an edge and a shadow. */
function asCard(picture: Picture, box: Box, style: EditStyle, canvas: Canvas): Picture {
  const short = Math.min(canvas.width, canvas.height)
  const { radius = 0.06, edge = 0, edgeColor = '#ffffff', glow } = style.card ?? {}
  const placed = cover(picture, box, 0.4)
  return {
    ...placed,
    crop: { ...(placed.crop ?? { left: 0, right: 0, top: 0, bottom: 0 }), radius },
    strokeColor: edgeColor,
    strokeWidth: short * edge,
    shadow: { color: glow ?? '#000000', blur: short * (glow ? 0.09 : 0.07), offsetX: 0, offsetY: glow ? 0 : short * 0.03 },
  }
}

const cardSize = (canvas: Canvas, picture: Picture, tall: [number, number], wide: [number, number]): { width: number; height: number } => {
  const [w, h] = canvas.width > canvas.height ? wide : canvas.width === canvas.height ? [(tall[0] + wide[0]) / 2, (tall[1] + wide[1]) / 2] : tall
  const room = { width: canvas.width * w, height: canvas.height * h }
  // Close to its own shape, so that little of it is cut off.
  const ratio = clamp(picture.width / picture.height, 0.68, 1.6)
  const width = Math.min(room.width, room.height * ratio)
  return { width, height: Math.min(room.height, width / ratio) }
}

/** One card at a time over its own blurred picture, which moves the other way: depth. */
function float({ shots, times, cuts, style, canvas }: StageContext): Layer[] {
  const { width, height } = canvas
  const layers = [ground(style, canvas, shots[shots.length - 1].end)]
  shots.forEach((shot, index) => {
    const { from, land, leave, to } = times[index]
    const picture = shot.picture(from, to)
    if (picture.type === 'image' && !style.ground && !style.scene?.wall) {
      const side = index % 2 === 0 ? 1 : -1
      layers.push(animate(cover(backdropOf(picture), whole(canvas)), { opacity: [[from, index === 0 ? 1 : 0], [land, 1]], scale: [[from, 1.25], [to, 1.12]], x: [[from, side * width * 0.05], [to, -side * width * 0.05]] }))
    }
    const size = cardSize(canvas, picture, [0.84, 0.66], [0.62, 0.78])
    const box = boxAround(width / 2, height * 0.48, size.width, size.height)
    const tilt = (style.card?.tilt ?? 0) * (index % 2 === 0 ? 1 : -1)
    const cut = cuts[index]
    const next = cuts[index + 1]
    const hidden = (kind: Cut, arriving: boolean): Box => {
      const push = PUSH[kind]
      if (push) return shifted(box, push[0] * width * 1.05 * (arriving ? 1 : -1), push[1] * height * 1.05 * (arriving ? 1 : -1))
      if (kind === 'flip') return grown(box, 0.004, 0.94)
      return grown(box, arriving ? 0.2 : 1.9)
    }
    const moves: BoxKey[] = []
    const turns: Key[] = []
    const opacity: Key[] = []
    // A turning card first shows its back: the one before has to be edge-on by then.
    const middle = Math.round((from + land) / 2)
    const starts = cut === 'flip' ? middle : from
    if (from < land) {
      moves.push([starts, hidden(cut, true), cut === 'flip' ? 'easeOut' : SPRING])
      turns.push([starts, tilt * 4 + (PUSH[cut] ? 6 : 0), GLIDE])
      if (!PUSH[cut] && cut !== 'flip') opacity.push([from, 0], [from + Math.ceil((land - from) / 3), 1])
    }
    moves.push([land, box, 'linear'])
    turns.push([land, tilt])
    if (next && leave < to) {
      const gone = next === 'flip' ? Math.round((leave + to) / 2) : to
      moves.push([leave, grown(box, 1.05), LEAVE], [gone, hidden(next, false)])
      turns.push([leave, -tilt * 0.4, 'easeIn'], [to, -tilt * 3])
      if (!PUSH[next] && next !== 'flip') opacity.push([leave, 1, 'easeIn'], [to, 0])
      if (next === 'flip') opacity.push([gone - 1, 1, 'hold'], [gone, 0])
    } else moves.push([to, grown(box, 1.06)])
    layers.push({ ...animate(moveBetween(inFrames(asCard(picture, box, style, canvas), starts, to), moves), { rotation: turns, opacity }), motionBlur: 30 })
  })
  return layers
}

const POSTER_SHAPES: readonly ShapeId[] = ['burst', 'flower', 'diamond', 'hexagon', 'star']

/** Sheets of colour push each other away; a shape and the picture spring up on each. */
function poster({ shots, times, style, canvas }: StageContext): Layer[] {
  const { width, height } = canvas
  const short = Math.min(width, height)
  const colours = style.blocks ?? ['#ffd23f', '#ee4266', '#3bceac']
  const layers: Layer[] = []
  shots.forEach((shot, index) => {
    const { from, land, to } = times[index]
    const colour = colours[index % colours.length]
    const other = colours[(index + 1) % colours.length]
    const [px, py] = [[1, 0], [0, 1], [-1, 0], [0, -1]][index % 4]
    const until = to
    const sheet = inFrames(plate('Backdrop', whole(canvas), { fill: colour }), from, until)
    layers.push(from < land ? animate(sheet, { x: [[from, px * width, TRAVEL], [land, 0]], y: [[from, py * height, TRAVEL], [land, 0]] }) : sheet)
    const later = Math.max(1, Math.min(5, Math.floor((to - land) / 5)))
    const size = short * 1.02
    const begins = from < land ? Math.round((from + land) / 2) : 0
    const shape = { name: 'Shape', x: (width - size) / 2, y: height * 0.48 - size / 2, width: size, height: size, fill: other }
    const spin = index % 2 === 0 ? 1 : -1
    layers.push(inFrames(animate(index % 3 === 1 ? build('circle', 'Shape', shape) : createShapeLayer(POSTER_SHAPES[index % POSTER_SHAPES.length], shape), { scale: [[begins, 0.02, SPRING], [land + later, 1], [until, 1.08]], rotation: [[begins, -70 * spin, GLIDE], [land + later, 0, 'linear'], [until, 16 * spin]] }), begins, until))
    const picture = shot.picture(begins, until)
    const card = cardSize(canvas, picture, [0.76, 0.58], [0.5, 0.74])
    const box = boxAround(width / 2, height * 0.48, card.width, card.height)
    const rise: BoxKey[] = [[begins, shifted(grown(box, 0.7), 0, height * 0.75), SPRING], [land + later * 2, box, 'linear'], [until, grown(box, 1.05)]]
    layers.push(animate(moveBetween(asCard(picture, box, style, canvas), rise), { rotation: [[begins, 14 * spin, SPRING], [land + later * 2, (style.card?.tilt ?? 3) * -spin, 'linear'], [until, 0]] }))
  })
  return layers
}

/** The pictures stand in a row that turns: the next one waits at the side. */
function carousel({ shots, times, style, canvas }: StageContext): Layer[] {
  const { width, height } = canvas
  const wide = width > height
  const layers = [ground(style, canvas, shots[shots.length - 1].end)]
  const step = width * (wide ? 0.47 : 0.7)
  const card = wide ? { width: width * 0.46, height: height * 0.76 } : { width: width * 0.74, height: height * 0.62 }
  const boxAt = (slot: number): Box => {
    const side = Math.min(1, Math.abs(slot))
    // Narrower at the side, like something that is turned away.
    return boxAround(width / 2 + slot * step, height * 0.48, card.width * (1 - side * 0.3), card.height * (1 - side * 0.16))
  }
  shots.forEach((shot, index) => {
    const first = Math.max(0, index - 2)
    const last = Math.min(shots.length - 1, index + 2)
    const picture = shot.picture(index < 2 ? 0 : times[first].leave, Math.min(shots[shots.length - 1].end, times[Math.min(shots.length - 1, index + 1)].to))
    const moves: BoxKey[] = []
    const opacity: Key[] = []
    for (let turn = first; turn <= last; turn += 1) {
      const slot = index - turn
      const seen = slot === 0 ? 1 : 0.42
      moves.push([turn === 0 ? 0 : times[turn].land, boxAt(slot), 'linear'], [times[turn].leave, slot === 0 ? grown(boxAt(0), 1.04) : boxAt(slot), TRAVEL])
      opacity.push([turn === 0 ? 0 : times[turn].land, seen], [times[turn].leave, seen, 'easeInOut'])
    }
    layers.push({ ...animate(moveBetween(asCard(picture, boxAt(0), style, canvas), moves), { opacity }), motionBlur: 30 })
  })
  return layers
}

/** A pile of cards: the top one is thrown off and the next comes up. */
function deck({ shots, times, style, canvas }: StageContext): Layer[] {
  const { width, height } = canvas
  const end = shots[shots.length - 1].end
  const cards = shots.map((shot, index) => {
    const from = index < 3 ? 0 : times[index - 3].leave
    const { leave, to } = times[index]
    const picture = shot.picture(from, to)
    const size = width > height ? { width: width * 0.5, height: height * 0.76 } : { width: width * 0.8, height: height * 0.62 }
    const top = boxAround(width / 2, height * 0.5, size.width, size.height)
    const at = (depth: number) => shifted(grown(top, 1 - depth * 0.07), 0, -height * 0.045 * depth)
    const lean = (depth: number) => (depth === 0 ? scatter(index, 21) * 1.5 : scatter(index, 22) * 7)
    const moves: BoxKey[] = []
    const turns: Key[] = []
    for (let turn = Math.max(0, index - 2); turn <= index; turn += 1) {
      const depth = index - turn
      moves.push([turn === 0 ? 0 : times[turn].land, at(depth), 'linear'], [times[turn].leave, depth === 0 ? grown(at(0), 1.03) : at(depth), depth === 0 ? LEAVE : SPRING])
      turns.push([turn === 0 ? 0 : times[turn].land, lean(depth)], [times[turn].leave, lean(depth), 'easeInOut'])
    }
    const side = index % 2 === 0 ? -1 : 1
    if (index < shots.length - 1 && leave < to) {
      moves.push([to, shifted(at(0), side * width * 1.35, -height * 0.12)])
      turns.push([to, side * 24])
    }
    const opacity: Key[] = index < 3 ? [] : [[from, 0], [times[index - 2].land, 1]]
    return { ...animate(moveBetween(inFrames(asCard(picture, top, style, canvas), from, to), moves), { rotation: turns, opacity }), motionBlur: 30 }
  })
  return [ground(style, canvas, end), ...cards.reverse()]
}

/** Two pictures share the screen and slide in from opposite sides; every third shot has it alone. */
function split({ shots, times, canvas, style }: StageContext): Layer[] {
  const { width, height } = canvas
  const wide = width > height
  const gap = Math.min(width, height) * 0.012
  const layers = [ground(style, canvas, shots[shots.length - 1].end)]
  shots.forEach((shot, index) => {
    const { from, land, to } = times[index]
    const later = Math.min(5, Math.max(0, Math.floor((to - land) / 5)))
    const until = Math.min(shots[shots.length - 1].end, to + 6)
    if (index % 3 === 2) {
      const picture = cover(shot.picture(from, until), whole(canvas), 0.4)
      layers.push({ ...animate(picture, { y: from < land ? [[from, height, TRAVEL], [land, 0]] : [], scale: [[land, 1.02, 'linear'], [until, 1.14]] }), motionBlur: 40 })
      return
    }
    // Not always in the middle, which would look like a form.
    const share = index % 6 < 3 ? 0.58 : 0.42
    const first: Box = wide ? { x: 0, y: 0, width: width * share - gap / 2, height } : { x: 0, y: 0, width, height: height * share - gap / 2 }
    const second: Box = wide ? { x: width * share + gap / 2, y: 0, width: width * (1 - share) - gap / 2, height } : { x: 0, y: height * share + gap / 2, width, height: height * (1 - share) - gap / 2 }
    const add = (picture: Picture, box: Box, start: number, there: number, side: number) => {
      const away: Key[] = [[start, side * (wide ? height : width), TRAVEL], [there, 0]]
      const placed = cover(picture, box, 0.4)
      layers.push({ ...(start < there ? animate(placed, wide ? { y: away } : { x: away }) : placed), motionBlur: 40 })
    }
    add(shot.picture(from, until), first, from, land, -1)
    const start = index === 0 ? 0 : from + later
    add(shot.next(start, until), second, start, index === 0 ? 0 : land + later, 1)
    if (index > 0) {
      const line: Box = wide ? { x: width * share - gap, y: 0, width: gap * 2, height } : { x: 0, y: height * share - gap, width, height: gap * 2 }
      layers.push(inFrames(animate(plate('Line', line, { fill: style.accent }), wide ? { y: [[land, -height, TRAVEL], [land + 12, 0]] } : { x: [[land, -width, TRAVEL], [land + 12, 0]] }), land, until))
    }
  })
  return layers
}

/** One picture seen through three tall windows that come and go one after another. */
function panels({ shots, times, style, canvas }: StageContext): Layer[] {
  const { width, height } = canvas
  const layers = [ground(style, canvas, shots[shots.length - 1].end)]
  shots.forEach((shot, index) => {
    const { from, land, leave, to } = times[index]
    const picture = shot.picture(from, to)
    const placed = cover(picture, { x: width * 0.05, y: height * 0.1, width: width * 0.9, height: height * 0.76 }, 0.4)
    const count = picture.type === 'video' ? 1 : 3
    const groupId = createId()
    const gap = width * 0.02
    for (let piece = 0; piece < count; piece += 1) {
      const side = (piece + index) % 2 === 0 ? 1 : -1
      const wait = Math.min(piece * 3, Math.floor((to - from) / 6))
      const start = from + (from < land ? wait : 0)
      const there = Math.min(leave - 1, land + wait)
      const across = (piece - (count - 1) / 2) * gap
      const drift = height * 0.022 * side
      const y: Key[] = [...(start < there ? [[start, side * height, TRAVEL] as Key] : []), [there, drift, 'linear'], [leave, -drift, LEAVE], ...(to < shots[shots.length - 1].end ? [[to, -side * height] as Key] : [])]
      const part = count === 1 ? placed : strip(placed, piece, count, true)
      layers.push({ ...inFrames(animate({ ...part, x: part.x + across, groupId } as Picture, { y, x: [[start, 0]] }), start, to), motionBlur: 40 })
    }
  })
  return layers
}

// ---- A camera over a large picture ----

interface View {
  frame: number
  x: number
  y: number
  zoom: number
  ease?: Ease
}

interface Item {
  /** Middle, size and turn in the room, in pixels at zoom 1. */
  x: number
  y: number
  width: number
  height: number
  turn: number
}

/** Moves a layer that stands in the room as the camera sees it. Every layer has the same easing, so they stay together. */
function seenBy<T extends Layer>(layer: T, item: Item, views: readonly View[], canvas: Canvas): T {
  const angle = (item.turn * Math.PI) / 180
  const [dx, dy] = [layer.x + layer.width / 2 - item.x, layer.y + layer.height / 2 - item.y]
  const [x, y] = [item.x + dx * Math.cos(angle) - dy * Math.sin(angle), item.y + dx * Math.sin(angle) + dy * Math.cos(angle)]
  return animate(
    { ...layer, rotation: item.turn },
    {
      x: views.map(({ frame, zoom, ease, ...view }): Key => [frame, (x - view.x) * zoom + canvas.width / 2 - layer.width / 2 - layer.x, ease]),
      y: views.map(({ frame, zoom, ease, ...view }): Key => [frame, (y - view.y) * zoom + canvas.height / 2 - layer.height / 2 - layer.y, ease]),
      scale: views.map(({ frame, zoom, ease }): Key => [frame, zoom, ease]),
    },
  )
}

/** The part of the camera's journey during which something can be seen. */
function whileSeen(item: Item, views: readonly View[], canvas: Canvas): View[] {
  const reach = Math.hypot(item.width, item.height) * 0.6
  const sees = (view: Pick<View, 'x' | 'y' | 'zoom'>) => Math.abs(item.x - view.x) * view.zoom < canvas.width / 2 + reach * view.zoom && Math.abs(item.y - view.y) * view.zoom < canvas.height / 2 + reach * view.zoom
  const legs = views.slice(1).flatMap((to, index) => {
    const from = views[index]
    const seen = [0, 0.2, 0.4, 0.6, 0.8, 1].some((t) => {
      const zoom = from.zoom + (to.zoom - from.zoom) * t
      return sees({ zoom, x: (from.x * from.zoom * (1 - t) + to.x * to.zoom * t) / zoom, y: (from.y * from.zoom * (1 - t) + to.y * to.zoom * t) / zoom })
    })
    return seen ? [index] : []
  })
  return legs.length === 0 ? [] : views.slice(legs[0], legs[legs.length - 1] + 2)
}

function room({ shots, times, style, canvas }: StageContext, place: (index: number) => Item, dress: (item: Item, picture: Picture) => Layer[], pullBack: number): Layer[] {
  const end = shots[shots.length - 1].end
  const items = shots.map((_, index) => place(index))
  const views: View[] = []
  shots.forEach((_, index) => {
    const { from, land, leave } = times[index]
    const { x, y } = items[index]
    if (index === 0) {
      const settled = Math.max(1, Math.min(22, Math.floor(leave / 2)))
      views.push({ frame: 0, x, y, zoom: pullBack * 0.8, ease: GLIDE }, { frame: settled, x, y, zoom: 1 })
    } else {
      if (pullBack < 1 && land - from >= 4) {
        const before = items[index - 1]
        views.push({ frame: Math.round((from + land) / 2), x: (before.x + x) / 2, y: (before.y + y) / 2, zoom: pullBack, ease: 'easeOut' })
      }
      views.push({ frame: land, x, y, zoom: 1 })
    }
    const last = index === shots.length - 1
    const goes = last ? end : leave
    if (goes > views[views.length - 1].frame) views.push({ frame: goes, x, y, zoom: 1.06, ease: pullBack < 1 ? 'easeIn' : WHIP })
  })
  return [
    ground(style, canvas, end),
    ...shots.flatMap((shot, index) => {
      const item = items[index]
      const seen = whileSeen(item, views, canvas)
      if (seen.length < 2) return []
      const [from, to] = [seen[0].frame, seen[seen.length - 1].frame]
      const groupId = createId()
      return dress(item, shot.picture(from, to)).map((layer) => ({ ...seenBy(inFrames(layer, from, to), item, seen, canvas), groupId, motionBlur: 30 }))
    }),
  ]
}

const boxOf = (item: Item) => boxAround(item.x, item.y, item.width, item.height)

/** A strip of film runs past the window. */
function film(context: StageContext): Layer[] {
  const { width, height } = context.canvas
  const down = height >= width
  const size = down ? { width: width * 0.8, height: height * 0.6 } : { width: width * 0.66, height: height * 0.74 }
  const step = down ? size.height * 1.04 : size.width * 1.04
  const holes = 9
  const side = Math.min(width, height) * 0.045
  const place = (index: number): Item => ({ x: down ? 0 : index * step, y: down ? index * step : 0, ...size, turn: 0 })
  return room(context, place, (item, picture) => {
    const margin = side * 2.1
    const base = down ? boxAround(item.x, item.y, item.width + margin * 2, step + 2) : boxAround(item.x, item.y, step + 2, item.height + margin * 2)
    const row = (end: number): Layer => {
      const spacing = step / holes
      const box = down ? boxAround(item.x + end * (item.width / 2 + margin / 2), item.y, side * 1.6, step) : boxAround(item.x, item.y + end * (item.height / 2 + margin / 2), step, side * 1.2)
      return down
        ? build('text', 'Film holes', { ...box, text: Array(holes).fill('■').join('\n'), fontSize: side, lineHeight: spacing / side, align: 'center', fill: '#d8d2c4', fontFamily: 'Arial, sans-serif' })
        : build('text', 'Film holes', { ...box, width: step * 1.2, x: box.x - step * 0.1, text: Array(holes).fill('■').join(' '), fontSize: side, align: 'center', letterSpacing: Math.max(0, (spacing / side - 0.88) * 50), fill: '#d8d2c4', fontFamily: 'Arial, sans-serif' })
    }
    return [plate('Film', base, { fill: '#0d0a08' }), row(-1), row(1), cover(picture, boxOf(item), 0.4)]
  }, 1)
}

/** Steps around the middle, so that no two pictures share a place. */
function spiral(index: number): [number, number] {
  let [x, y, dx, dy, leg, walked] = [0, 0, 1, 0, 1, 0]
  let turns = 0
  for (let step = 0; step < index; step += 1) {
    x += dx
    y += dy
    walked += 1
    if (walked === leg) {
      walked = 0
      ;[dx, dy] = [-dy, dx]
      turns += 1
      if (turns % 2 === 0) leg += 1
    }
  }
  return [x, y]
}

/** Framed pictures on a wall. */
function wall(context: StageContext): Layer[] {
  const { width, height } = context.canvas
  const size = width > height ? { width: width * 0.6, height: height * 0.76 } : { width: width * 0.82, height: height * 0.6 }
  const edge = Math.min(width, height) * (context.style.card?.edge ?? 0.02)
  const place = (index: number): Item => {
    const [x, y] = spiral(index)
    return { x: x * size.width * 1.13, y: y * size.height * 1.11, ...size, turn: 0 }
  }
  return room(context, place, (item, picture) => [
    plate('Frame', grown(boxOf(item), 1 + (edge * 2) / item.width, 1 + (edge * 2) / item.height), { fill: context.style.card?.edgeColor ?? '#f4efe4', shadow: { color: '#000000', blur: edge * 3, offsetX: 0, offsetY: edge } }),
    cover(picture, boxOf(item), 0.4),
  ], 0.6)
}

/** Prints strewn over a table, with the camera going from one to the next. */
function table(context: StageContext): Layer[] {
  const { width, height } = context.canvas
  const short = Math.min(width, height)
  const size = width > height ? { width: width * 0.54, height: height * 0.72 } : { width: width * 0.78, height: height * 0.54 }
  const place = (index: number): Item => {
    const [x, y] = spiral(index)
    return { x: (x + scatter(index, 31) * 0.1) * size.width * 1.16, y: (y + scatter(index, 32) * 0.1) * size.height * 1.2, ...size, turn: scatter(index, 33) * 8 }
  }
  return room(context, place, (item, picture) => {
    const edge = short * 0.03
    const paper = { x: item.x - item.width / 2 - edge, y: item.y - item.height / 2 - edge, width: item.width + edge * 2, height: item.height + edge * 5 }
    return [plate('Print', paper, { fill: context.style.card?.edgeColor ?? '#fbf8f1', cornerRadius: short * 0.004, shadow: { color: '#000000', blur: short * 0.05, offsetX: 0, offsetY: short * 0.02 } }), cover(picture, boxOf(item), 0.4)]
  }, 0.66)
}

export const STAGES = { float, poster, carousel, deck, split, panels, film, wall, table, ...PROP_STAGES } as const
export type StageId = keyof typeof STAGES
export const isStage = (stage: string): stage is StageId => stage in STAGES
