import { photoSlots, sameSlot } from '../engine/picture-frames'
import type { ImageAsset, Layer, VideoAsset } from '../engine/types'
import type { Point } from '../utils/viewport'
import { useSelectionStore } from '../stores/selection-store'
import { useEditorStore } from '../stores/editor-store'
import { selectLayers, useProjectStore } from '../stores/project-store'
import { importImageFile } from './image-import'
import { importAndPlaceMedia, importVideoFile } from './media-import'

/** Puts photos and videos into the frames of others, in order. Extra files and layers are left alone. */
export async function replacePhotos(layerIds: readonly string[], files: readonly File[]): Promise<void> {
  const { notify } = useEditorStore.getState()
  const pictures = new Map<string, ImageAsset | VideoAsset>()
  for (const file of files) {
    if (pictures.size === layerIds.length) break
    const result = await (file.type.startsWith('image/') ? importImageFile(file) : importVideoFile(file))
    if (result.ok) pictures.set(layerIds[pictures.size], result.asset)
    else notify('error', `${file.name}: ${result.error}`)
  }
  if (pictures.size === 0) return
  try {
    useProjectStore.getState().replacePictures(pictures)
  } catch (error) {
    return void notify('error', error instanceof Error ? error.message : 'The file could not be added.')
  }
  if (files.length > layerIds.length) notify('info', layerIds.length === 1 ? 'Used the first file.' : `Used the first ${layerIds.length} files.`)
}

/** Photos and videos go where the template waits for them; what is left over is placed on the canvas. */
export async function addToProject(files: readonly File[], center?: Point, targetId?: string): Promise<void> {
  const slots = availableSlots(targetId)
  const photos = files.slice(0, slots.length)
  if (photos.length > 0) await replacePhotos(slots.map(({ id }) => id), photos)
  await importAndPlaceMedia(files.filter((file) => !photos.includes(file)), center)
}

export function availableSlots(targetId?: string) {
  const selected = targetId ?? useSelectionStore.getState().selectedIds[0]
  const layers = selectLayers(useProjectStore.getState())
  const slots = photoSlots(layers).filter((layer) => !layer.locked && layer.visible)
  const wanted = layers.find((layer) => layer.id === selected)
  const first = (layer: Layer) => Number(wanted !== undefined && sameSlot(layer, wanted))
  return slots.sort((a, b) => first(b) - first(a))
}

export async function fillPhotoSlots(files: readonly File[]): Promise<void> {
  const slots = availableSlots()
  await replacePhotos(slots.map(({ id }) => id), files)
}
