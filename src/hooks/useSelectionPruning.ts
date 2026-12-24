import { useEffect } from 'react'
import { selectActiveScene, selectLayers, useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'

/** Keeps layer and keyframe selection consistent with the document after deletes, undo/redo and project switches. */
export function useSelectionPruning(): void {
  const layers = useProjectStore(selectLayers)
  const audio = useProjectStore((state) => selectActiveScene(state).audio)
  useEffect(() => {
    const selection = useSelectionStore.getState()
    selection.pruneSelection(new Set(layers.map((layer) => layer.id)))
    const byId = new Map(layers.map((layer) => [layer.id, layer]))
    selection.pruneKeyframes(
      (ref) => byId.get(ref.layerId)?.animation.tracks[ref.property]?.some((key) => key.id === ref.keyframeId) ?? false,
    )
  }, [layers])
  useEffect(() => {
    const { selectedAudioId, selectAudio } = useSelectionStore.getState()
    if (selectedAudioId && !audio.some((clip) => clip.id === selectedAudioId)) selectAudio(null)
  }, [audio])
}
