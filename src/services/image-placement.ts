import type { ImageAsset } from '../engine/types'
import { useEditorStore } from '../stores/editor-store'
import { useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import type { Point } from '../utils/viewport'
import { fitWithin, importImageFile } from './image-import'

/** Imports an image file and places it on the canvas, centred on `center` (defaults to the canvas centre). */
export async function importAndPlaceImage(file: File, center?: Point): Promise<boolean> {
  const editor = useEditorStore.getState()
  const result = await importImageFile(file)
  if (!result.ok) {
    editor.notify('error', `Image import failed: ${result.error}`)
    return false
  }
  return placeImage(result.asset, center)
}

export function placeImage(asset: ImageAsset, center?: Point): boolean {
  const editor = useEditorStore.getState()
  const { project, addImageLayer } = useProjectStore.getState()
  // Start at most 60% of the canvas so the image is easy to grab and resize.
  const size = fitWithin(asset.width, asset.height, Math.round(Math.min(project.width, project.height) * 0.6))
  const point = center && center.x >= 0 && center.x <= project.width && center.y >= 0 && center.y <= project.height ? center : { x: project.width / 2, y: project.height / 2 }
  try {
    const layer = addImageLayer(asset, {
      x: Math.round(point.x - size.width / 2),
      y: Math.round(point.y - size.height / 2),
      width: size.width,
      height: size.height,
    })
    useSelectionStore.getState().setSelection([layer.id])
    editor.setTool('select')
    return true
  } catch (error) {
    editor.notify('error', error instanceof Error ? error.message : 'Could not add the image.')
    return false
  }
}
