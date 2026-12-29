import { isBuiltInSound } from '../audio/sound-library'
import { layerEnd } from '../engine/layer-transitions'
import { PHOTO_SLOT } from '../engine/photo-slot'
import { isSlotAsset, PHOTO_SLOT_ID, photoSlots, replaceMedia } from '../engine/picture-frames'
import { mediaForShare } from '../engine/project-media'
import { isPropAsset } from '../engine/props'
import type { ImageLayer, Layer, Project, Scene, VideoLayer } from '../engine/types'

/** What people with the link can do. `empty` leaves the owner's own files out, `full` hands them over too. */
export type ShareMode = 'watch' | 'empty' | 'full'

type Picture = ImageLayer | VideoLayer

const isOwnPicture = (layer: Layer): layer is Picture =>
  (layer.type === 'image' && !isPropAsset(layer.assetId) && !isSlotAsset(layer.assetId)) || layer.type === 'video'

/** Whether two layers are on screen together for most of the shorter one, like a photo over its own blurred copy. */
function shownTogether(a: Layer, b: Layer, duration: number): boolean {
  const [aEnd, bEnd] = [layerEnd(a, duration), layerEnd(b, duration)]
  const shared = Math.min(aEnd, bEnd) - Math.max(a.inFrame, b.inFrame)
  return shared > Math.min(aEnd - a.inFrame, bEnd - b.inFrame) / 2
}

/** Layers that show one picture at the same time, and so must be filled with one picture again. */
function sameMoment(layers: readonly Picture[], duration: number): Picture[][] {
  const groups: Picture[][] = []
  for (const layer of layers) {
    const group = groups.find(([first]) => sourceOf(first) === sourceOf(layer) && shownTogether(first, layer, duration))
    if (group) group.push(layer)
    else groups.push([layer])
  }
  return groups
}

/** A cut-out and the picture it was made from are one picture. */
const sourceOf = (layer: Picture) => layer.original?.assetId ?? layer.assetId

/**
 * The project with empty spaces where the owner's photos and videos were, and without
 * recordings and sound files of their own. Nothing of those files is left in it.
 */
export function withoutOwnMedia(project: Project): Project {
  const slots = [PHOTO_SLOT]
  const emptied = (scene: Scene): Layer[] => {
    const slotOf = new Map<string, string>()
    for (const group of sameMoment(scene.layers.filter(isOwnPicture), scene.durationFrames)) {
      if (group.length === 1) continue
      const asset = { ...PHOTO_SLOT, id: `${PHOTO_SLOT_ID}-${slots.length}` }
      slots.push(asset)
      for (const layer of group) slotOf.set(layer.id, asset.id)
    }
    return scene.layers.map((layer) => {
      if (!isOwnPicture(layer)) return layer
      const slot = { ...PHOTO_SLOT, id: slotOf.get(layer.id) ?? PHOTO_SLOT_ID }
      // A green screen belongs to the picture that was there, and a locked space could not be filled.
      return { ...replaceMedia(layer, slot, { durationFrames: scene.durationFrames, fps: project.fps }), key: null, locked: false }
    })
  }
  const sounds = new Set(project.audioAssets.filter((asset) => isBuiltInSound(asset) || asset.credit).map(({ id }) => id))
  const scenes = project.scenes.map((scene) => ({ ...scene, layers: emptied(scene), audio: scene.audio.filter((clip) => sounds.has(clip.assetId)) }))
  const known = project.assets.filter(({ id }) => !slots.some((slot) => slot.id === id))
  return mediaForShare({ ...project, scenes, assets: [...known, ...slots], guides: undefined })
}

export const projectForShare = (project: Project, mode: ShareMode): Project => (mode === 'empty' ? withoutOwnMedia(project) : mediaForShare(project))

/** What an emptied template asks for and lacks, to tell its owner before it is shared. */
export function templateSummary(project: Project): { spaces: number; soundsLeftOut: number } {
  const emptied = withoutOwnMedia(project)
  const sounds = (of: Project) => of.scenes.reduce((total, scene) => total + scene.audio.length, 0)
  return { spaces: emptied.scenes.reduce((total, scene) => total + photoSlots(scene.layers).length, 0), soundsLeftOut: sounds(project) - sounds(emptied) }
}

// The choice stands at the very start of the shared text, so that it can be read without loading the rest.
const MARK = /^\{"template":"(empty|full)",(?:"by":("(?:[^"\\]|\\.)*"),)?/

/** Enough of the shared text to hold the choice and the longest name. */
export const OPENING_LENGTH = 240
export const MAKER_LENGTH = 40

/** A name on one line and of a sensible length. Links come from anyone, so this is checked on both ends. */
const cleanMaker = (name: string): string =>
  [...name.replace(/[\p{Cc}\p{Cf}\p{Cs}\s]+/gu, ' ').trim()].slice(0, MAKER_LENGTH).join('').trim()

export function markShared(serialized: string, mode: ShareMode, maker = ''): string {
  if (mode === 'watch') return serialized
  const name = cleanMaker(maker)
  return `{"template":"${mode}",${name && `"by":${JSON.stringify(name)},`}${serialized.slice(1)}`
}

export const readShareMode = (serialized: string): ShareMode => (MARK.exec(serialized)?.[1] as ShareMode | undefined) ?? 'watch'

/** Who made a template, if they chose to say so. */
export function readMaker(serialized: string): string {
  const name = MARK.exec(serialized)?.[2]
  if (!name) return ''
  try {
    return cleanMaker(String(JSON.parse(name)))
  } catch {
    return ''
  }
}
