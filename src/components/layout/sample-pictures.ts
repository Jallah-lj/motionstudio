import desert from '../../assets/samples/ridge.webp'
import { editStyle } from '../../engine/edit-styles'
import type { EditStyleId, StyleGroup } from '../../engine/edit-styles'
import { photoSlots, replacePictures } from '../../engine/picture-frames'
import type { SampleId } from '../../engine/pro/types'
import type { ImageAsset, Project } from '../../engine/types'

const pictures = import.meta.glob<string>('../../assets/gallery/*.webp', { eager: true, query: '?url', import: 'default' })

function sample(id: SampleId): ImageAsset {
  const wide = id === 'desert'
  const dataUrl = wide ? desert : pictures[`../../assets/gallery/${id}.webp`]
  return { id: 'sample-' + id, name: id, mimeType: 'image/webp', width: wide ? 944 : 354, height: wide ? 531 : 472, dataUrl }
}

// Keep the subject consistent between Home and the full Pro edits picker.
const groups: Record<StyleGroup, SampleId[]> = {
  cinema: ['desert', 'surf', 'city', 'lake'],
  action: ['boxer', 'concert', 'surf', 'city'],
  social: ['model', 'hair', 'concert', 'ocean'],
  elegant: ['watch', 'perfume', 'serum', 'cream'],
  retro: ['city', 'concert', 'model', 'lake'],
  business: ['villa', 'watch', 'collection', 'city'],
  moments: ['wedding', 'cake', 'ocean', 'aurora'],
}

const subjects: Partial<Record<EditStyleId, SampleId[]>> = {
  'up-in-flames': ['model', 'boxer', 'concert', 'city'],
  'retro-tv': ['surf', 'ocean', 'lake', 'desert'],
  'front-page': ['boxer', 'model', 'concert', 'city'],
  'deep-space': ['watch', 'aurora', 'serum', 'perfume'],
  'epic-trailer': ['boxer', 'desert', 'surf', 'city'],
  'feature-film': ['desert', 'lake', 'city', 'surf'],
  'music-video': ['concert', 'city', 'model', 'surf'],
  'brand-film': ['watch', 'serum', 'villa', 'perfume'],
  blockbuster: ['concert', 'city', 'surf', 'desert'],
  'in-your-hand': ['city', 'villa', 'watch', 'ocean'],
  'real-estate': ['villa', 'lake', 'ocean', 'city'],
  'travel-film': ['lake', 'desert', 'ocean', 'aurora'],
  foodie: ['burger', 'cake'],
  birthday: ['cake', 'concert', 'model', 'city'],
  fashion: ['hair', 'model', 'watch', 'cream'],
  perfume: ['perfume', 'cream', 'serum', 'collection'],
  'wedding-film': ['wedding', 'villa', 'lake', 'ocean'],
}

export function stylePictures(style: EditStyleId) {
  return (subjects[style] ?? groups[editStyle(style).group]).map(sample)
}

const MIXED: readonly SampleId[] = ['ocean', 'city', 'desert', 'collection', 'lake', 'villa']

/** The example for the place with this number. */
export const sampleFor = (index: number, ids: readonly SampleId[] = MIXED): ImageAsset => sample(ids[index % ids.length])

/** The project as it looks with pictures in its photo spots. For previews only. */
export function withSamples(project: Project, ids: readonly SampleId[] = MIXED): Project {
  const [scene] = project.scenes
  const slots = photoSlots(scene.layers)
  return slots.length === 0 ? project : replacePictures(project, scene.id, new Map(slots.map((slot, index) => [slot.id, sample(ids[index % ids.length])])))
}
