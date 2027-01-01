import { clamp } from '../utils/math'
import { upsertKeyframe } from './animation'
import { createAudioClip } from './audio-operations'
import { withoutFocus } from './edit-parts'
import type { Picture, Shot } from './edit-parts'
import { sanitizeRampPoints, rampProgress } from './clip-timing'
import { layOutExtras, layOutFades, layOutFinish, layOutShots, layOutWords } from './edit-scenes'
import { bestParts } from './picture-insight'
import type { Moment } from './picture-insight'
import { editStyle } from './edit-styles'
import type { EditStyle, EditStyleId } from './edit-styles'
import { LOOKS, NEUTRAL_ADJUST, sanitizeAdjust, sanitizeSpeed } from './layer-looks'
import { propAssetsOf } from './props'
import { createImageLayer, createLayer, createProject, createVideoLayer } from './project-factory'
import type { AudioAsset, AudioClip, ImageAsset, Layer, PictureAdjust, Project, VideoAsset } from './types'

/**
 * Makes a finished video out of photos, clips and a song. The cuts fall on the
 * beat, and the result is made of ordinary layers, so all of it can be changed.
 */

/** `focus`, `light` and `moments` are known once the pictures were looked at (see picture-insight.ts). */
export type EditItem = ({ kind: 'photo'; asset: ImageAsset } | { kind: 'video'; asset: VideoAsset; moments?: readonly Moment[] }) & { focus?: { x: number; y: number }; /** What would balance its light, see auto-light.ts. */ light?: PictureAdjust }

export interface EditMusic {
  asset: AudioAsset
  /** Seconds skipped at the start of the song. */
  offset: number
  /** Beats in seconds, counted from `offset`. Empty when there is no steady beat. */
  beats: readonly number[]
}

export interface EditOptions {
  items: readonly EditItem[]
  style: EditStyleId
  width: number
  height: number
  /** Null lets the number of pictures decide. */
  seconds: number | null
  music: EditMusic | null
  title: string
  ending: string
  /** Keeps the sound of the clips under the music. */
  keepSound: boolean
  /** Sound effects on the cuts, chosen by the caller. */
  effects?: EditSounds | null
}

/** Sounds that make cuts and titles felt. */
export interface EditSounds {
  /** With the camera's move into a new shot. `peak` is the share of the sound at which it is loudest. */
  move: { asset: AudioAsset; peak: number }
  /** Under the title and the ending. */
  hit: AudioAsset | null
  /** Leads up to the ending. */
  rise: AudioAsset | null
}

const FPS = 30
const SHORTEST_SHOT = 0.4
const LONGEST_SHOT = 6
/** Titles stay at least this long, so they can be read. */
const TITLE_SECONDS = 2.4

export function editSeconds(items: readonly EditItem[], style: EditStyleId): number {
  const { pace } = editStyle(style)
  const total = items.reduce((sum, item) => sum + (item.kind === 'photo' ? pace : clamp(item.asset.durationSeconds, pace, pace * 2.5)), 0)
  return clamp(total, 5, 90)
}

/** Beats over the whole video. A short loop is played again and again, and without a beat an even one is made up. */
function beatGrid(music: EditMusic | null, seconds: number): number[] {
  const length = music ? music.asset.durationSeconds - music.offset : 0
  const beats: number[] = []
  if (music && music.beats.length >= 4) for (let start = 0; start < seconds + 2; start += length) beats.push(...music.beats.filter((beat) => beat < length).map((beat) => start + beat))
  else for (let beat = 0; beat <= seconds + 2; beat += 0.5) beats.push(beat)
  return beats
}

/** The moments between pictures, first 0 and last the end of the video, all on a beat. */
export function planCuts(items: number, pace: number, seconds: number, beats: readonly number[], weigh: (index: number, count: number) => number = () => 1): number[] {
  // Everything is shown at least once and, in a long video, at most three times.
  const shots = clamp(Math.round(seconds / pace), items, Math.max(items, items * 3))
  const shot = clamp(seconds / shots, SHORTEST_SHOT, LONGEST_SHOT)
  const weights = Array.from({ length: shots }, (_, index) => weigh(index, shots))
  const unit = (shot * shots) / weights.reduce((sum, weight) => sum + weight, 0)
  const cuts = [0]
  let wanted = 0
  for (let index = 1; index <= shots; index += 1) {
    const last = cuts[cuts.length - 1]
    const own = weights[index - 1] * unit
    wanted += own
    const near = beats.filter((beat) => beat >= last + SHORTEST_SHOT)
    const beat = near.reduce((best, candidate) => (Math.abs(candidate - wanted) < Math.abs(best - wanted) ? candidate : best), near[0] ?? wanted)
    // Slow music has fewer beats than quick styles need, so some cuts fall in between.
    cuts.push(Math.abs(beat - wanted) <= own * 0.75 ? beat : Math.max(last + SHORTEST_SHOT, wanted))
  }
  return cuts
}

/**
 * How long a shot is held, against the others. Films open on a long look, breathe in and out, and stay
 * with the last picture; quick edits gather speed instead and stop on one.
 */
export function rhythmOf({ group, pace }: Pick<EditStyle, 'group' | 'pace'>): (index: number, count: number) => number {
  if (group === 'cinema' || group === 'elegant' || group === 'moments')
    return (index, count) => (count < 3 ? 1 : index === 0 ? 1.35 : index === count - 1 ? 1.5 : index % 3 === 1 ? 0.84 : index % 3 === 2 ? 1.12 : 0.96)
  if (group === 'action' || pace <= 1.3) return (index, count) => (count < 4 ? 1 : index === count - 1 ? 1.7 : 1.25 - (0.5 * index) / (count - 1))
  return () => 1
}

/** Rushes to the moment, stays with it, and rushes on. */
const RAMP = sanitizeRampPoints([{ at: 0, speed: 2.4 }, { at: 0.2, speed: 1.9 }, { at: 0.36, speed: 0.5 }, { at: 0.7, speed: 0.5 }, { at: 0.86, speed: 1.9 }, { at: 1, speed: 2.4 }])

/** Brings a picture near the others before all get the same look. Never all the way: evening stays evening. */
function balanced(look: PictureAdjust | null, light: PictureAdjust | undefined): PictureAdjust | null {
  if (!light) return look
  const sum = { ...(look ?? NEUTRAL_ADJUST) }
  for (const [name, share] of [['brightness', 0.55], ['contrast', 0.35], ['highlights', 0.6], ['shadows', 0.6], ['warmth', 0.5]] as const) sum[name] += light[name] * share
  return sanitizeAdjust(sum)
}

export function autoEdit(options: EditOptions): Project {
  const { items, music, width, height } = options
  if (items.length === 0) throw new Error('Add at least one photo or video.')
  const style = editStyle(options.style)
  const seconds = options.seconds ?? editSeconds(items, options.style)
  const beats = beatGrid(music, seconds)
  const cuts = planCuts(items.length, style.pace, seconds, beats, rhythmOf(style)).map((cut) => Math.round(cut * FPS))
  const durationFrames = cuts[cuts.length - 1]
  const title = options.title.trim()
  const ending = options.ending.trim()
  const project = createProject({ name: title || 'Auto edit', width, height, fps: FPS, durationFrames, background: '#000000' })
  const canvas = { width, height, fps: FPS }
  const adjust: PictureAdjust | null = LOOKS.find(({ id }) => id === style.look)!.adjust
  const count = cuts.length - 1

  /** A layer of the picture at `position`, showing a later part of a clip each time it returns. */
  const pictureAt = (position: number) => (from: number, to: number): Picture => {
    const item = items[position % items.length]
    if (item.kind === 'photo') return { ...createImageLayer(item.asset, { name: item.asset.name || 'Photo', x: 0, y: 0, width: item.asset.width, height: item.asset.height }), adjust: balanced(adjust, item.light), inFrame: from, outFrame: to, focus: item.focus }
    const length = (to - from) / FPS
    const total = item.asset.durationSeconds
    // Real footage can change its speed with the camera's. Its own sound would go up and down with it, so not when that is kept.
    const ramped = style.stage === 'full' && style.moves[position % style.moves.length] === 'ramp' && !options.keepSound && length >= 0.8 && total >= length * rampProgress({ points: RAMP }, 1)
    const speed = ramped ? rampProgress({ points: RAMP }, 1) : sanitizeSpeed(clamp(total / length, 0.5, 1))
    const uses = Math.ceil((count - (position % items.length)) / items.length)
    const use = Math.floor(position / items.length)
    const skipped = item.moments?.length ? bestParts(item.moments, total, length * speed, Math.max(1, uses))[Math.min(use, uses - 1)] : Math.max(0, total - length * speed) * Math.min(1, (use + 0.5) / uses)
    const layer = createVideoLayer(item.asset, item.asset.name || 'Clip', 0, canvas)
    const look = balanced(adjust, item.light)
    if (ramped) return { ...layer, width: item.asset.width, height: item.asset.height, adjust: look, inFrame: from, outFrame: to, speed: 1, startFrame: from, from: skipped, ramp: { frames: to - from, points: RAMP.map((point) => ({ ...point })) }, smooth: true, muted: true, focus: item.focus }
    return { ...layer, width: item.asset.width, height: item.asset.height, adjust: look, inFrame: from, outFrame: to, speed, startFrame: from - (skipped * FPS) / speed, muted: !options.keepSound, focus: item.focus }
  }
  const shots: Shot[] = cuts.slice(1).map((end, index) => ({
    picture: pictureAt(index),
    // Seen a second time on the same page, a clip stays silent.
    next: (from, to) => {
      const layer = pictureAt(index + 1)(from, to)
      return layer.type === 'video' ? { ...layer, muted: true } : layer
    },
    start: cuts[index],
    end,
  }))
  const layers: Layer[] = [...layOutShots(shots, style, canvas), ...layOutFinish(style, canvas, durationFrames), ...layOutExtras(shots, style, canvas, ending !== '', title || ending)]

  const lengthOf = (count: number) => Math.min(durationFrames, Math.round(count * FPS))
  const together = title !== '' && ending !== '' && durationFrames < lengthOf(TITLE_SECONDS * 2)
  if (title) {
    const until = Math.min(cuts.find((cut) => cut >= lengthOf(TITLE_SECONDS)) ?? durationFrames, together ? Math.floor(durationFrames / 2) : durationFrames)
    const middle = style.place === 'middle'
    if (style.titleBack === 'shade') {
      const shade: Layer = {
        ...createLayer('rectangle', { name: 'Title shade', x: 0, y: middle ? 0 : height * 0.35, width, height: middle ? height : height * 0.65, fill: '#000000' }),
        gradient: { type: 'linear', angle: 90, color: '#000000', startOpacity: middle ? 0.45 : 0, endOpacity: middle ? 0.45 : 0.8 },
        outFrame: until,
      }
      layers.push(upsertKeyframe(upsertKeyframe(shade, 'opacity', Math.max(0, until - 8), 1), 'opacity', until - 1, 0))
    }
    layers.push(...layOutWords(title, 'Title', style, canvas, 0, until, height * (middle ? 0.5 : 0.74)))
  }
  if (ending) {
    const from = together ? Math.floor(durationFrames / 2) : Math.max(0, cuts.findLast((cut) => cut <= durationFrames - lengthOf(TITLE_SECONDS)) ?? 0)
    if (style.titleBack === 'shade') {
      const shade = { ...createLayer('rectangle', { name: 'Ending shade', x: 0, y: 0, width, height, fill: '#000000' }), inFrame: from }
      layers.push(upsertKeyframe(upsertKeyframe(shade, 'opacity', from, 0, 'easeOut'), 'opacity', from + 12, 0.62))
    }
    layers.push(...layOutWords(ending, 'Ending', style, canvas, from, durationFrames, height * 0.5))
  }

  const fades = layOutFades(style, canvas, durationFrames)
  layers.push(...fades)

  const audio: AudioClip[] = []
  if (music) {
    const { asset, offset } = music
    const total = durationFrames / FPS
    const length = asset.durationSeconds - offset
    for (let start = 0; start < total - 0.05; start += length) {
      const duration = Math.min(length, total - start)
      const last = start + duration >= total - 0.05
      audio.push({ ...createAudioClip(asset, start * FPS), offset, duration, volume: options.keepSound ? 0.45 : 1, fadeOut: last ? Math.min(fades.length > 0 ? 2 : 1.2, duration / 2) : 0 })
    }
  }

  const sounds: AudioAsset[] = []
  if (options.effects) {
    const { move, hit, rise } = options.effects
    const play = (asset: AudioAsset, from: number, volume: number) => {
      // Begins before the video does: the first part is left out.
      const offset = Math.max(0, -from)
      const start = Math.max(0, from)
      const duration = Math.min(asset.durationSeconds - offset, durationFrames / FPS - start)
      if (duration < 0.1) return
      audio.push({ ...createAudioClip(asset, start * FPS), offset, duration, volume, fadeOut: Math.min(0.08, duration / 2) })
      sounds.push(asset)
    }
    const ends = ending ? (cuts.findLast((cut) => cut <= durationFrames - lengthOf(TITLE_SECONDS)) ?? 0) / FPS : null
    if (hit && title) play(hit, 0, 0.42)
    // Not on every cut, and never two at once: an effect that is always there is noise.
    const apart = Math.max(2.2, move.asset.durationSeconds + 0.4)
    let last = title ? 0 : -apart
    for (const cut of cuts.slice(1, -1).map((frame) => frame / FPS)) {
      if (cut - last < apart || (ends !== null && Math.abs(cut - ends) < 0.1)) continue
      play(move.asset, cut - move.asset.durationSeconds * move.peak, 0.3)
      last = cut
    }
    if (ends !== null && ends > 0) {
      if (rise && ends > rise.durationSeconds + 1) play(rise, ends - rise.durationSeconds, 0.22)
      if (hit) play(hit, ends, 0.42)
    }
  }

  const unique = <T extends { id: string }>(assets: T[]) => [...new Map(assets.map((asset) => [asset.id, asset])).values()]
  return {
    ...project,
    assets: unique([...items.flatMap((item) => (item.kind === 'photo' ? [item.asset] : [])), ...propAssetsOf(layers)]),
    videoAssets: unique(items.flatMap((item) => (item.kind === 'video' ? [item.asset] : []))),
    audioAssets: unique([...(music ? [music.asset] : []), ...sounds]),
    scenes: [
      {
        ...project.scenes[0],
        layers: layers.map((layer, zIndex) => withoutFocus({ ...layer, zIndex })),
        audio,
        markers: music ? [...new Set(beats.map((beat) => Math.round(beat * FPS)))].filter((frame) => frame < durationFrames) : [],
      },
    ],
  }
}

/** Where the liveliest `seconds` of a song begin, so a long quiet opening isn't used. */
export function liveliestStart(samples: Float32Array, sampleRate: number, seconds: number): number {
  const total = samples.length / sampleRate
  if (total <= seconds + 1) return 0
  const levels = Array.from({ length: Math.floor(total) }, (_, second) => {
    let sum = 0
    // Every eighth sample is plenty to compare loudness.
    for (let i = second * sampleRate; i < (second + 1) * sampleRate; i += 8) sum += samples[i] * samples[i]
    return Math.sqrt(sum)
  })
  const span = Math.max(1, Math.round(seconds))
  const loudness = Array.from({ length: Math.max(1, levels.length - span + 1) }, (_, start) => levels.slice(start, start + span).reduce((sum, level) => sum + level, 0))
  const best = Math.max(...loudness)
  return loudness.findIndex((level) => level >= best * 0.92)
}
