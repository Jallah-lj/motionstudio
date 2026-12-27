import { resolveLayerAtFrame } from '../engine/animation'
import { layerBounds } from '../engine/geometry'
import { applyAnimatedPatch } from '../engine/keyframe-operations'
import { LOOKS } from '../engine/layer-looks'
import { applyPreset, PRESETS } from '../engine/presets'
import type { Layer, LayerPatch, Project, Scene } from '../engine/types'
import { gapsBetweenClips, isClip } from '../engine/ripple-operations'
import { layerEnd, LAYER_TRANSITIONS } from '../engine/layer-transitions'
import { clipEndFrame } from '../engine/audio-operations'
import { createId } from '../utils/id'
import { splitVideo } from './split'
import { addTitle, blendClips, changeTime, clipsAt, closeAll, fadeSound, fillFrame, isTimed, labels, MOST_ITEMS, placeOf, scopeFor, setTiming, stretch, targetName } from './timeline'
import type { Edit, RequestData } from './contract'

export interface Scope {
  project: Project
  scene: Scene
  frame: number
  ids: string[]
  audio: string | null
}

/** Prefer the current view, but skip the invisible first frame of an entrance. */
export function previewFrame(layer: Layer, scope: Pick<Scope, 'project' | 'scene' | 'frame'>) {
  const { project, scene, frame } = scope
  const start = layer.inFrame
  const end = Math.min(layer.outFrame ?? scene.durationFrames, scene.durationFrames)
  const current = frame >= start && frame < end ? frame : start
  const shown = resolveLayerAtFrame(layer, current)
  if (shown.opacity > 0.15 && shown.reveal > 0.15 && shown.scale > 0.1 && current !== start) return current
  const middle = start + Math.floor((end - start) / 2)
  const sample = Math.min(start + project.fps, middle)
  for (const at of [sample, middle]) {
    const state = resolveLayerAtFrame(layer, at)
    if (state.opacity > 0.15 && state.reveal > 0.15 && state.scale > 0.1) return at
  }
  return current
}

const round = (value: number) => Math.round(value * 100) / 100

/** Everything on the timeline by label, with times but without names, words or pictures. */
function itemsFor({ project, scene, ids, audio }: Scope): NonNullable<RequestData['context']['items']> {
  const { fps } = project
  type Item = NonNullable<RequestData['context']['items']>[number]
  const items = [...labels(scene)].flatMap(([label, id]): Item[] => {
    const layer = scene.layers.find((item) => item.id === id)
    if (layer) return [{
      id: label, start: round(layer.inFrame / fps), end: round(layerEnd(layer, scene.durationFrames) / fps),
      selected: ids.includes(id) || undefined, locked: layer.locked || undefined, hidden: !layer.visible || undefined, clip: isClip(layer, project) || undefined,
      ...(layer.type === 'text' && { size: layer.fontSize, colour: layer.fill.slice(0, 9) }),
      ...(layer.type === 'video' && { speed: layer.speed, volume: layer.muted ? 0 : layer.volume, sound: project.videoAssets.some((asset) => asset.id === layer.assetId && asset.hasSound) }),
    }]
    const clip = scene.audio.find((item) => item.id === id)
    return clip ? [{ id: label, start: round(clip.startFrame / fps), end: round(clipEndFrame(clip, fps) / fps), selected: audio === id || undefined, volume: clip.muted ? 0 : clip.volume }] : []
  })
  // In a long film the selection and the clips matter most.
  const weight = (item: Item) => (item.selected ? 0 : item.clip ? 1 : 2)
  return [...items].sort((a, b) => weight(a) - weight(b)).slice(0, MOST_ITEMS).sort((a, b) => a.start - b.start)
}

export function contextFor(scope: Scope, includeText = false): RequestData['context'] {
  const { project, scene, frame, ids, audio } = scope
  const clip = scene.audio.find(item => item.id === audio)
  const single = ids.length === 1 && scene.layers.find(layer => layer.id === ids[0])
  return {
    width: project.width, height: project.height, fps: project.fps, frame, frames: scene.durationFrames,
    background: scene.background,
    wording: includeText && single && single.type === 'text' && !single.captions ? single.text.slice(0, 500) : undefined,
    items: itemsFor(scope), playhead: round(frame / project.fps), gaps: gapsBetweenClips(scene, project).length,
    layers: scene.layers.length, audio: scene.audio.length,
    selected: clip ? [{ type: 'audio', locked: false, volume: clip.volume }] :
      scene.layers.filter(layer => ids.includes(layer.id)).map(layer => ({
        durationFrames: layer.type === 'video' ? Math.max(1, Math.min(layer.outFrame ?? scene.durationFrames, scene.durationFrames) - layer.inFrame) : undefined,
        visible: layer.visible, animated: Object.values(layer.animation.tracks).some(keys => keys.length > 0),
        fill: layer.type === 'image' || layer.type === 'video' ? undefined : layer.fill,
        type: layer.type, locked: layer.locked, opacity: resolveLayerAtFrame(layer, frame).opacity,
        size: layer.type === 'text' ? layer.fontSize : undefined,
        volume: layer.type === 'video' ? layer.volume : undefined,
      })),
  }
}

const fonts = { serif: 'Georgia, Times New Roman, serif', modern: 'Inter, Segoe UI, sans-serif', display: 'Impact, Haettenschweiler, sans-serif' }
const styles = ['normal', 'bold', 'italic', 'italic bold'] as const
const colour = (v: string) => /^#[a-f\d]{6}$/i.test(v)
const percent = (v: string, max: number) => /^\d{1,3}$/.test(v) && Number(v) <= max

function change(layer: Layer, { action, value }: Edit, { project, scene, frame }: Scope): Layer {
  const at = Math.max(layer.inFrame, Math.min(frame, (layer.outFrame ?? scene.durationFrames) - 1))
  const patch = (changes: LayerPatch) => applyAnimatedPatch(layer, changes, at)
  const media = layer.type === 'video' || layer.type === 'image'
  switch (action) {
    case 'text':
      if (layer.type === 'text' && !layer.captions && value.length <= 500) return patch({ text: value })
      break
    case 'font':
      if (layer.type === 'text' && Object.hasOwn(fonts, value)) return patch({ fontFamily: fonts[value as keyof typeof fonts] })
      break
    case 'style': {
      const fontStyle = styles.find(s => s === value)
      if (layer.type === 'text' && fontStyle) return patch({ fontStyle })
      break
    }
    case 'size':
      if (layer.type === 'text') {
        const size = value === 'larger' ? Math.ceil(layer.fontSize * 1.15) : value === 'smaller' ? Math.floor(layer.fontSize * 0.85) : Number(value)
        if (Number.isInteger(size) && size > 0 && size <= 1000) return patch({ fontSize: size })
      }
      break
    case 'colour':
      if (!media && colour(value)) return patch({ fill: value, gradient: null })
      break
    case 'opacity':
      if (percent(value, 100)) return patch({ opacity: Number(value) / 100 })
      break
    case 'volume':
      if (layer.type === 'video' && percent(value, 200) && project.videoAssets.some(a => a.id === layer.assetId && a.hasSound))
        return patch({ volume: Number(value) / 100, muted: false })
      break
    case 'look': {
      const look = LOOKS.find(item => item.id === value)
      if (media && look) return patch({ adjust: look.adjust })
      break
    }
    case 'position': {
      const shown = resolveLayerAtFrame(layer, at)
      const bounds = layerBounds(shown)
      const x = shown.x + project.width / 2 - bounds.cx
      const y = shown.y + project.height / 2 - bounds.cy
      if (value === 'center') return patch({ x, y })
      if (value === 'top') return patch({ y: shown.y - bounds.y + project.height * 0.1 })
      if (value === 'bottom') return patch({ y: shown.y - bounds.y - bounds.height + project.height * 0.9 })
      if (value === 'left') return patch({ x: shown.x - bounds.x + project.width * 0.1 })
      if (value === 'right') return patch({ x: shown.x - bounds.x - bounds.width + project.width * 0.9 })
      break
    }
    case 'motion': {
      const preset = PRESETS.find(item => item.id === value)
      const end = Math.min(scene.durationFrames, layer.outFrame ?? scene.durationFrames)
      if (!preset || end <= layer.inFrame + 1) break
      return applyPreset(layer, preset.id, {
        referenceFrame: previewFrame(layer, { project, scene, frame: layer.inFrame }),
        frame: layer.inFrame, firstFrame: layer.inFrame, durationFrames: end,
        fps: project.fps, canvasWidth: project.width, canvasHeight: project.height,
      })
    }
  }
  return layer
}

function colourName(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  const high = Math.max(r, g, b)
  const range = high - Math.min(r, g, b)
  if (high < 25) return 'black'
  if (range < 22) return high > 235 ? 'white' : high > 160 ? 'light grey' : high < 100 ? 'dark grey' : 'grey'
  const hue = ((high === r ? (g - b) / range : high === g ? 2 + (b - r) / range : 4 + (r - g) / range) * 60 + 360) % 360
  if (hue < 15 || hue >= 345) return g > 130 ? 'pink' : 'red'
  if (hue < 38) return 'orange'
  if (hue < 55) return 'gold'
  if (hue < 70) return 'yellow'
  if (hue < 160) return 'green'
  if (hue < 196) return 'teal'
  if (hue < 254) return high < 110 ? 'navy' : 'blue'
  return hue < 310 ? 'purple' : 'pink'
}

export function describe(edit: Edit, scope?: Scope): string {
  const name = scope && !['title', 'closeGaps', 'background'].includes(edit.action) ? targetName(scope, edit) : ''
  return (name ? name + ': ' : '') + action(edit)
}

const at = (time: number) => Math.floor(time / 60) + ':' + String(Math.round((time % 60) * 10) / 10).padStart(2, '0')
const span = (value: string) => ((range) => (range ? at(range.from) + ' to ' + at(range.to) : value))(stretch(value))

function action({ action, value }: Edit): string {
  switch (action) {
    case 'title': return 'Add the title “' + value + '”'
    case 'timing': return 'Show it from ' + span(value)
    case 'cut': return 'Cut out ' + span(value)
    case 'trimStart': return 'Remove the first ' + value + ' s'
    case 'trimEnd': return 'Remove the last ' + value + ' s'
    case 'remove': return 'Remove it'
    case 'speed': return value === '1' ? 'Back to normal speed' : 'Play at ' + value + '× speed'
    case 'closeGaps': return 'Close the gaps between clips'
    case 'transition': return (LAYER_TRANSITIONS.find(({ id }) => id === value)?.label ?? value) + ' between clips'
    case 'fill': return 'Fill the whole picture'
    case 'soundFade': return 'Fade the sound ' + value + ' s'
    case 'split': return 'Split into ' + value + ' clips'
    case 'position': return 'Move to the ' + value
    case 'colour': return 'Change the colour to ' + colourName(value)
    case 'background': return 'Make the background ' + colourName(value)
    case 'font': return ({ serif: 'Use a classic typeface', modern: 'Use a clean, modern font', display: 'Use a headline font' } as Record<string,string>)[value]
    case 'style': return 'Make the text ' + value
    case 'size': return isNaN(Number(value)) ? 'Make the text ' + value : 'Set the text size to ' + value + ' px'
    case 'text': return 'Replace with “' + value + '”'
    case 'opacity': return 'Make it ' + value + '% visible'
    case 'volume': return value === '0' ? 'Turn off the sound' : 'Set the volume to ' + value + '%'
    case 'look': return value === 'none' ? 'Restore the original colours' : 'Try the ' + LOOKS.find(item => item.id === value)?.label + ' look'
    case 'motion': return PRESETS.find(item => item.id === value)?.label + ' at the start'
  }
}

export function previewEdits(scope: Scope, edits: Edit[]) {
  let scene = scope.scene
  const used: Edit[] = []
  // A plan can add a title and style it; "new" is the title that was added last before the edit.
  let made: string | null = null
  const steps = edits.map((edit) => {
    if (edit.action === 'title') made = createId()
    // Labels belong to the scene as it was, so they are looked up before anything moves.
    const own = scopeFor(scope, edit, made)
    return { edit, made, ids: edit.action === 'cut' ? clipsAt(scope, edit) : own.ids, audio: own.audio, place: isTimed(edit) ? placeOf(scope, edit) : 0 }
  })
  // Titles first, then looks and layout, animation on the final position, and times last, from the end to the start.
  const rank = ({ action }: Edit) => action === 'title' ? -1 : action === 'position' || action === 'fill' ? 1 : action === 'motion' ? 2 : action === 'split' ? 5 :
    action === 'cut' || action === 'trimStart' || action === 'trimEnd' || action === 'remove' || action === 'speed' ? 4 : action === 'closeGaps' ? 6 : action === 'transition' ? 7 : 0
  for (const { edit, made: title, ids, audio } of steps.sort((a, b) => rank(a.edit) - rank(b.edit) || b.place - a.place)) {
    const { action, value } = edit
    const here: Scope = { ...scope, scene, ids, audio }
    const own: Edit = { action, value }
    let next = scene
    if (action === 'title') next = value.length <= 200 && title ? addTitle(here, value, title) : scene
    else if (action === 'timing') next = setTiming(here, own)
    else if (isTimed(edit)) next = changeTime(here, own)
    else if (action === 'closeGaps') next = closeAll(here)
    else if (action === 'transition') next = blendClips(here, edit.target && ids.length ? { ...own, target: ids.length > 1 ? 'videos' : [...labels(scene)].find(([, id]) => id === ids[0])?.[0] } : own)
    else if (action === 'fill') next = fillFrame(here, own)
    else if (action === 'soundFade') next = fadeSound(here, own)
    else if (action === 'split') next = /^([2-9]|1[0-2])$/.test(value) ? splitVideo(here, Number(value)) : scene
    else if (action === 'background') next = colour(value) && scene.background !== value ? { ...scene, background: value } : scene
    else if (action === 'volume' && audio && percent(value, 200)) {
      const clip = scene.audio.find(item => item.id === audio)
      if (clip && (clip.muted || clip.volume !== Number(value) / 100))
        next = { ...scene, audio: scene.audio.map(item => item === clip ? { ...clip, volume: Number(value) / 100, muted: false } : item) }
    } else {
      const selected = new Set(ids)
      const layers = scene.layers.map(layer => selected.has(layer.id) && !layer.locked && layer.visible && layer.inFrame < scene.durationFrames ? change(layer, edit, here) : layer)
      next = { ...scene, layers }
    }
    if (next === scene || JSON.stringify(next) === JSON.stringify(scene)) continue
    scene = next
    used.push(edit)
  }
  // In the order they were asked for, which is easier to follow.
  return { scene, used: edits.filter((edit) => used.includes(edit)) }
}
