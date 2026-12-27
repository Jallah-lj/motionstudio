import { clipEndFrame } from '../engine/audio-operations'
import { fillCanvas } from '../engine/canvas-cover'
import { addLayer, removeLayers, updateLayer } from '../engine/layer-operations'
import { closeBrokenJoins, createLayerTransition, layerEnd, LAYER_TRANSITIONS, neighbourOf, setLayerTransition } from '../engine/layer-transitions'
import { createLayer } from '../engine/project-factory'
import { closeGaps, cutOut, isClip, moveInTime, retimeLayer, rippleDelete, rippleTrim } from '../engine/ripple-operations'
import { LIMITS } from '../engine/types'
import type { Layer, Scene } from '../engine/types'
import type { Edit } from './contract'
import type { Scope } from './edits'

/** The assistant can point at this many items. */
export const MOST_ITEMS = 40

const LETTERS = { video: 'v', image: 'p', text: 't' } as Record<string, string>
const letter = (layer: Layer) => LETTERS[layer.type] ?? 's'

/** Short names such as v1 for everything in the scene, in the order it appears. Real names never leave the device. */
export function labels(scene: Scene): Map<string, string> {
  const counts: Record<string, number> = {}
  const named = new Map<string, string>()
  const next = (kind: string, id: string) => named.set(kind + (counts[kind] = (counts[kind] ?? 0) + 1), id)
  for (const layer of [...scene.layers].sort((a, b) => a.inFrame - b.inFrame || a.zIndex - b.zIndex)) next(letter(layer), layer.id)
  for (const clip of [...scene.audio].sort((a, b) => a.startFrame - b.startFrame)) next('a', clip.id)
  return named
}

const GROUPS: Record<string, (layer: Layer) => boolean> = {
  videos: (layer) => layer.type === 'video',
  pictures: (layer) => layer.type === 'image',
  titles: (layer) => layer.type === 'text',
  all: () => true,
}

/** What an edit is about: its own target, or else the selection. */
export function scopeFor(scope: Scope, { target }: Pick<Edit, 'target'>, made: string | null = null): Scope {
  if (!target) return scope
  if (target === 'new') return { ...scope, ids: made ? [made] : [], audio: null }
  if (GROUPS[target]) return { ...scope, ids: scope.scene.layers.filter(GROUPS[target]).map(({ id }) => id), audio: null }
  const id = labels(scope.scene).get(target)
  return id && target.startsWith('a') ? { ...scope, ids: [], audio: id } : { ...scope, ids: id ? [id] : [], audio: null }
}

const KINDS: readonly [RegExp, (label: string) => boolean][] = [
  [/\b(?:titles?|text|heading|words?|wording|letters|captions?)\b/i, (label) => label.startsWith('t')],
  [/\b(?:music|song|audio|sound ?track)\b/i, (label) => label.startsWith('a')],
  [/\b(?:videos?|clips?|footage|recording)\b/i, (label) => label.startsWith('v')],
  [/\b(?:photos?|images?)\b/i, (label) => label.startsWith('p')],
]

/**
 * What someone means when nothing fitting is selected: the kind of thing they
 * named, or else whatever is on screen now. A beginner shouldn't have to select first.
 */
export function meant(scope: Scope, words: string): string | undefined {
  const { scene, frame } = scope
  const free = [...labels(scene)].filter(([, id]) => {
    const layer = scene.layers.find((item) => item.id === id)
    return !layer || (layer.visible && !layer.locked)
  })
  const named = KINDS.find(([word, fits]) => word.test(words) && free.some(([label]) => fits(label)))?.[1]
  const chosen = free.filter(([, id]) => scope.ids.includes(id) || scope.audio === id)
  if (scope.ids.length || scope.audio) {
    // A video has its own sound, so "the music" only means something else when there is a sound track.
    if (!named || chosen.some(([label]) => named(label))) return
  }
  const fits = named ? free.filter(([label]) => named(label)) : free.filter(([label]) => !label.startsWith('a'))
  const onScreen = fits.filter(([, id]) => scene.layers.some((layer) => layer.id === id && layer.inFrame <= frame && layerEnd(layer, scene.durationFrames) > frame))
  const pool = onScreen.length ? onScreen : fits
  const order = 'vpts'
  return [...pool].sort(([a], [b]) => order.indexOf(a[0]) - order.indexOf(b[0]))[0]?.[0]
}

/** These work on the whole scene, or bring their own target. */
const WHOLE = new Set<Edit['action']>(['title', 'background', 'closeGaps', 'transition', 'cut'])
export const aim = (edits: Edit[], target: string | undefined): Edit[] =>
  target ? edits.map((edit) => (edit.target || WHOLE.has(edit.action) ? edit : { ...edit, target })) : edits

/** A part to cut is a time in the film, so it is the clip playing then that loses it. */
export function clipsAt(scope: Scope, edit: Edit): string[] {
  const range = stretch(edit.value)
  const { project, scene } = scope
  if (!range) return []
  const inside = (layer: Layer) => layer.inFrame < range.to * project.fps && layerEnd(layer, scene.durationFrames) > range.from * project.fps
  const named = usable(scopeFor(scope, edit)).filter(inside)
  return (named.length ? named : scene.layers.filter((layer) => layer.visible && !layer.locked && isClip(layer, project) && inside(layer))).map(({ id }) => id)
}

export function targetName(scope: Scope, { target }: Pick<Edit, 'target'>): string {
  if (!target) return ''
  if (target === 'new') return 'New title'
  if (GROUPS[target]) return { videos: 'All videos', pictures: 'All pictures', titles: 'All titles', all: 'Everything' }[target] ?? ''
  const id = labels(scope.scene).get(target)
  // Its name already stands at the top of the panel.
  if (id && (scope.audio === id || (scope.ids.length === 1 && scope.ids[0] === id))) return ''
  return [...scope.scene.layers, ...scope.scene.audio].find((item) => item.id === id)?.name ?? ''
}

const seconds = (value: string) => (/^\d{1,5}(\.\d{1,3})?$/.test(value) ? Number(value) : NaN)

/** "2-4.5" as seconds. */
export function stretch(value: string): { from: number; to: number } | null {
  const match = value.match(/^(\d{1,5}(?:\.\d{1,3})?)\s*[-–]\s*(\d{1,5}(?:\.\d{1,3})?)$/)
  const [from, to] = match ? [Number(match[1]), Number(match[2])] : [0, 0]
  return to > from ? { from, to } : null
}

const TIMED = new Set<Edit['action']>(['cut', 'trimStart', 'trimEnd', 'remove', 'speed'])
export const isTimed = (edit: Edit) => TIMED.has(edit.action)

const usable = (scope: Scope) => scope.scene.layers.filter((layer) => scope.ids.includes(layer.id) && !layer.locked && layer.visible)

/** The frame of the original scene where an edit does its work. */
export function placeOf(scope: Scope, edit: Edit): number {
  const own = scopeFor(scope, edit)
  const { fps } = scope.project
  if (edit.action === 'cut') return Math.round((stretch(edit.value)?.from ?? 0) * fps)
  const sound = scope.scene.audio.find(({ id }) => id === own.audio)
  if (sound) return sound.startFrame
  const layers = usable(own)
  if (!layers.length) return 0
  if (edit.action === 'trimEnd') return Math.max(...layers.map((layer) => layerEnd(layer, scope.scene.durationFrames)))
  return Math.min(...layers.map(({ inFrame }) => inFrame))
}

/** Edits that change when things happen. Called from the end of the scene to its start, so earlier times stay true. */
export function changeTime(scope: Scope, edit: Edit): Scene {
  const { project, scene } = scope
  const { fps } = project
  const own = scopeFor(scope, edit)
  if (edit.action === 'remove' && own.audio) return { ...scene, audio: scene.audio.filter(({ id }) => id !== own.audio) }
  const layers = usable(own).sort((a, b) => b.inFrame - a.inFrame)
  let next = scene
  for (const { id } of layers) {
    const layer = next.layers.find((candidate) => candidate.id === id)
    if (!layer) continue
    const length = layerEnd(layer, next.durationFrames) - layer.inFrame
    switch (edit.action) {
      case 'cut': {
        const range = stretch(edit.value)
        if (range && (layer.type === 'video' || isClip(layer, project))) next = cutOut(next, id, [{ from: range.from * fps, to: range.to * fps }], project)
        break
      }
      case 'trimStart':
      case 'trimEnd': {
        const frames = Math.round(seconds(edit.value) * fps)
        // Never the whole clip: that would be a removal nobody asked for.
        if (frames >= 1 && frames < length) next = rippleTrim(next, id, edit.action === 'trimStart' ? 'start' : 'end', edit.action === 'trimStart' ? frames : -frames, project)
        break
      }
      case 'remove':
        next = isClip(layer, project) ? rippleDelete(next, [id], project) : { ...next, layers: closeBrokenJoins(next.layers, removeLayers(next.layers, [id])) }
        break
      case 'speed': {
        const speed = seconds(edit.value)
        if (layer.type === 'video' && speed >= LIMITS.minSpeed && speed <= LIMITS.maxSpeed) next = retimeLayer(next, id, (current) => updateLayer([current], id, { speed })[0], true)
        break
      }
    }
  }
  return next
}

/** Blends one clip into the one before it, or every clip when none is named. */
export function blendClips(scope: Scope, edit: Edit): Scene {
  const { project, scene } = scope
  const kind = LAYER_TRANSITIONS.find(({ id }) => id === edit.value)?.id
  if (!kind) return scene
  const stage = { width: project.width, height: project.height, fps: project.fps, durationFrames: scene.durationFrames }
  const chosen = edit.target && edit.target !== 'videos' && edit.target !== 'all' ? usable(scopeFor(scope, edit)) : scene.layers.filter((layer) => layer.visible && !layer.locked && isClip(layer, project))
  let layers = scene.layers
  for (const { id } of [...chosen].sort((a, b) => a.inFrame - b.inFrame)) {
    const layer = layers.find((candidate) => candidate.id === id)
    if (layer && neighbourOf(layers, layer, 'enter', project.fps)) layers = setLayerTransition(layers, id, 'enter', createLayerTransition(kind, 'enter', stage, true), stage)
  }
  return layers === scene.layers ? scene : { ...scene, layers }
}

/** A title in the lower part of the picture, white with a shadow where it lies on photos or videos. */
export function addTitle({ project, scene, frame }: Scope, words: string, id: string): Scene {
  if (scene.layers.length >= LIMITS.layersPerScene) return scene
  const { width, height, fps } = project
  const overPicture = scene.layers.some((layer) => layer.visible && (layer.type === 'video' || layer.type === 'image'))
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(scene.background.slice(at, at + 2), 16))
  const light = !overPicture && r * 0.3 + g * 0.59 + b * 0.11 > 140
  const longest = Math.max(...words.split('\n').map((line) => line.length))
  const fontSize = Math.round(Math.min(width, height) * (longest > 40 ? 0.055 : longest > 18 ? 0.075 : 0.1))
  const lines = Math.ceil((longest * fontSize * 0.55) / (width * 0.84)) + words.split('\n').length - 1
  const box = { width: Math.round(width * 0.84), height: Math.round(lines * fontSize * 1.2) }
  const made = createLayer('text', {
    name: words.replace(/\s+/g, ' ').slice(0, 30), x: Math.round(width * 0.08), y: Math.round(height * 0.5 - box.height / 2), ...box, fill: light ? '#171717' : '#ffffff',
  })
  if (made.type !== 'text') return scene
  const inFrame = Math.min(frame, Math.max(0, scene.durationFrames - fps))
  const shadow = overPicture ? { color: '#000000', blur: Math.round(fontSize * 0.3), offsetX: 0, offsetY: Math.round(fontSize * 0.05)} : made.shadow
  return { ...scene, layers: addLayer(scene.layers, { ...made, id, text: words, fontSize, fontStyle: 'bold', align: 'center', shadow, inFrame, outFrame: Math.min(scene.durationFrames, inFrame + 3 * fps) }) }
}

/** When a title, sticker or small picture is seen. Clips of the film keep their place. */
export function setTiming(scope: Scope, edit: Edit): Scene {
  const { project, scene } = scope
  const range = stretch(edit.value)
  if (!range) return scene
  const from = Math.round(range.from * project.fps)
  const to = Math.min(scene.durationFrames, Math.round(range.to * project.fps))
  if (to <= from) return scene
  const ids = new Set(usable(scopeFor(scope, edit, scope.ids[0])).filter((layer) => !isClip(layer, project)).map(({ id }) => id))
  return ids.size ? { ...scene, layers: scene.layers.map((layer) => (ids.has(layer.id) ? { ...moveInTime(layer, from - layer.inFrame), inFrame: from, outFrame: to } : layer)) } : scene
}

export function fillFrame(scope: Scope, edit: Edit): Scene {
  const layers = usable(scopeFor(scope, edit)).filter((layer) => layer.type === 'image' || layer.type === 'video')
  return layers.reduce((next, layer) => ({ ...next, layers: updateLayer(next.layers, layer.id, fillCanvas(layer, scope.project)) }), scope.scene)
}

/** "out 2" lets a sound fade away over two seconds. */
export function fadeSound(scope: Scope, edit: Edit): Scene {
  const own = scopeFor(scope, edit)
  const match = edit.value.match(/^(in|out) (\d{1,2}(?:\.\d{1,2})?)$/)
  if (!match || !own.audio) return scope.scene
  return { ...scope.scene, audio: scope.scene.audio.map((clip) => {
    if (clip.id !== own.audio) return clip
    const length = Math.min(Number(match[2]), clip.duration / 2)
    return match[1] === 'in' ? { ...clip, fadeIn: length } : { ...clip, fadeOut: length }
  }) }
}

export const closeAll = ({ project, scene }: Scope): Scene => closeGaps(scene, project)

/** Where the preview should stop and start, so the change is seen as it happens. */
export function moment(scope: Scope, used: readonly Edit[], draft: Scene): { start: number; still: number } | null {
  const last = draft.durationFrames - 1
  const added = draft.layers.find((layer) => !scope.scene.layers.some(({ id }) => id === layer.id) && layer.type === 'text')
  if (used.some(({ action }) => action === 'title') && added) return { start: Math.min(last, added.inFrame), still: Math.min(last, added.inFrame + scope.project.fps) }
  const timed = used.filter((edit) => isTimed(edit) || edit.action === 'transition')
  if (timed.length) {
    const blend = draft.layers.filter((layer) => layer.enter?.overlap).map(({ inFrame }) => inFrame)
    const at = Math.min(last, timed.every(({ action }) => action === 'transition') && blend.length ? Math.min(...blend) : Math.min(...timed.map((edit) => placeOf(scope, edit))))
    return { start: Math.max(0, at - scope.project.fps), still: at }
  }
  const sound = used.map((edit) => scope.scene.audio.find(({ id }) => edit.target && id === scopeFor(scope, edit).audio)).find(Boolean)
  if (sound) {
    const out = used.some(({ action, value }) => action === 'soundFade' && value.startsWith('out'))
    const start = Math.max(0, out ? clipEndFrame(sound, scope.project.fps) - 4 * scope.project.fps : sound.startFrame)
    return { start: Math.min(last, start), still: Math.min(last, start) }
  }
  return null
}

