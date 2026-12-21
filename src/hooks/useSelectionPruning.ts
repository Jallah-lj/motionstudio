import { useEffect } from 'react'
import { selectLayers, useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'

/** Keeps the selection consistent with the document after deletes, undo/redo and project switches. */
export function useSelectionPruning(): void {
  const layers = useProjectStore(selectLayers)
  useEffect(() => {
    useSelectionStore.getState().pruneSelection(new Set(layers.map((layer) => layer.id)))
  }, [layers])
}
