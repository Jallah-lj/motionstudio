import type { ImageAsset, Layer, VideoAsset } from '../engine/types'
import { useEditorStore } from '../stores/editor-store'
import { selectLayers, useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'

/**
 * In-app clipboard for layers. Kept in memory (not the system clipboard) so
 * pasted data never comes from outside the app and needs no re-validation.
 * Copies are snapshots, so they survive edits, deletes and project switches.
 */
interface ClipboardContents {
  layers: Layer[]
  assets: (ImageAsset | VideoAsset)[]
}

const PASTE_OFFSET = 20
let contents: ClipboardContents | null = null
let pasteCount = 0

function selectedLayers(): Layer[] {
  const ids = new Set(useSelectionStore.getState().selectedIds)
  return selectLayers(useProjectStore.getState()).filter((layer) => ids.has(layer.id))
}

function assetsFor(layers: readonly Layer[]): (ImageAsset | VideoAsset)[] {
  const ids = new Set(layers.flatMap((layer) => ('assetId' in layer ? [layer.assetId] : [])))
  const { assets, videoAssets } = useProjectStore.getState().project
  return [...assets, ...videoAssets].filter((asset) => ids.has(asset.id))
}

export function copySelection(): number {
  const layers = selectedLayers()
  if (layers.length === 0) return 0
  contents = { layers, assets: assetsFor(layers) }
  pasteCount = 0
  return layers.length
}

export function cutSelection(): number {
  const count = copySelection()
  if (count > 0) useProjectStore.getState().removeLayers(useSelectionStore.getState().selectedIds)
  return count
}

export function hasClipboardContents(): boolean {
  return contents !== null && contents.layers.length > 0
}

function insert(layers: Layer[], assets: (ImageAsset | VideoAsset)[], offset: number): string[] {
  try {
    const ids = useProjectStore.getState().insertLayerCopies(layers, assets, offset)
    useSelectionStore.getState().setSelection(ids)
    return ids
  } catch (error) {
    useEditorStore.getState().notify('error', error instanceof Error ? error.message : 'Paste failed.')
    return []
  }
}

/** Pastes the clipboard, offsetting each successive paste so copies don't stack exactly. */
export function pasteClipboard(): string[] {
  if (!contents) return []
  pasteCount += 1
  return insert(contents.layers, contents.assets, PASTE_OFFSET * pasteCount)
}

/** Cuts the selected layers or sound in two at the playhead and selects the second part. */
export function splitSelection(): boolean {
  const { currentFrame, notify } = useEditorStore.getState()
  const { selectedAudioId, selectedIds, selectAudio, setSelection } = useSelectionStore.getState()
  const project = useProjectStore.getState()
  try {
    if (selectedAudioId) {
      const id = project.splitAudioClip(selectedAudioId, currentFrame)
      if (id) selectAudio(id)
      else notify('info', 'Move the playhead inside the sound to split it.')
      return id !== null
    }
    if (selectedIds.length === 0) return false
    const ids = project.splitLayers(selectedIds, currentFrame)
    if (ids.length > 0) setSelection(ids)
    else notify('info', 'Move the playhead over the clip, to where you want to cut.')
    return ids.length > 0
  } catch (error) {
    notify('error', error instanceof Error ? error.message : 'Could not split.')
    return false
  }
}

export function duplicateSelection(): string[] {
  const { selectedAudioId, selectAudio } = useSelectionStore.getState()
  if (selectedAudioId) {
    try {
      const id = useProjectStore.getState().duplicateAudioClip(selectedAudioId)
      if (id) selectAudio(id)
      return id ? [id] : []
    } catch (error) {
      useEditorStore.getState().notify('error', error instanceof Error ? error.message : 'Could not duplicate the sound.')
      return []
    }
  }
  const layers = selectedLayers()
  return layers.length === 0 ? [] : insert(layers, assetsFor(layers), PASTE_OFFSET)
}

/** Test hook. */
export function resetClipboard(): void {
  contents = null
  pasteCount = 0
}
