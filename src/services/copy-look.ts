import { create } from 'zustand'
import { rampClip, reverseClip } from '../engine/clip-timing'
import { hasAnimation } from '../engine/animation'
import { isMaskProperty, withoutMaskTracks } from '../engine/masks'
import { cloneLayerWithNewIds, updateLayer } from '../engine/layer-operations'
import { layerEnd } from '../engine/layer-transitions'
import { retimeLayer } from '../engine/ripple-operations'
import type { AudioClip, KeyframeTracks, Layer, Scene } from '../engine/types'
import { useEditorStore } from '../stores/editor-store'
import { selectActiveScene, selectLayers, useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import { followsMagnet } from './clip-editing'

/** Copies how one thing looks, moves and sounds onto others, a part at a time. */

export type LookPart = 'style' | 'colours' | 'effects' | 'crop' | 'mask' | 'text' | 'letters' | 'place' | 'transitions' | 'animation' | 'speed' | 'sound'

type Source = { kind: 'layer'; layer: Layer; durationFrames: number } | { kind: 'audio'; clip: AudioClip }
type Target = Layer | AudioClip

const isLayer = (target: Target): target is Layer => 'zIndex' in target
const isPicture = (target: Target) => isLayer(target) && (target.type === 'image' || target.type === 'video')
const isWords = (target: Target) => isLayer(target) && target.type === 'text'
const isFilm = (target: Target) => isLayer(target) && target.type === 'video'

interface Part {
  id: LookPart
  label: string
  hint: string
  /** Whether this kind of thing has it at all. */
  fits: (target: Target) => boolean
  /** Left unticked at first, because it is rarely what is meant. */
  rare?: boolean
}

export const LOOK_PARTS: readonly Part[] = [
  { id: 'style', label: 'Colour and outline', hint: 'Fill, gradient, outline, shadow, opacity and blending', fits: isLayer },
  { id: 'colours', label: 'Light and colour', hint: 'Every light, colour and filter setting', fits: isPicture },
  { id: 'effects', label: 'Effects', hint: 'Pro effects with their settings', fits: isLayer },
  { id: 'crop', label: 'Crop', hint: 'What is cut off, and round corners', fits: isPicture, rare: true },
  { id: 'mask', label: 'Mask', hint: 'The shape it is seen through, and how that moves', fits: isLayer, rare: true },
  { id: 'text', label: 'Text style', hint: 'Font, size, spacing, curve and background', fits: isWords },
  { id: 'letters', label: 'Letter animation', hint: 'Letters, words or lines moving in turn', fits: (target) => isLayer(target) && target.type === 'text' && !target.captions },
  { id: 'animation', label: 'Animation', hint: 'Keyframes, path and motion blur, counted from where each one appears', fits: isLayer },
  { id: 'transitions', label: 'Transitions', hint: 'How it arrives and leaves', fits: isLayer },
  { id: 'speed', label: 'Speed', hint: 'Speed, speed curve and direction', fits: (target) => isLayer(target) && target.type === 'video' && !target.still, rare: true },
  { id: 'sound', label: 'Sound', hint: 'Volume, noise removal, voice and tone', fits: (target) => !isLayer(target) || isFilm(target) },
  { id: 'place', label: 'Position and size', hint: 'Lies exactly where the first one does', fits: isLayer, rare: true },
]

interface CopyLookState {
  source: Source | null
  chosen: Record<LookPart, boolean>
  open: boolean
  setOpen: (open: boolean) => void
  toggle: (part: LookPart) => void
}

export const useCopyLookStore = create<CopyLookState>()((set) => ({
  source: null,
  chosen: Object.fromEntries(LOOK_PARTS.map(({ id, rare }) => [id, !rare])) as Record<LookPart, boolean>,
  open: false,
  setOpen: (open) => set({ open }),
  toggle: (part) => set((state) => ({ chosen: { ...state.chosen, [part]: !state.chosen[part] } })),
}))

const sourceItem = (source: Source): Target => (source.kind === 'layer' ? source.layer : source.clip)

export function copyLook(): boolean {
  const { selectedIds, selectedAudioId } = useSelectionStore.getState()
  const scene = selectActiveScene(useProjectStore.getState())
  const layer = scene.layers.find(({ id }) => id === selectedIds[selectedIds.length - 1])
  const clip = scene.audio.find(({ id }) => id === selectedAudioId)
  if (!layer && !clip) return false
  useCopyLookStore.setState({ source: layer ? { kind: 'layer', layer, durationFrames: scene.durationFrames } : { kind: 'audio', clip: clip! } })
  useEditorStore.getState().notify('success', `Copied the look of “${(layer ?? clip!).name}”. Select others and paste it with Ctrl + Alt + V.`)
  return true
}

/** What is selected and may be changed. */
export function lookTargets(): Target[] {
  const { selectedIds, selectedAudioId } = useSelectionStore.getState()
  const state = useProjectStore.getState()
  const layers = selectLayers(state).filter((layer) => selectedIds.includes(layer.id) && !layer.locked)
  return layers.length > 0 ? layers : selectActiveScene(state).audio.filter(({ id }) => id === selectedAudioId)
}

export function partsFor(source: Source, targets: readonly Target[]): Part[] {
  return LOOK_PARTS.filter(({ fits }) => fits(sourceItem(source)) && targets.some(fits))
}

export function openPasteLook(): boolean {
  const { source, setOpen } = useCopyLookStore.getState()
  const { notify } = useEditorStore.getState()
  if (!source) {
    notify('info', 'First select something whose look you like and copy it with Ctrl + Alt + C.')
    return false
  }
  const targets = lookTargets()
  if (targets.length === 0) {
    notify('info', 'Select what should get the look.')
    return false
  }
  if (partsFor(source, targets).length === 0) {
    notify('info', 'These have nothing in common to paste.')
    return false
  }
  setOpen(true)
  return true
}

/** Keyframes of the source as if it stood where the target does and appeared when the target does. */
function animationFor(source: Layer, target: Layer): KeyframeTracks {
  const { tracks } = cloneLayerWithNewIds(source).animation
  const picture = target.type === 'image' || target.type === 'video'
  const delta = target.inFrame - source.inFrame
  const place = (value: number, from: number, to: number) => value - from + to
  return Object.fromEntries(
    Object.entries(tracks).flatMap(([property, track]) => {
      if (!track || (property === 'fill' && picture) || (property === 'height' && target.type === 'text')) return []
      const size = property === 'width' ? target.width / source.width : property === 'height' ? target.height / source.height : 1
      const keys = track
        .map((key) => ({ ...key, ...(key.bendIn === undefined ? {} : { bendIn: key.bendIn * size }), ...(key.bendOut === undefined ? {} : { bendOut: key.bendOut * size }), frame: key.frame + delta, value: property === 'x' ? place(key.value, source.x, target.x) : property === 'y' ? place(key.value, source.y, target.y) : key.value * size }))
        .filter(({ frame }) => frame >= 0)
      return keys.length > 0 ? [[property, keys]] : []
    }),
  )
}

/** Gives `target` the chosen parts of `source`. Speed is left to `pasteLook`, since it changes the clip's length. */
export function withLook(target: Layer, source: Layer, parts: ReadonlySet<LookPart>, durationFrames: number): Layer {
  let next: Layer = { ...target }
  if (parts.has('style')) {
    const { gradient, strokeColor, strokeWidth, shadow, opacity, blend, fill } = source
    next = { ...next, strokeColor, strokeWidth, shadow, opacity, blend, ...(isPicture(target) || isPicture(source) ? {} : { fill, gradient }) }
  }
  if ((next.type === 'image' || next.type === 'video') && (source.type === 'image' || source.type === 'video')) {
    if (parts.has('colours')) next = { ...next, adjust: source.adjust }
    if (parts.has('crop')) next = { ...next, crop: source.crop }
  }
  if (next.type === 'text' && source.type === 'text') {
    if (parts.has('text')) {
      const { fontFamily, fontSize, fontStyle, align, letterSpacing, lineHeight, textCase, bend, box } = source
      next = { ...next, fontFamily, fontSize, fontStyle, align, letterSpacing, lineHeight, textCase, ...(next.captions ? {} : { bend, box }) }
    }
    if (parts.has('letters') && !next.captions) next = { ...next, motion: source.motion }
  }
  if (parts.has('effects')) next = { ...next, effects: source.effects }
  if (parts.has('place')) {
    const { x, y, width, height, rotation, scale, pivot } = source
    next = { ...next, x, y, width, rotation, scale, pivot, ...(next.type === 'text' ? {} : { height }) }
  }
  const masks = (tracks: KeyframeTracks, wanted: boolean) => Object.fromEntries(Object.entries(tracks).filter(([property]) => isMaskProperty(property) === wanted)) as KeyframeTracks
  if (parts.has('animation')) {
    const tracks = hasAnimation(source) ? masks(animationFor(source, next), false) : {}
    next = { ...next, motionBlur: source.motionBlur, followPath: source.followPath, tiltX: source.tiltX, tiltY: source.tiltY, animation: { tracks: { ...masks(next.animation.tracks, true), ...tracks } } }
  }
  if (parts.has('mask')) next = { ...next, mask: source.mask, animation: { tracks: { ...withoutMaskTracks(next.animation).tracks, ...(source.mask ? masks(animationFor(source, next), true) : {}) } } }
  if (parts.has('transitions')) {
    const length = layerEnd(target, durationFrames) - target.inFrame
    // One that blends two clips belongs to those two.
    const fit = (transition: Layer['enter']) => (transition && !transition.overlap ? { ...transition, frames: Math.max(1, Math.min(transition.frames, Math.floor(length / 2))) } : null)
    next = { ...next, enter: target.enter?.overlap ? target.enter : fit(source.enter), exit: target.exit?.overlap ? target.exit : fit(source.exit) }
  }
  if (parts.has('sound') && next.type === 'video' && source.type === 'video') next = { ...next, volume: source.volume, muted: source.muted, enhance: source.enhance }
  return next
}

function withSpeed(scene: Scene, id: string, source: Layer, fps: number, follow: boolean): Scene {
  if (source.type !== 'video') return scene
  return retimeLayer(scene, id, (layer) => {
    if (layer.type !== 'video' || layer.still) return layer
    let next = layer
    if ((next.reversed ?? false) !== (source.reversed ?? false)) next = reverseClip(next, fps, scene.durationFrames)
    if (source.ramp || next.ramp) next = rampClip(next, source.ramp?.points ?? null, fps, scene.durationFrames)
    if (!source.ramp) next = updateLayer([next], id, { speed: source.speed })[0] as typeof next
    return { ...next, smooth: source.smooth }
  }, follow)
}

export function pasteLook(): void {
  const { source, chosen, setOpen } = useCopyLookStore.getState()
  setOpen(false)
  if (!source) return
  const targets = lookTargets()
  const parts = new Set(partsFor(source, targets).map(({ id }) => id).filter((id) => chosen[id]))
  if (parts.size === 0 || targets.length === 0) return
  const { project, editScene } = useProjectStore.getState()
  const ids = new Set(targets.map(({ id }) => id))
  const item = sourceItem(source)
  editScene((scene) => {
    if (!isLayer(item)) return { ...scene, audio: scene.audio.map((clip) => (ids.has(clip.id) && parts.has('sound') ? { ...clip, volume: item.volume, muted: item.muted, enhance: item.enhance } : clip)) }
    let next: Scene = { ...scene, layers: scene.layers.map((layer) => (ids.has(layer.id) ? withLook(layer, item, parts, scene.durationFrames) : layer)) }
    if (parts.has('speed')) for (const id of ids) next = withSpeed(next, id, item, project.fps, targets.some((target) => target.id === id && isLayer(target) && followsMagnet(target)))
    // A video and a sound have only the sound in common.
    return next
  })
  useEditorStore.getState().notify('success', targets.length === 1 ? 'Pasted the look.' : `Pasted the look on ${targets.length} items.`)
}
