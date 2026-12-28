import aurora from '../../assets/samples/aurora.webp'
import city from '../../assets/samples/city.webp'
import collection from '../../assets/samples/collection.webp'
import desert from '../../assets/samples/desert.webp'
import lake from '../../assets/samples/lake.webp'
import ocean from '../../assets/samples/ocean.webp'
import creamPerfume from '../../assets/samples/perfume-cream.webp'
import noirPerfume from '../../assets/samples/perfume-noir.webp'
import serum from '../../assets/samples/serum-emerald.webp'
import villa from '../../assets/samples/villa.webp'
import { photoSlots, replacePictures } from '../../engine/picture-frames'
import type { SampleId } from '../../engine/pro/types'
import type { ImageAsset, Project } from '../../engine/types'

const sample = (id: SampleId, dataUrl: string, height = 747): ImageAsset => ({ id: `sample-${id}`, name: id, mimeType: 'image/webp', width: 560, height, dataUrl })

/** Pictures rendered for MotionStudio. They only appear in previews, until people add their own. */
const SAMPLES: Record<SampleId, ImageAsset> = {
  perfume: sample('perfume', noirPerfume, 700),
  serum: sample('serum', serum, 700),
  collection: sample('collection', collection, 700),
  cream: sample('cream', creamPerfume, 700),
  ocean: sample('ocean', ocean),
  desert: sample('desert', desert),
  lake: sample('lake', lake),
  city: sample('city', city),
  villa: sample('villa', villa),
  aurora: sample('aurora', aurora),
}

export const SAMPLE_PICTURES: ImageAsset[] = [SAMPLES.perfume, SAMPLES.serum, SAMPLES.collection, SAMPLES.cream]
const MIXED: readonly SampleId[] = ['ocean', 'city', 'desert', 'collection', 'lake', 'villa']

/** The project as it looks with pictures in its photo spots. For previews only. */
export function withSamples(project: Project, ids: readonly SampleId[] = MIXED): Project {
  const [scene] = project.scenes
  const slots = photoSlots(scene.layers)
  return slots.length === 0 ? project : replacePictures(project, scene.id, new Map(slots.map((slot, index) => [slot.id, SAMPLES[ids[index % ids.length]]])))
}
