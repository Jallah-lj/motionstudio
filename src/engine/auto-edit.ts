import { createId } from '../utils/id'
import { clamp } from '../utils/math'
import { upsertKeyframe } from './animation'
import { createAudioClip } from './audio-operations'
import { LOOKS, sanitizeSpeed } from './layer-looks'
import { createImageLayer, createLayer, createProject, createVideoLayer } from './project-factory'
import { backdropOf } from './resize'
import { createTransition } from './transitions'
import { LIMITS } from './types'
import type { AudioAsset, AudioClip, ImageAsset, ImageLayer, Layer, PictureAdjust, Project, TextLayer, VideoAsset, VideoLayer } from './types'

/**
 * Makes a finished video out of photos, clips and a song. The cuts fall on the
 * beat, and the result is made of ordinary layers, so all of it can be changed.
 */

export type EditItem = { kind: 'photo'; asset: ImageAsset } | { kind: 'video'; asset: VideoAsset }

export interface EditMusic {
  asset: AudioAsset
  /** Seconds skipped at the start of the song. */
  offset: number
  /** Beats in seconds, counted from `offset`. Empty when there is no steady beat. */
  beats: readonly number[]
}

interface EditStyle {
  id: string
  name: string
  hint: string
  look: (typeof LOOKS)[number]['id']
  /** Seconds a picture is usually shown. */
  pace: number
  cut: 'hard' | 'fade' | 'punch'
  /** A white flash on every so many cuts; 0 for none. */
  flashEvery: number
  font: string
  fontStyle: TextLayer['fontStyle']
  textColor: string
}

export const EDIT_STYLES = [
  { id: 'celebration', name: 'Celebration', hint: 'Warm gold, flashes on the beat', look: 'gold', pace: 1.6, cut: 'punch', flashEvery: 4, font: 'Georgia, Times New Roman, serif', fontStyle: 'bold', textColor: '#ffe3a1' },
  { id: 'cinematic', name: 'Cinematic', hint: 'Slow, soft blends, film colours', look: 'cinematic', pace: 3, cut: 'fade', flashEvery: 0, font: 'Garamond, EB Garamond, Georgia, serif', fontStyle: 'normal', textColor: '#ffffff' },
  { id: 'energetic', name: 'Energetic', hint: 'Quick cuts, bright colours', look: 'vivid', pace: 0.8, cut: 'punch', flashEvery: 6, font: 'Impact, Haettenschweiler, sans-serif', fontStyle: 'normal', textColor: '#ffffff' },
  { id: 'clean', name: 'Clean', hint: 'Calm and natural, for business', look: 'none', pace: 2.2, cut: 'hard', flashEvery: 0, font: 'Inter, Segoe UI, sans-serif', fontStyle: 'bold', textColor: '#ffffff' },
] as const satisfies readonly EditStyle[]
export type EditStyleId = (typeof EDIT_STYLES)[number]['id']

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
}

const FPS = 30
const SHORTEST_SHOT = 0.4
const LONGEST_SHOT = 6
/** Titles stay at least this long, so they can be read. */
const TITLE_SECONDS = 2.4

export function editSeconds(items: readonly EditItem[], style: EditStyleId): number {
  const { pace } = EDIT_STYLES.find(({ id }) => id === style)!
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
export function planCuts(items: number, pace: number, seconds: number, beats: readonly number[]): number[] {
  // Everything is shown at least once and, in a long video, at most three times.
  const shots = clamp(Math.round(seconds / pace), items, Math.max(items, items * 3))
  const shot = clamp(seconds / shots, SHORTEST_SHOT, LONGEST_SHOT)
  const cuts = [0]
  for (let index = 1; index <= shots; index += 1) {
    const last = cuts[cuts.length - 1]
    const wanted = index * shot
    const near = beats.filter((beat) => beat >= last + SHORTEST_SHOT)
    const beat = near.reduce((best, candidate) => (Math.abs(candidate - wanted) < Math.abs(best - wanted) ? candidate : best), near[0] ?? wanted)
    // Slow music has fewer beats than quick styles need, so some cuts fall in between.
    cuts.push(Math.abs(beat - wanted) <= shot * 0.75 ? beat : Math.max(last + SHORTEST_SHOT, wanted))
  }
  return cuts
}

type Picture = ImageLayer | VideoLayer

function pictureLayer(item: EditItem, canvas: Pick<Project, 'width' | 'height' | 'fps'>): { layer: Picture; whole: boolean } {
  const { asset } = item
  const shape = asset.width / asset.height / (canvas.width / canvas.height)
  // Filling the canvas would hide too much of it: show it whole, on a blurred copy.
  const whole = shape > 1.6 || shape < 0.6
  const scale = whole ? Math.min(canvas.width / asset.width, canvas.height / asset.height) : Math.max(canvas.width / asset.width, canvas.height / asset.height)
  const width = asset.width * scale
  const height = asset.height * scale
  // Faces are usually above the middle.
  const box = { x: (canvas.width - width) / 2, y: (canvas.height - height) * (whole ? 0.5 : 0.4), width, height }
  const layer = item.kind === 'photo' ? createImageLayer(item.asset, { name: asset.name || 'Photo', ...box }) : { ...createVideoLayer(item.asset, asset.name || 'Clip', 0, canvas), ...box }
  return { layer, whole }
}

function filling(layer: Picture, canvas: Pick<Project, 'width' | 'height'>): Picture {
  const scale = Math.max(canvas.width / layer.width, canvas.height / layer.height)
  const width = layer.width * scale
  const height = layer.height * scale
  return { ...layer, x: (canvas.width - width) / 2, y: (canvas.height - height) / 2, width, height }
}

function words(content: string, style: EditStyle, canvas: Pick<Project, 'width' | 'height'>, name: string, from: number, to: number, y: number): TextLayer {
  const short = Math.min(canvas.width, canvas.height)
  const width = canvas.width * 0.86
  // Long titles get smaller letters rather than many lines.
  const longest = Math.max(...content.split(/\s+/).map((word) => word.length))
  // The longest word has to fit on a line, or it would be broken in two. Wide letters take about 0.68 of their size.
  const fontSize = Math.round(Math.min(clamp((width * 2.6) / Math.max(8, content.length), short * 0.055, short * 0.13), width / (longest * 0.68)))
  const height = Math.ceil(Math.ceil((content.length * fontSize * 0.55) / width) * fontSize * 1.2)
  const base = createLayer('text', { name, x: (canvas.width - width) / 2, y: y - height / 2, width, height, fill: style.textColor }) as TextLayer
  let layer: TextLayer = { ...base, text: content.slice(0, LIMITS.textLength), fontSize, fontFamily: style.font, fontStyle: style.fontStyle, align: 'center', inFrame: from, outFrame: to, shadow: { color: '#000000', blur: fontSize * 0.2, offsetX: 0, offsetY: fontSize * 0.04 } }
  const enter = Math.min(14, Math.floor((to - from) / 3))
  layer = upsertKeyframe(layer, 'y', from, layer.y + fontSize * 0.5, 'easeOut')
  layer = upsertKeyframe(layer, 'y', from + enter, layer.y)
  for (const [frame, opacity] of [[from, 0], [from + enter, 1], [to - 1 - Math.floor(enter / 2), 1], [to - 1, 0]]) layer = upsertKeyframe(layer, 'opacity', frame, opacity)
  return layer
}

export function autoEdit(options: EditOptions): Project {
  const { items, music, width, height } = options
  if (items.length === 0) throw new Error('Add at least one photo or video.')
  const style: EditStyle = EDIT_STYLES.find(({ id }) => id === options.style)!
  const seconds = options.seconds ?? editSeconds(items, options.style)
  const beats = beatGrid(music, seconds)
  const cuts = planCuts(items.length, style.pace, seconds, beats).map((cut) => Math.round(cut * FPS))
  const durationFrames = cuts[cuts.length - 1]
  const title = options.title.trim()
  const ending = options.ending.trim()
  const project = createProject({ name: title || 'Auto edit', width, height, fps: FPS, durationFrames, background: '#000000' })
  const canvas = { width, height, fps: FPS }
  const adjust: PictureAdjust | null = LOOKS.find(({ id }) => id === style.look)!.adjust
  const layers: Layer[] = []
  const shots = cuts.length - 1
  const blend = style.cut === 'fade' ? 12 : 0

  for (let index = 0; index < shots; index += 1) {
    const item = items[index % items.length]
    const from = index === 0 ? 0 : cuts[index] - blend
    const to = cuts[index + 1]
    const { layer, whole } = pictureLayer(item, canvas)
    let shot: Picture = { ...layer, id: createId(), adjust, inFrame: from, outFrame: to }
    if (shot.type === 'video' && item.kind === 'video') {
      const length = (to - from) / FPS
      const total = item.asset.durationSeconds
      const speed = sanitizeSpeed(clamp(total / length, 0.5, 1))
      const uses = Math.ceil((shots - (index % items.length)) / items.length)
      // Each time the clip returns, a later part of it is shown.
      const skipped = Math.max(0, total - length * speed) * ((Math.floor(index / items.length) + 0.5) / uses)
      shot = { ...shot, speed, startFrame: from - (skipped * FPS) / speed, muted: !options.keepSound }
    }
    const zoomIn = index % 2 === 0
    const most = whole ? 1.04 : 1.1
    if (style.cut === 'punch') {
      const settle = Math.min(from + 7, to - 1)
      shot = upsertKeyframe(shot, 'scale', from, whole ? 1.06 : 1.16, 'easeOut')
      shot = upsertKeyframe(shot, 'scale', settle, 1)
      shot = upsertKeyframe(shot, 'scale', to - 1 > settle ? to - 1 : settle + 1, whole ? 1.02 : 1.06)
    } else {
      shot = upsertKeyframe(shot, 'scale', from, zoomIn ? 1 : most)
      shot = upsertKeyframe(shot, 'scale', to, zoomIn ? most : 1)
    }
    const stack: Picture[] = whole ? [filling({ ...backdropOf(shot), animation: { tracks: {} } }, canvas), shot] : [shot]
    for (const part of stack) {
      layers.push(blend > 0 && index > 0 ? upsertKeyframe(upsertKeyframe(part, 'opacity', from, 0, 'easeInOut'), 'opacity', cuts[index], 1) : part)
    }
  }

  const context = { fps: FPS, durationFrames, width, height }
  const lengthOf = (count: number) => Math.min(durationFrames, Math.round(count * FPS))
  if (style.flashEvery > 0) for (let index = style.flashEvery; index < shots; index += style.flashEvery) layers.push(...createTransition('flashWhite', { ...context, frame: cuts[index] }))
  const together = title !== '' && ending !== '' && durationFrames < lengthOf(TITLE_SECONDS * 2)
  if (title) {
    const until = Math.min(cuts.find((cut) => cut >= lengthOf(TITLE_SECONDS)) ?? durationFrames, together ? Math.floor(durationFrames / 2) : durationFrames)
    layers.push({
      ...createLayer('rectangle', { name: 'Title shade', x: 0, y: height * 0.45, width, height: height * 0.55, fill: '#000000' }),
      gradient: { type: 'linear', angle: 90, color: '#000000', startOpacity: 0, endOpacity: 0.75 },
      outFrame: until,
    })
    layers.push(words(title, style, canvas, 'Title', 0, until, height * 0.76))
  }
  if (ending) {
    const from = together ? Math.floor(durationFrames / 2) : Math.max(0, cuts.findLast((cut) => cut <= durationFrames - lengthOf(TITLE_SECONDS)) ?? 0)
    const shade = { ...createLayer('rectangle', { name: 'Ending shade', x: 0, y: 0, width, height, fill: '#000000' }), inFrame: from }
    layers.push(upsertKeyframe(upsertKeyframe(shade, 'opacity', from, 0, 'easeOut'), 'opacity', from + 12, 0.6))
    layers.push(words(ending, style, canvas, 'Ending', from, durationFrames, height * 0.5))
  }

  const audio: AudioClip[] = []
  if (music) {
    const { asset, offset } = music
    const total = durationFrames / FPS
    const length = asset.durationSeconds - offset
    for (let start = 0; start < total - 0.05; start += length) {
      const duration = Math.min(length, total - start)
      const last = start + duration >= total - 0.05
      audio.push({ ...createAudioClip(asset, start * FPS), offset, duration, volume: options.keepSound ? 0.45 : 1, fadeOut: last ? Math.min(1.2, duration / 2) : 0 })
    }
  }

  const unique = <T extends { id: string }>(assets: T[]) => [...new Map(assets.map((asset) => [asset.id, asset])).values()]
  return {
    ...project,
    assets: unique(items.flatMap((item) => (item.kind === 'photo' ? [item.asset] : []))),
    videoAssets: unique(items.flatMap((item) => (item.kind === 'video' ? [item.asset] : []))),
    audioAssets: music ? [music.asset] : [],
    scenes: [
      {
        ...project.scenes[0],
        layers: layers.map((layer, zIndex) => ({ ...layer, zIndex })),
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
