import { photoSlots } from '../engine/picture-frames'
import type { ImageAsset } from '../engine/types'
import { useEditorStore } from '../stores/editor-store'
import { selectLayers, useProjectStore } from '../stores/project-store'
import { importImageFile } from './image-import'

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

export async function fillPhotoSlots(files: readonly File[]): Promise<void> {
  const slots = photoSlots(selectLayers(useProjectStore.getState()))
  await replacePhotos(slots.map(({ id }) => id), files)
}
