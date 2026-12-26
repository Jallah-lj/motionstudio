import { useEditorStore } from '../stores/editor-store'
import { useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import { followsMagnet, rippleDeleteSelection } from './clip-editing'
import { selectLayers } from '../stores/project-store'

/** Deletes whatever is selected. Returns false when nothing was. */
export function deleteSelection(): boolean {
  const project = useProjectStore.getState()
  const { selectedIds, selectedKeyframes, selectedAudioId, clearKeyframeSelection } = useSelectionStore.getState()
  // Selected keyframes take priority: they are removed, not their layers.
  if (selectedKeyframes.length > 0) {
    project.removeKeyframes(selectedKeyframes, useEditorStore.getState().currentFrame)
    clearKeyframeSelection()
  } else if (selectedIds.length > 0) {
    // On a magnetic timeline no gap is left between the clips of the film.
    if (selectLayers(project).some((layer) => selectedIds.includes(layer.id) && followsMagnet(layer))) return rippleDeleteSelection()
    project.removeLayers(selectedIds)
  }
  else if (selectedAudioId) project.removeAudioClip(selectedAudioId)
  else return false
  return true
}
