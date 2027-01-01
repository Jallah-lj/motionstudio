import { soundRole } from '../engine/production'
import { cutTime } from '../engine/ripple-operations'
import type { Range } from '../engine/ripple-operations'
import { useEditorStore } from '../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import { useTimelineStore } from '../stores/timeline-store'

/** Takes what was said at these moments out of the video: picture, voice and captions. Music plays on. */
export function cutMoments(stretches: readonly Range[]): void {
  const { project, editScene } = useProjectStore.getState()
  const before = selectActiveScene(useProjectStore.getState()).durationFrames
  useTimelineStore.getState().settle()
  useEditorStore.getState().setPlaying(false)
  editScene((scene) => cutTime(scene, stretches, project, (clip) => soundRole(project, clip) === 'voice'))
  useSelectionStore.getState().clearSelection()
  const { durationFrames } = selectActiveScene(useProjectStore.getState())
  const { currentFrame, setFrame, notify } = useEditorStore.getState()
  const gone = (before - durationFrames) / project.fps
  if (currentFrame >= durationFrames) setFrame(durationFrames - 1, durationFrames)
  if (gone > 0) notify('success', `The video is ${gone.toFixed(1)} s shorter. Undo brings it back.`)
  else notify('info', 'That could not be cut. At least a moment of the video has to stay.')
}
