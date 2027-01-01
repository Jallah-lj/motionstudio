import { PHOTO_SLOT_ID, photoSlots, replacePictures } from '../engine/picture-frames'
import type { SampleId } from '../engine/pro/types'
import type { ImageAsset, Project } from '../engine/types'
import { sampleFor } from '../components/layout/sample-pictures'

const loaded = new Map<string, Promise<string>>()

function dataUrlOf(url: string): Promise<string> {
  const known = loaded.get(url)
  if (known) return known
  const reading = fetch(url).then(async (response) => {
    if (!response.ok) throw new Error(`An example picture answered ${response.status}`)
    const blob = await response.blob()
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).replace(/^data:[^;,]*/, 'data:image/webp'))
      reader.onerror = () => reject(new Error('An example picture could not be read'))
      reader.readAsDataURL(blob)
    })
  })
  loaded.set(url, reading)
  reading.catch(() => loaded.delete(url))
  return reading
}

/**
 * Opens a template the way its poster looks: with example pictures where the
 * user's photos belong. They still count as empty places, so the app keeps
 * asking for the user's own and says so before exporting.
 */
export async function withExamples(project: Project, ids?: readonly SampleId[]): Promise<Project> {
  const [scene] = project.scenes
  const slots = photoSlots(scene.layers)
  if (slots.length === 0) return project
  try {
    const pictures = new Map<string, ImageAsset>()
    for (const [index, slot] of slots.entries()) {
      const { dataUrl, ...picture } = sampleFor(index, ids)
      // An id of its own for each place, so that filling one leaves the others alone.
      pictures.set(slot.id, { ...picture, id: `${PHOTO_SLOT_ID}-example-${index + 1}`, name: 'Example photo', dataUrl: await dataUrlOf(dataUrl) })
    }
    const filled = replacePictures(project, scene.id, pictures)
    const names = new Map(scene.layers.map(({ id, name }) => [id, name]))
    return { ...filled, scenes: filled.scenes.map((one) => ({ ...one, layers: one.layers.map((layer) => ({ ...layer, name: names.get(layer.id) ?? layer.name })) })) }
  } catch (error) {
    // Offline, before they were ever seen: the plain places do as well.
    console.warn('Opened without example pictures', error)
    return project
  }
}
