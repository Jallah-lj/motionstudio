import type { ImageAsset, Layer } from '../engine/types'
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
  assets: ImageAsset[]
}

const PASTE_OFFSET = 20
let contents: ClipboardContents | null = null
let pasteCount = 0

function selectedLayers(): Layer[] {
  const ids = new Set(useSelectionStore.getState().selectedIds)
  return selectLayers(useProjectStore.getState()).filter((layer) => ids.has(layer.id))
}

function assetsFor(layers: readonly Layer[]): ImageAsset[] {
  const ids = new Set(layers.flatMap((layer) => (layer.type === 'image' ? [layer.assetId] : [])))
  return useProjectStore.getState().project.assets.filter((asset) => ids.has(asset.id))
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

function insert(layers: Layer[], assets: ImageAsset[], offset: number): string[] {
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

export function duplicateSelection(): string[] {
  const layers = selectedLayers()
  return layers.length === 0 ? [] : insert(layers, assetsFor(layers), PASTE_OFFSET)
}

/** Test hook. */
export function resetClipboard(): void {
  contents = null
  pasteCount = 0
}
