import type { BezierCurve } from '../utils/bezier'
import { createId } from '../utils/id'
import { clamp } from '../utils/math'
import { upsertKeyframe } from './animation'
import type { Cut, EditStyle, Move } from './edit-styles'
import { createEffect, GOLD } from './effects'
import { createLayer } from './project-factory'
import { backdropOf } from './resize'
import { build, OVERSHOOT } from './template-parts'
import type { LayerSpec } from './template-parts'
import { createTransition } from './transitions'
import type { AnimatableProperty, EasingName, ImageLayer, Layer, Project, TextLayer, VideoLayer } from './types'

/** Lays out the shots of an automatic edit as ordinary layers with keyframes. */

export type Picture = (ImageLayer | VideoLayer) & {
  /** Middle of the subject, in shares of the picture. Only while laying out, never stored. */
  focus?: { x: number; y: number }
}

export function withoutFocus(layer: Layer): Layer {
  const { focus, ...rest } = layer as Layer & { focus?: unknown }
  return focus === undefined && !('focus' in layer) ? layer : (rest as Layer)
}
type Canvas = Pick<Project, 'width' | 'height' | 'fps'>
interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** One picture between two cuts. */
export interface Shot {
  /** Makes the picture's layer for these frames, with nothing placed yet. */
  picture: (from: number, to: number) => Picture
  /** The picture after it, for pages that show two. */
  next: (from: number, to: number) => Picture
  start: number
  end: number
}

type Ease = EasingName | BezierCurve
type Key = [frame: number, value: number, ease?: Ease]
type Tracks = Partial<Record<Exclude<AnimatableProperty, 'fill'>, Key[]>>

/** Leaves at once and settles gently. */
const GLIDE: BezierCurve = [0.16, 1, 0.3, 1]
/** Slow, very fast, slow: hides the cut in the movement. */
const WHIP: BezierCurve = [0.75, 0, 0.18, 1]

/** Adds keyframes. Positions are given as distances from where the layer is. */
function animate<T extends Layer>(layer: T, tracks: Tracks): T {
  let next = layer
  for (const [property, keys] of Object.entries(tracks) as [AnimatableProperty, Key[]][]) {
    const base = property === 'x' ? layer.x : property === 'y' ? layer.y : 0
    for (const [frame, value, ease = 'linear'] of keys) {
      const curve = Array.isArray(ease)
      next = upsertKeyframe(next, property, frame, base + value, curve ? 'custom' : (ease as EasingName), curve ? (ease as BezierCurve) : undefined)
    }
  }
  return next
}

/** Repeatable, so the same pictures always give the same video. */
function scatter(index: number, salt: number): number {
  const value = Math.sin((index + 1) * 127.1 + salt * 311.7) * 43_758.5453
  return (value - Math.floor(value)) * 2 - 1
}

/** Covers `box` with the picture and hides what sticks out, so nothing shows when it is moved. */
function cover(layer: Picture, box: Box, focus = 0.5): Picture {
  const scale = Math.max(box.width / layer.width, box.height / layer.height)
  const width = layer.width * scale
  const height = layer.height * scale
  // With the subject known, it goes to the middle, as far as the picture reaches.
  const share = (middle: number, whole: number, part: number) => (whole - part < 0.5 ? 0.5 : clamp((middle * whole - part / 2) / (whole - part), 0, 1))
  const across = layer.focus ? share(layer.focus.x, width, box.width) : 0.5
  const down = layer.focus ? share(layer.focus.y, height, box.height) : focus
  const left = Math.max(0, ((width - box.width) * across) / width)
  const right = Math.max(0, ((width - box.width) * (1 - across)) / width)
  const above = Math.max(0, ((height - box.height) * down) / height)
  const below = Math.max(0, ((height - box.height) * (1 - down)) / height)
  const crop = left + right + above + below > 0.0005 ? { left, right, top: above, bottom: below, radius: 0 } : null
  return { ...layer, x: box.x - left * width, y: box.y - above * height, width, height, crop }
}

function contain(layer: Picture, box: Box): Picture {
  const scale = Math.min(box.width / layer.width, box.height / layer.height)
  const width = layer.width * scale
  const height = layer.height * scale
  return { ...layer, x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height }
}

const PUSH: Partial<Record<Cut, [x: number, y: number]>> = { pushLeft: [1, 0], pushRight: [-1, 0], pushUp: [0, 1], pushDown: [0, -1] }

interface Times {
  /** The movement in begins. */
  from: number
  /** It has landed: the beat. */
  land: number
  /** The next picture begins to push it away. */
  leave: number
  to: number
}

/** Movement of a picture that fills the canvas. It never lets the edge of the picture show. */
function fullTracks(times: Times, cut: Cut, nextCut: Cut | null, move: Move, canvas: Canvas, index: number): Tracks {
  const { from, land, leave, to } = times
  const pan = move === 'left' ? -1 : move === 'right' ? 1 : 0
  const first = { in: 1, out: 1.13, left: 1.14, right: 1.14, punch: 1.2, shake: 1.22 }[move]
  const last = { in: 1.13, out: 1, left: 1.14, right: 1.14, punch: 1.07, shake: 1.08 }[move]
  const drift = pan * canvas.width * 0.06
  const x: Key[] = [[land, -drift], [leave, drift, 'easeIn']]
  const y: Key[] = [[land, 0], [leave, 0, 'easeIn']]
  const scale: Key[] = [[land, first, 'easeOut'], [leave, last, 'easeIn']]
  const rotation: Key[] = [[land, 0], [leave, 0, 'easeIn']]
  const opacity: Key[] = []
  const settle = land + 8
  if ((move === 'punch' || move === 'shake') && settle < leave) scale.push([settle, 1.03])
  if (move === 'shake' && land + 7 < leave) {
    const reach = canvas.width * 0.016
    for (const [at, dx, dy] of [[1, 1, -1], [3, -0.8, 0.7], [5, 0.4, -0.3], [7, 0, 0]]) {
      x.push([land + at, dx * reach])
      y.push([land + at, dy * reach])
    }
  }
  if (from < land) {
    const push = PUSH[cut]
    if (push) {
      x.push([from, -drift + push[0] * canvas.width, WHIP])
      y.push([from, push[1] * canvas.height, WHIP])
    } else {
      opacity.push([from, 0, cut === 'fade' ? 'easeInOut' : 'easeOut'], [cut === 'fade' ? land : from + Math.max(1, Math.ceil((land - from) * 0.6)), 1])
      if (cut === 'zoom') scale.push([from, first * 1.7, 'easeOut'])
      if (cut === 'spin') {
        scale.push([from, first * 2.3, 'easeOut'])
        rotation.push([from, index % 2 === 0 ? 22 : -22, 'easeOut'])
      }
    }
  }
  if (nextCut && leave < to) {
    const push = PUSH[nextCut]
    // It gives way more slowly than the next one comes, which adds depth.
    if (push) {
      x.push([leave, drift, WHIP], [to, drift - push[0] * canvas.width * 0.35])
      y.push([leave, 0, WHIP], [to, -push[1] * canvas.height * 0.35])
    } else if (nextCut === 'zoom' || nextCut === 'spin') scale.push([to, last * 1.5])
  }
  return { x, y, scale, rotation, opacity }
}

/** Movement of something smaller than the canvas, which comes in from one side and leaves on the other. */
function glideTracks({ from, land, leave, to }: Times, cut: Cut, nextCut: Cut | null, canvas: Canvas, tilt: number): Tracks {
  const [inX, inY] = PUSH[cut] ?? [0, 1]
  const [outX, outY] = PUSH[nextCut ?? cut] ?? [0, 1]
  const { width, height } = canvas
  const enters: Tracks = from < land ? { x: [[from, inX * width, GLIDE]], y: [[from, inY * height, GLIDE]], rotation: [[from, tilt, GLIDE]] } : {}
  const leaves = nextCut !== null && leave < to
  return {
    x: [...(enters.x ?? []), [land, 0], [leave, 0, 'easeIn'], ...(leaves ? [[to, -outX * width] as Key] : [])],
    y: [...(enters.y ?? []), [land, 0], [leave, 0, 'easeIn'], ...(leaves ? [[to, -outY * height] as Key] : [])],
    rotation: [...(enters.rotation ?? []), [land, 0], [leave, 0, 'easeIn'], ...(leaves ? [[to, -tilt] as Key] : [])],
    scale: [[land, 1], [leave, 1.05]],
  }
}

const inFrames = <T extends Layer>(layer: T, inFrame: number, outFrame: number): T => ({ ...layer, inFrame, outFrame })
const plate = (name: string, box: Box, spec: LayerSpec): Layer => build('rectangle', name, { ...box, ...spec })

/** The shots, lowest layer first. `cuts[i]` is where shot i ends. */
export function layOutShots(shots: readonly Shot[], style: EditStyle, canvas: Canvas): Layer[] {
  const { width, height } = canvas
  const all: Box = { x: 0, y: 0, width, height }
  const short = Math.min(width, height)
  const wide = width > height
  const end = shots[shots.length - 1].end
  const layers: Layer[] = []
  const cutOf = (index: number): Cut => (index === 0 ? 'hard' : style.cuts[(index - 1) % style.cuts.length])
  /** Frames before the beat at which shot `index` begins to move in. */
  const leadOf = (index: number) => (index === 0 || index >= shots.length || cutOf(index) === 'hard' ? 0 : Math.min(style.arrive, Math.floor((shots[index - 1].end - shots[index - 1].start) / 3)))

  if (style.stage === 'framed') layers.push(inFrames(plate('Backdrop', all, { fill: '#241c0f', gradient: { type: 'radial', angle: 0, color: '#070604', startOpacity: 1, endOpacity: 1 } }), 0, end))
  if (style.stage === 'prints') layers.push(inFrames(plate('Table', all, { fill: '#7a5a3c', gradient: { type: 'radial', angle: 0, color: '#2b1c10', startOpacity: 1, endOpacity: 1 } }), 0, end))
  if (style.stage === 'magazine') layers.push(inFrames(plate('Paper', all, { fill: '#f1ebdf' }), 0, end))

  shots.forEach((shot, index) => {
    const times: Times = { from: shot.start - leadOf(index), land: shot.start, leave: shot.end - leadOf(index + 1), to: shot.end }
    const cut = cutOf(index)
    const nextCut = index + 1 < shots.length ? cutOf(index + 1) : null
    const add = (parts: Layer[]) => {
      const groupId = parts.length > 1 ? createId() : null
      layers.push(...parts.map((part) => ({ ...part, groupId })))
    }

    if (style.stage === 'full') {
      const picture = shot.picture(times.from, times.to)
      const shape = picture.width / picture.height / (width / height)
      // Filling the canvas would hide too much of it: show it whole, on a blurred copy.
      const whole = shape > 1.6 || shape < 0.6
      // Faces are usually above the middle.
      const parts = whole ? [cover(backdropOf(picture), all), contain(picture, all)] : [cover(picture, all, 0.4)]
      const tracks = fullTracks(times, cut, nextCut, style.moves[index % style.moves.length], canvas, index)
      layers.push(...parts.map((part) => animate(part, tracks)))
      return
    }

    if (style.stage === 'framed') {
      const picture = shot.picture(times.from, times.to)
      if (picture.type === 'image') {
        const glow = animate(cover(backdropOf(picture), all), { opacity: [[times.from, 0], [times.land, 0.42], [times.leave, 0.42], [times.to, nextCut ? 0 : 0.42]], scale: [[times.from, 1], [times.to, 1.1]] })
        layers.push(glow)
      }
      const ratio = clamp(picture.width / picture.height, 0.72, 1.5)
      const photo = contain({ ...picture, width: ratio, height: 1 }, { x: width * 0.1, y: height * 0.12, width: width * 0.8, height: height * 0.72 })
      const edge = short * 0.014
      const mat = plate('Gold frame', { x: photo.x - edge, y: photo.y - edge, width: photo.width + edge * 2, height: photo.height + edge * 2 }, { ...GOLD, shadow: { color: '#000000', blur: short * 0.07, offsetX: 0, offsetY: short * 0.03 } })
      const tracks = glideTracks(times, cut, nextCut, canvas, index % 2 === 0 ? 7 : -7)
      add([animate(inFrames(mat, times.from, times.to), tracks), animate(cover({ ...picture }, photo), tracks)])
      return
    }

    if (style.stage === 'prints') {
      // A few prints stay on the table under the new one.
      const until = shots[Math.min(shots.length - 1, index + 4)].end
      const picture = shot.picture(times.from, until)
      const ratio = clamp(picture.width / picture.height, 0.78, 1.35)
      const middle = { x: width * (0.5 + scatter(index, 1) * 0.07), y: height * (0.46 + scatter(index, 2) * 0.09) }
      const size = contain({ ...picture, width: ratio, height: 1 }, { x: 0, y: 0, width: width * (wide ? 0.6 : 0.74), height: height * (wide ? 0.74 : 0.56) })
      const photo: Box = { x: middle.x - size.width / 2, y: middle.y - size.height / 2, width: size.width, height: size.height }
      const edge = short * 0.032
      const mat = plate('Print', { x: photo.x - edge, y: photo.y - edge, width: photo.width + edge * 2, height: photo.height + edge * 2 }, { fill: '#fdfaf3', cornerRadius: short * 0.004, shadow: { color: '#000000', blur: short * 0.045, offsetX: 0, offsetY: short * 0.018 } })
      const angle = scatter(index, 3) * 5 + (index % 2 === 0 ? 3 : -3)
      const tracks: Tracks =
        times.from < times.land
          ? {
              scale: [[times.from, 1.9, 'easeIn'], [times.land, 0.97, 'easeOut'], [times.land + 4, 1]],
              rotation: [[times.from, angle + (index % 2 === 0 ? -16 : 16), 'easeIn'], [times.land, angle]],
              opacity: [[times.from, 0], [times.from + Math.max(1, Math.floor((times.land - times.from) / 2)), 1]],
            }
          : { rotation: [[0, angle]] }
      add([animate(inFrames(mat, times.from, until), tracks), animate(cover(picture, photo), tracks)])
      return
    }

    const flip = index % 2 === 1
    const main: Box = wide
      ? { x: width * (flip ? 0.42 : 0.06), y: height * 0.09, width: width * 0.52, height: height * 0.82 }
      : { x: width * (flip ? 0.2 : 0), y: height * 0.09, width: width * 0.8, height: height * 0.56 }
    const small: Box = wide
      ? { x: width * (flip ? 0.08 : 0.64), y: height * 0.3, width: width * 0.28, height: height * 0.46 }
      : { x: width * (flip ? 0.08 : 0.44), y: height * 0.585, width: width * 0.48, height: height * 0.3 }
    const tracks = glideTracks(times, cut, nextCut, canvas, 0)
    layers.push(animate(cover(shot.picture(times.from, times.to), main, 0.4), { ...tracks, scale: [] }))
    // The second photo follows a moment later, from below.
    const later = Math.min(8, Math.floor((times.leave - times.land) / 4))
    const second: Times = { from: times.from + later, land: times.land + later * 2, leave: times.leave, to: times.to }
    const follow = { ...glideTracks({ ...second, from: Math.min(second.from, second.land - 1) }, 'pushUp', nextCut, canvas, 0), scale: [] }
    const edge = short * 0.016
    const mat = plate('Border', { x: small.x - edge, y: small.y - edge, width: small.width + edge * 2, height: small.height + edge * 2 }, { fill: '#f1ebdf' })
    add([animate(inFrames(mat, second.from, times.to), follow), animate(cover(shot.next(second.from, times.to), small, 0.4), follow)])
  })
  return layers
}

/** Everything that lies over the pictures. */
export function layOutExtras(shots: readonly Shot[], style: EditStyle, canvas: Canvas, hasEnding: boolean): Layer[] {
  const { width, height, fps } = canvas
  const durationFrames = shots[shots.length - 1].end
  const cuts = shots.slice(1).map(({ start }) => start)
  const context = { fps, durationFrames, width, height }
  const layers: Layer[] = []
  const last = durationFrames - 1

  if (style.extras.includes('leaks'))
    cuts.forEach((at, index) => {
      if (index % 2 === 1) return
      const size = Math.max(width, height) * 1.1
      const left = index % 4 === 0
      const from = Math.max(0, at - 16)
      const to = Math.min(last, at + 20)
      const home = left ? -size * 0.6 : width - size * 0.4
      layers.push(
        inFrames(
          build('circle', 'Light leak', {
            x: home, y: height * 0.5 - size / 2, width: size, height: size, fill: style.accent,
            gradient: { type: 'radial', angle: 0, color: '#ff4a1c', startOpacity: 0.85, endOpacity: 0 },
            animate: { opacity: [[from, 0, 'easeInOut'], [at, 0.9, 'easeInOut'], [to, 0]], x: [[from, home, 'linear'], [to, home + (left ? 1 : -1) * width * 0.35]] },
          }),
          from,
          to + 1,
        ),
      )
    })

  if (style.extras.includes('bokeh'))
    for (let index = 0; index < 12; index += 1) {
      const size = Math.min(width, height) * (0.12 + Math.abs(scatter(index, 4)) * 0.3)
      const x = width * (0.5 + scatter(index, 5) * 0.55) - size / 2
      const y = height * (0.5 + scatter(index, 6) * 0.55) - size / 2
      const glow = 0.18 + Math.abs(scatter(index, 7)) * 0.3
      const middle = Math.round(durationFrames * (0.35 + Math.abs(scatter(index, 8)) * 0.3))
      layers.push(
        inFrames(
          build('circle', 'Floating light', {
            x, y, width: size, height: size, fill: index % 3 === 0 ? '#ffd0e0' : style.accent,
            gradient: { type: 'radial', angle: 0, color: style.accent, startOpacity: 0.95, endOpacity: 0 },
            animate: {
              x: [[0, x, 'easeInOut'], [last, x + width * scatter(index, 9) * 0.3]],
              y: [[0, y, 'linear'], [last, y - height * (0.12 + Math.abs(scatter(index, 10)) * 0.22)]],
              opacity: [[0, glow * 0.3, 'easeInOut'], [middle, glow * 1.5, 'easeInOut'], [last, glow * 0.4]],
            },
          }),
          0,
          durationFrames,
        ),
      )
    }

  if (style.extras.includes('streaks'))
    cuts.forEach((at, index) => {
      if (index % 3 !== 1) return
      const from = Math.max(0, at - 7)
      const to = Math.min(last, at + 7)
      const back = index % 2 === 0
      ;[style.accent, style.textColor, '#ffffff'].forEach((fill, bar) => {
        const size = width * [0.34, 0.12, 0.05][bar]
        const tall = Math.hypot(width, height) * 1.2
        const y = (height - tall) / 2
        const begin = -size - height * 0.4 - bar * width * 0.24
        const finish = width + height * 0.4 + (2 - bar) * width * 0.1
        const [a, b] = back ? [width - begin - size, width - finish - size] : [begin, finish]
        layers.push(inFrames(build('rectangle', 'Streak', { x: a, y, width: size, height: tall, rotation: back ? -16 : 16, fill, animate: { x: [[from, a, 'linear'], [to, b]] } }), from, to + 1))
      })
    })

  if (style.flashEvery > 0) for (let index = style.flashEvery - 1; index < cuts.length; index += style.flashEvery) layers.push(...createTransition('flashWhite', { ...context, frame: cuts[index] }))

  if (style.extras.includes('bars')) {
    const size = Math.round(height * (width > height ? 0.115 : 0.085))
    layers.push(
      build('rectangle', 'Film bar', { x: 0, y: 0, width, height: size, fill: '#000000', animate: { y: [[0, -size, GLIDE], [24, 0]] } }),
      build('rectangle', 'Film bar', { x: 0, y: height - size, width, height: size, fill: '#000000', animate: { y: [[0, height, GLIDE], [24, height - size]] } }),
    )
  }

  if (style.extras.includes('confetti')) {
    layers.push(...createEffect('confetti', { ...context, frame: 6 }))
    // Once is enough in a very short video.
    if (hasEnding && durationFrames > fps * 9) layers.push(...createEffect('confetti', { ...context, frame: durationFrames }))
  }
  return layers
}

/** Up to four lines of about the same length. Words are never broken. */
export function splitLines(content: string): string[] {
  const words = content.split(/\s+/).filter(Boolean)
  const count = clamp(Math.ceil(content.length / 13), 1, Math.min(4, words.length))
  const lines: string[] = []
  let left = [...words]
  for (let line = count; line > 0; line -= 1) {
    const target = left.join(' ').length / line
    let taken = 1
    while (left.length - taken >= line && Math.abs(left.slice(0, taken + 1).join(' ').length - target) <= Math.abs(left.slice(0, taken).join(' ').length - target)) taken += 1
    if (line === 1) taken = left.length
    lines.push(left.slice(0, taken).join(' '))
    left = left.slice(taken)
  }
  return lines
}

/** Large words, line after line, around the height `middle`. */
export function layOutWords(content: string, name: string, style: EditStyle, canvas: Canvas, from: number, to: number, middle: number): Layer[] {
  const short = Math.min(canvas.width, canvas.height)
  const width = canvas.width * 0.86
  const lines = splitLines(content)
  const longest = Math.max(...lines.map((line) => line.length))
  // Wide letters take about 0.68 of their size, and a line must not be broken in two.
  const fontSize = Math.round(Math.min(short * 0.16, width / (longest * 0.68), (canvas.height * 0.4) / (lines.length * 1.15)))
  const lineHeight = Math.ceil(fontSize * 1.2)
  const step = fontSize * 1.12
  const top = middle - (step * (lines.length - 1) + lineHeight) / 2
  const card = style.titleBack === 'card'
  const enter = Math.min(14, Math.floor((to - from) / 4))
  const exit = Math.min(7, Math.floor((to - from) / 8))
  const groupId = createId()
  const layers: Layer[] = []

  if (card) {
    const pad = fontSize * 0.5
    const box = { x: style.stage === 'prints' ? canvas.width * 0.1 : 0, y: top - pad, width: style.stage === 'prints' ? canvas.width * 0.8 : canvas.width, height: step * (lines.length - 1) + lineHeight + pad * 2 }
    const plateLayer = inFrames(plate(`${name} card`, box, { fill: style.accent, rotation: style.stage === 'prints' ? -2 : 0, shadow: { color: '#000000', blur: short * 0.04, offsetX: 0, offsetY: short * 0.012 } }), from, to)
    layers.push(animate(plateLayer, { x: [[from, -canvas.width, GLIDE], [from + enter, 0], [to - 1 - exit, 0, 'easeIn'], [to - 1, canvas.width]] }))
  }

  lines.forEach((text, index) => {
    const base = createLayer('text', { name: index === 0 ? name : `${name} ${index + 1}`, x: (canvas.width - width) / 2, y: top + index * step, width, height: lineHeight, fill: style.textColor }) as TextLayer
    const layer: TextLayer = {
      ...base, text, fontSize, fontFamily: style.font, fontStyle: style.fontStyle, align: 'center', inFrame: from, outFrame: to, gradient: style.textGradient ?? null,
      rotation: style.stage === 'prints' ? -2 : 0,
      shadow: card ? null : { color: '#000000', blur: fontSize * 0.22, offsetX: 0, offsetY: fontSize * 0.05 },
    }
    // Each line waits for the one before, as long as there is time to read them all.
    const wait = from + Math.min(index * 6, Math.floor((to - from) / 5)) + (card ? 5 : 0)
    const there = wait + enter
    const gone: Key[] = [[to - 1 - exit, 1, 'easeIn'], [to - 1, 0]]
    if (style.title === 'stamp') layers.push(animate(layer, { scale: [[wait, 2.6, 'easeIn'], [wait + 6, 0.94, 'easeOut'], [wait + 10, 1], [to - 1, 1.05]], opacity: [[wait, 0], [wait + 4, 1], ...gone] }))
    else if (style.title === 'slide') {
      const side = index % 2 === 0 ? -1 : 1
      layers.push(animate(layer, { x: [[wait, side * canvas.width * 0.5, GLIDE], [there, 0], [to - 1 - exit, 0, 'easeIn'], [to - 1, canvas.width]], opacity: [[wait, 0], [wait + 6, 1], ...gone] }))
    } else if (style.title === 'type') layers.push(animate(layer, { reveal: [[wait, 0], [there, 1]], opacity: gone }))
    else layers.push(animate(layer, { y: [[wait, fontSize * 0.7, GLIDE], [there, 0]], scale: [[wait, 0.94, OVERSHOOT], [there, 1], [to - 1, 1.04]], opacity: [[wait, 0, 'easeOut'], [there, 1], ...gone] }))
  })
  return layers.map((layer) => ({ ...layer, groupId: layers.length > 1 ? groupId : null }))
}
