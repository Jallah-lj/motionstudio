import { createId } from '../utils/id'
import { clamp } from '../utils/math'
import { arrive, comesInPieces, possibleCut, splitColours, staysPut } from './edit-cuts'
import { OVERLAYS } from './edit-overlays'
import type { OverlayId } from './edit-overlays'
import { animate, contain, cover, GLIDE, inFrames, isWhip, plate, PUSH, scatter, WHIP } from './edit-parts'
import type { Box, Canvas, Key, Picture, Shot, Times, Tracks } from './edit-parts'
import { isStage, STAGES } from './edit-stages'
import type { Cut, EditStyle, Move, StyleGroup } from './edit-styles'
import { createEffect, GOLD } from './effects'
import { NEUTRAL_ADJUST } from './layer-looks'
import { createAdjustmentLayer, createLayer } from './project-factory'
import type { LayerEffect } from './pro-effects'
import { backdropOf } from './resize'
import { build, OVERSHOOT } from './template-parts'
import { createTransition } from './transitions'
import type { Layer, TextLayer, TextMotion } from './types'

/** Lays out the shots of an automatic edit as ordinary layers with keyframes. */

/** Movement of a picture that fills the canvas. It never lets the edge of the picture show. */
function fullTracks(times: Times, cut: Cut, nextCut: Cut | null, move: Move, canvas: Canvas, index: number): Tracks {
  const { from, land, leave, to } = times
  const pan = move === 'left' ? -1 : move === 'right' ? 1 : 0
  const warps = cut === 'warp' && from < land
  const first = { in: 1.03, out: 1.15, left: 1.14, right: 1.14, punch: 1.2, shake: 1.22, ramp: 1.34, sway: 1.16 }[move] + (warps && move === 'in' ? 0.16 : 0)
  const last = { in: 1.15, out: 1.03, left: 1.14, right: 1.14, punch: 1.07, shake: 1.08, ramp: 1.3, sway: 1.2 }[move] + (warps && move === 'in' ? 0.13 : 0)
  const drift = pan * canvas.width * 0.06
  // A camera on rails neither starts nor stops in view: it already moves as the picture appears, and still does as it goes.
  const calm = !['punch', 'shake', 'ramp'].includes(move)
  const pushed = nextCut !== null && (PUSH[nextCut] !== undefined || ['zoom', 'spin', 'warp'].includes(nextCut))
  const begin = calm && (cut === 'fade' || staysPut(cut)) ? from : land
  const stop = calm && !pushed ? to : leave
  const glide = calm ? 'linear' : 'easeOut'
  const rise = calm && !pan ? canvas.height * 0.008 * (index % 2 === 0 ? 1 : -1) : 0
  const x: Key[] = [[begin, -drift], [stop, drift, 'easeIn']]
  const y: Key[] = [[begin, rise], [stop, -rise, 'easeIn']]
  const scale: Key[] = [[begin, first, glide], [stop, last, 'easeIn']]
  const lean = move === 'sway' ? (index % 2 === 0 ? 2.4 : -2.4) : 0
  const rotation: Key[] = [[begin, lean, 'easeInOut'], [stop, -lean, 'easeIn']]
  const opacity: Key[] = []
  const settle = land + 8
  if ((move === 'punch' || move === 'shake') && settle < leave) scale.push([settle, 1.03])
  if (move === 'ramp' && leave - land > 12) {
    // Rushes in, almost stands still, and rushes on.
    const span = leave - land
    scale[0] = [land, first, GLIDE]
    scale.push([land + Math.round(span * 0.3), 1.08, 'linear'], [land + Math.round(span * 0.72), 1.04, 'easeIn'])
  }
  if (move === 'shake' && land + 7 < leave) {
    const reach = canvas.width * 0.016
    for (const [at, dx, dy] of [[1, 1, -1], [3, -0.8, 0.7], [5, 0.4, -0.3], [7, 0, 0]]) {
      x.push([land + at, dx * reach])
      y.push([land + at, dy * reach])
    }
  }
  if (from < land && !staysPut(cut)) {
    const push = PUSH[cut]
    if (push) {
      x.push([from, -drift + push[0] * canvas.width, WHIP])
      y.push([from, push[1] * canvas.height, WHIP])
    } else {
      if (warps) {
        opacity.push([from, 0, 'easeInOut'], [Math.round(from + (land - from) * 0.55), 1])
        scale.push([from, 1, GLIDE])
      } else opacity.push([from, 0, cut === 'fade' ? 'easeInOut' : 'easeOut'], [cut === 'fade' ? land : from + Math.max(1, Math.ceil((land - from) * 0.6)), 1])
      if (cut === 'zoom') scale.push([from, first * 1.7, 'easeOut'])
      if (cut === 'spin') {
        scale.push([from, first * 2.3, 'easeOut'])
        rotation.push([from, index % 2 === 0 ? 22 : -22, 'easeOut'])
      }
    }
  }
  if (nextCut && leave < to) {
    const push = PUSH[nextCut]
    // It gives way more slowly than the next one comes, which adds depth. In a whip pan both are one picture.
    const share = isWhip(nextCut) ? 1 : 0.35
    if (push) {
      x.push([leave, drift, WHIP], [to, drift - push[0] * canvas.width * share])
      y.push([leave, 0, WHIP], [to, -push[1] * canvas.height * share])
    } else if (nextCut === 'zoom' || nextCut === 'spin') scale.push([to, last * 1.5])
    else if (nextCut === 'warp') scale.push([to, last * 2.8])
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

/** The shots, lowest layer first. `cuts[i]` is where shot i ends. */
export function layOutShots(shots: readonly Shot[], style: EditStyle, canvas: Canvas): Layer[] {
  const { width, height } = canvas
  const all: Box = { x: 0, y: 0, width, height }
  const short = Math.min(width, height)
  const wide = width > height
  const end = shots[shots.length - 1].end
  const layers: Layer[] = []
  const kinds = shots.map((shot) => shot.picture(0, 1).type)
  const cuts = shots.map((_, index): Cut => (index === 0 ? 'hard' : possibleCut(style.cuts[(index - 1) % style.cuts.length], kinds[index - 1], kinds[index])))
  const cutOf = (index: number): Cut => cuts[index]
  /** Frames before the beat at which shot `index` begins to move in. */
  const leadOf = (index: number) => (index === 0 || index >= shots.length || cutOf(index) === 'hard' || cutOf(index) === 'glitch' ? 0 : Math.min(style.arrive, Math.floor((shots[index - 1].end - shots[index - 1].start) / 3)))

  const allTimes = shots.map((shot, index): Times => ({ from: shot.start - leadOf(index), land: shot.start, leave: shot.end - leadOf(index + 1), to: shot.end }))
  if (isStage(style.stage)) return STAGES[style.stage]({ shots, times: allTimes, cuts, style, canvas })

  if (style.stage === 'framed') layers.push(inFrames(plate('Backdrop', all, { fill: '#241c0f', gradient: { type: 'radial', angle: 0, color: '#070604', startOpacity: 1, endOpacity: 1 } }), 0, end))
  if (style.stage === 'prints') layers.push(inFrames(plate('Table', all, { fill: '#7a5a3c', gradient: { type: 'radial', angle: 0, color: '#2b1c10', startOpacity: 1, endOpacity: 1 } }), 0, end))
  if (style.stage === 'magazine') layers.push(inFrames(plate('Paper', all, { fill: '#f1ebdf' }), 0, end))

  shots.forEach((shot, index) => {
    const times = allTimes[index]
    const cut = cutOf(index)
    const nextCut = index + 1 < shots.length ? cutOf(index + 1) : null
    const add = (parts: Layer[]) => {
      const groupId = parts.length > 1 ? createId() : null
      layers.push(...parts.map((part) => ({ ...part, groupId })))
    }

    if (style.stage === 'full') {
      const inPieces = comesInPieces(cut)
      // In a film the sides stay in the dark, so that nobody looks at them.
      const quiet = (back: Picture): Picture => (style.group === 'cinema' || style.group === 'elegant' ? { ...back, adjust: { ...(back.adjust ?? NEUTRAL_ADJUST), brightness: Math.max(-100, (back.adjust?.brightness ?? 0) - 42) } } : back)
      const placed = (picture: Picture): Picture[] => {
        const shape = picture.width / picture.height / (width / height)
        // Filling the canvas would hide too much of it: show it whole, on a blurred copy.
        // A film reframes further, around what matters in it, because a picture between two empty sides is a slide show.
        const film = style.group === 'cinema' || style.id === 'brand-film'
        const whole = shape > (film ? 2.4 : 1.6) || shape < (film ? 0.4 : 0.6)
        // Faces are usually above the middle.
        // Much of an upright picture goes then, and faces are above its middle.
        const framed = shape < 0.6 ? { ...picture, focus: { x: picture.focus?.x ?? 0.5, y: Math.max(0, (picture.focus?.y ?? 0.5) - 0.15) } } : picture
        return whole ? [cover(quiet(backdropOf(picture)), all), contain(picture, all)] : [cover(framed, all, 0.4)]
      }
      const moveOf = (at: number) => style.moves[at % style.moves.length]
      const tracks = fullTracks(times, cut, nextCut, moveOf(index), canvas, index)
      const tracksBefore = index > 0 ? fullTracks(allTimes[index - 1], cutOf(index - 1), cut, moveOf(index - 1), canvas, index - 1) : tracks
      const parts = placed(shot.picture(inPieces ? times.land : times.from, times.to))
      const arrival = arrive({ cut, parts, before: () => placed(shots[index - 1].picture(times.from, times.land)), tracks, tracksBefore, times, style, canvas, index })
      const fast = [cut, nextCut].some((kind) => isWhip(kind) || kind === 'warp') || moveOf(index) === 'ramp'
      const still = arrival.parts.map((part) => ({ ...animate(part, tracks), ...(fast ? { motionBlur: 40 } : {}) }))
      const split = style.colourSplit && index > 0 && cut !== 'glitch' ? splitColours(parts[parts.length - 1], tracks, times.land, times.to, width * 0.022) : []
      layers.push(...arrival.under, ...still, ...arrival.over, ...split)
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
export function layOutExtras(shots: readonly Shot[], style: EditStyle, canvas: Canvas, hasEnding: boolean, words = ''): Layer[] {
  const { width, height, fps } = canvas
  const durationFrames = shots[shots.length - 1].end
  const cuts = shots.slice(1).map(({ start }) => start)
  const context = { fps, durationFrames, width, height }
  const layers: Layer[] = []
  const last = durationFrames - 1

  for (const extra of style.extras) if (extra in OVERLAYS) layers.push(...OVERLAYS[extra as OverlayId]({ shots, style, canvas, words }))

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

/** What a colourist would leave on the whole film. Quiet: it should be felt and not seen. */
const FINISHES: Partial<Record<StyleGroup, readonly LayerEffect[]>> = {
  cinema: [{ kind: 'halation', strength: 34, size: 45, color: '#ff4a1c' }, { kind: 'film16', strength: 16, size: 30 }],
  elegant: [{ kind: 'dreamGlow', strength: 20, size: 55 }],
  moments: [{ kind: 'dreamGlow', strength: 14, size: 50 }],
}

/** Lies over the pictures and under the words, on full pictures only: paper and rooms have a light of their own. */
export function layOutFinish(style: EditStyle, canvas: Canvas, durationFrames: number): Layer[] {
  const effects = style.finish ?? (style.stage === 'full' ? FINISHES[style.group] : undefined)
  if (!effects?.length) return []
  return [{ ...createAdjustmentLayer(canvas), name: 'Film finish', adjust: null, effects: effects.map((effect) => ({ ...effect })), inFrame: 0, outFrame: durationFrames }]
}

/** The film comes out of the dark, and goes back into it once the last words were read. */
export function layOutFades(style: EditStyle, canvas: Canvas, durationFrames: number): Layer[] {
  const { width, height, fps } = canvas
  const dark = (name: string) => plate(name, { x: 0, y: 0, width, height }, { fill: '#000000' })
  const opens = style.group === 'cinema' && durationFrames > fps * 4
  const closes = (style.group === 'cinema' || style.group === 'elegant' || style.group === 'moments') && durationFrames > fps * 4
  const [first, last] = [Math.round(fps * 0.5), Math.round(fps * 0.8)]
  return [
    ...(opens ? [inFrames(animate(dark('Fade in'), { opacity: [[0, 1, 'easeInOut'], [first, 0]] }), 0, first + 1)] : []),
    ...(closes ? [inFrames(animate(dark('Fade out'), { opacity: [[durationFrames - last, 0, 'easeInOut'], [durationFrames - 1, 1]] }), durationFrames - last, durationFrames)] : []),
  ]
}

/** Up to four lines of about the same length. Words are never broken. */
export function splitLines(content: string, room = 13): string[] {
  const words = content.split(/\s+/).filter(Boolean)
  const count = clamp(Math.ceil(content.length / room), 1, Math.min(4, words.length))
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

/** Hardly more than a word a line, which lets the letters be huge. */
function stack(content: string): string[] {
  const words = content.split(/\s+/).filter(Boolean)
  const longest = Math.max(...words.map((word) => word.length))
  const lines: string[] = []
  for (const word of words) {
    const last = lines[lines.length - 1]
    if (last !== undefined && last.length + 1 + word.length <= longest) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines.length <= 4 ? lines : splitLines(content)
}

/** Room a line takes at size 1, on the safe side: the font may be another one on the next device. */
function roomFor(line: string, { font, spacing = 0 }: EditStyle): number {
  if (font.startsWith('Geist Mono')) return line.length * (0.62 + spacing / 100)
  const wide = font.startsWith('Archivo Black') ? 1.2 : font.startsWith('Pinyon') ? 0.9 : 1.04
  const letters = [...line].reduce((sum, letter) => sum + (/[MW@%]/.test(letter) ? 0.93 : /[mw]/.test(letter) ? 0.86 : /[ .,:;!'’|Iijltf]/.test(letter) ? 0.34 : /[\p{Lu}\d&?]/u.test(letter) ? 0.72 : /[\p{Ll}]/u.test(letter) ? 0.58 : 0.95), 0)
  return letters * wide + (line.length * spacing) / 100
}

/** Longer words are not repeated: too little of the picture would be left. */
const ECHOED = 18

const MOTIONS: Partial<Record<EditStyle['title'], Pick<TextMotion, 'kind' | 'by' | 'frames' | 'stagger' | 'order'>>> = {
  letters: { kind: 'rise', by: 'letter', frames: 14, stagger: 1.2 },
  words: { kind: 'rise', by: 'word', frames: 16, stagger: 4 },
  whip: { kind: 'whip', by: 'word', frames: 12, stagger: 3 },
  pop: { kind: 'pop', by: 'letter', frames: 12, stagger: 1.2, order: 'middle' },
  scatter: { kind: 'scatter', by: 'letter', frames: 18, stagger: 0.7, order: 'random' },
  flicker: { kind: 'flicker', by: 'letter', frames: 16, stagger: 1, order: 'random' },
  swing: { kind: 'swing', by: 'word', frames: 24, stagger: 4 },
  spin: { kind: 'spin', by: 'letter', frames: 14, stagger: 1.2, order: 'middle' },
  drop: { kind: 'drop', by: 'letter', frames: 18, stagger: 1.4 },
  marker: { kind: 'marker', by: 'line', frames: 14, stagger: 5 },
}

/** Smallest letters of a title, as a share of the canvas' shorter side. */
const LEGIBLE = 0.068

/** Large words, line after line, around the height `middle`. */
export function layOutWords(content: string, name: string, style: EditStyle, canvas: Canvas, from: number, to: number, middle: number): Layer[] {
  const short = Math.min(canvas.width, canvas.height)
  const width = canvas.width * 0.86
  const written = style.capitals ? content.toUpperCase() : content
  const echoed = style.title === 'echo' && written.length <= ECHOED
  // Small letters have room for longer lines.
  const room = style.size ? Math.max(9, Math.round((13 * 0.16) / (style.size * (1 + (style.spacing ?? 0) / 100)))) : 13
  const lines = echoed ? [written] : style.stacked && canvas.width <= canvas.height ? stack(written) : splitLines(written, room)
  const align = style.align ?? 'center'
  const longest = Math.max(...lines.map((line) => line.length))
  // Wide letters take about 0.68 of their size, and a line must not be broken in two.
  const sizeWith = (spacing: number) => Math.round(Math.min(short * (style.size ?? (style.stacked ? 0.25 : 0.16)), width / (longest * (0.68 + Math.max(0, spacing) / 100)), width / Math.max(...lines.map((line) => roomFor(line, { ...style, spacing: Math.max(0, spacing) }))), (canvas.height * 0.4) / (lines.length * 1.15)))
  // A long word stands closer together before it gets too small to read on a phone.
  let spacing = style.spacing ?? 0
  while (spacing > 0 && sizeWith(spacing) < short * LEGIBLE) spacing = Math.max(0, spacing - 3)
  const fontSize = sizeWith(spacing)
  const lineHeight = Math.ceil(fontSize * 1.2)
  const step = fontSize * (style.size && style.size < 0.12 ? 1.42 : 1.12)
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

  if (style.rule && enter > 3) {
    // A short line of colour above the words.
    const long = short * 0.16
    const x = align === 'left' ? (canvas.width - width) / 2 : (canvas.width - long) / 2
    layers.push(animate(inFrames(plate(`${name} line`, { x, y: top - fontSize * 0.42, width: long, height: Math.max(3, short * 0.008) }, { fill: style.accent }), from, to), { width: [[from, 1, GLIDE], [from + enter + 6, long]], ...(align === 'left' ? {} : { x: [[from, long / 2, GLIDE], [from + enter + 6, 0]] }), opacity: [[to - 1 - exit, 1, 'easeIn'], [to - 1, 0]] }))
  }

  lines.forEach((text, index) => {
    const base = createLayer('text', { name: index === 0 ? name : `${name} ${index + 1}`, x: (canvas.width - width) / 2, y: top + index * step, width, height: lineHeight, fill: style.textColor }) as TextLayer
    const layer: TextLayer = {
      ...base, text, fontSize, fontFamily: style.font, fontStyle: style.fontStyle, align, ...(spacing ? { letterSpacing: spacing } : {}), inFrame: from, outFrame: to, gradient: style.textGradient ?? null,
      rotation: style.stage === 'prints' ? -2 : 0,
      shadow: card ? null : { color: '#000000', blur: fontSize * 0.22, offsetX: 0, offsetY: fontSize * 0.05 },
    }
    // Each line waits for the one before, as long as there is time to read them all.
    const wait = from + Math.min(index * 6, Math.floor((to - from) / 5)) + (card ? 5 : 0)
    const there = wait + enter
    const gone: Key[] = [[to - 1 - exit, 1, 'easeIn'], [to - 1, 0]]
    if (style.title === 'solid') {
      const depth = Math.max(8, Math.round(fontSize * 0.26))
      const side = index % 2 === 0 ? -1 : 1
      // Hairlines would break on a solid letter, so they get a little more body.
      const body: TextLayer = { ...layer, gradient: null, fill: '#ffffff', strokeColor: '#ffffff', strokeWidth: Math.max(1, fontSize * 0.016), tiltX: -8, solid: { depth, edge: Math.max(2, Math.round(depth * 0.13)), material: style.solid ?? 'gold', light: 0, floor: 0 }, shadow: { color: '#000000', blur: fontSize * 0.4, offsetX: 0, offsetY: fontSize * 0.14 } }
      layers.push(animate(body, { tiltY: [[wait, side * 78, GLIDE], [Math.min(to - 2, wait + 34), side * -14, 'linear'], [to - 1, side * 8]], scale: [[wait, 1.35, GLIDE], [Math.min(to - 2, wait + 34), 1, 'linear'], [to - 1, 1.05]], opacity: [[wait, 0], [wait + 6, 1], ...gone] }))
      return
    }
    const motion = MOTIONS[style.title]
    if (motion) {
      const marked = style.title === 'marker'
      layers.push({ ...layer, ...(marked ? { shadow: null } : {}), inFrame: Math.min(wait, to - 1), motion: { ...motion, color: style.accent, leave: !marked } })
      return
    }
    if (style.title === 'slab') {
      const side = index % 2 === 0 ? -1 : 1
      const slab = { ...layer, shadow: null, box: { color: style.accent, opacity: 1, padding: 24, radius: 0, fit: 'lines' as const }, motionBlur: 30 }
      layers.push(animate(slab, { x: [[wait, side * canvas.width * 1.1, GLIDE], [there, 0], [to - 1 - exit, 0, 'easeIn'], [to - 1, -side * canvas.width * 1.1]] }))
      return
    }
    if (echoed) {
      // Outlined copies slide out from behind the words.
      for (const row of [-2, -1, 1, 2]) {
        if (Math.abs(row) > 1 && step * 5 > canvas.height * 0.7) continue
        layers.push(animate({ ...layer, id: createId(), name: `${name} (outline)`, fill: '#ffffff00', gradient: null, shadow: null, strokeColor: style.textColor, strokeWidth: Math.max(1, fontSize * 0.012) }, { y: [[wait + 4, 0, GLIDE], [wait + 4 + enter + Math.abs(row) * 3, row * step], [to - 1 - exit, row * step, 'easeIn'], [to - 1, 0]], opacity: [[wait + 3, 0, 'hold'], [wait + 4, 0.7 / Math.abs(row)], [to - 1 - exit, 0.7 / Math.abs(row)], [to - 1, 0]] }))
      }
    }
    if (style.title === 'stamp' || style.title === 'echo') layers.push(animate(layer, { scale: [[wait, 2.6, 'easeIn'], [wait + 6, 0.94, 'easeOut'], [wait + 10, 1], [to - 1, 1.05]], opacity: [[wait, 0], [wait + 4, 1], ...gone] }))
    else if (style.title === 'slide') {
      const side = index % 2 === 0 ? -1 : 1
      layers.push(animate(layer, { x: [[wait, side * canvas.width * 0.5, GLIDE], [there, 0], [to - 1 - exit, 0, 'easeIn'], [to - 1, canvas.width]], opacity: [[wait, 0], [wait + 6, 1], ...gone] }))
    } else if (style.title === 'type') layers.push(animate(layer, { reveal: [[wait, 0], [there, 1]], opacity: gone }))
    else layers.push(animate(layer, { y: [[wait, fontSize * 0.7, GLIDE], [there, 0]], scale: [[wait, 0.94, OVERSHOOT], [there, 1], [to - 1, 1.04]], opacity: [[wait, 0, 'easeOut'], [there, 1], ...gone] }))
  })
  return layers.map((layer) => ({ ...layer, groupId: layers.length > 1 ? groupId : null }))
}
