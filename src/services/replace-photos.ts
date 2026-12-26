import { photoSlots } from '../engine/picture-frames'
import type { ImageAsset } from '../engine/types'
import type { Point } from '../utils/viewport'
import { useSelectionStore } from '../stores/selection-store'
import { useEditorStore } from '../stores/editor-store'
import { selectLayers, useProjectStore } from '../stores/project-store'
import { importImageFile } from './image-import'
import { importAndPlaceMedia } from './media-import'

/** Puts photos into image layers, in order. Extra photos and layers are left alone. */
export async function replacePhotos(layerIds: readonly string[], files: readonly File[]): Promise<void> {
  const { notify } = useEditorStore.getState()
  const pictures = new Map<string, ImageAsset>()
  for (const file of files) {
    if (pictures.size === layerIds.length) break
    const result = await importImageFile(file)
    if (result.ok) pictures.set(layerIds[pictures.size], result.asset)
    else notify('error', `${file.name}: ${result.error}`)
  }
  if (pictures.size === 0) return
  try {
    useProjectStore.getState().replacePictures(pictures)
  } catch (error) {
    return void notify('error', error instanceof Error ? error.message : 'The photo could not be added.')
  }
  if (files.length > layerIds.length) notify('info', `Used the first ${layerIds.length} photo${layerIds.length === 1 ? '' : 's'}.`)
}

/** Photos go where the template waits for them; videos and photos left over are placed on the canvas. */
export async function addToProject(files: readonly File[], center?: Point, targetId?: string): Promise<void> {
  const slots = availableSlots(targetId)
  const photos = files.filter((file) => file.type.startsWith('image/')).slice(0, slots.length)
  if (photos.length > 0) await replacePhotos(slots.map(({ id }) => id), photos)
  await importAndPlaceMedia(files.filter((file) => !photos.includes(file)), center)
}

export function availableSlots(targetId?: string) {
  const selected = targetId ?? useSelectionStore.getState().selectedIds[0]
  const slots = photoSlots(selectLayers(useProjectStore.getState())).filter((layer) => !layer.locked && layer.visible)
  return slots.sort((a, b) => Number(b.id === selected) - Number(a.id === selected))
}

export async function fillPhotoSlots(files: readonly File[]): Promise<void> {
  const slots = availableSlots()
  await replacePhotos(slots.map(({ id }) => id), files)
}
