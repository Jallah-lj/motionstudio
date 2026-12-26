import { rampClip, reverseClip } from '../engine/clip-timing'
import { updateLayer } from '../engine/layer-operations'
import { closeGaps, freezeFrame, isClip, retimeLayer, rippleDelete, rippleDeleteSound, rippleMove, rippleTrim } from '../engine/ripple-operations'
import type { Layer, Scene, SpeedPoint } from '../engine/types'
import { LIMITS } from '../engine/types'
import { useEditorStore } from '../stores/editor-store'
import { selectActiveScene, selectLayers, useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import { useTimelineStore } from '../stores/timeline-store'

/** Edits to clips that can take the rest of the timeline along. */

const HOLD_SECONDS = 2

/** Applies an edit and lets the clips glide to their new places. */
function edit(change: (scene: Scene) => Scene, coalesceKey?: string): void {
  useTimelineStore.getState().settle()
  useProjectStore.getState().editScene(change, { coalesceKey })
  // The scene may have become shorter than where the playhead was.
  const { currentFrame, setFrame } = useEditorStore.getState()
  const { durationFrames } = selectActiveScene(useProjectStore.getState())
  if (currentFrame >= durationFrames) setFrame(durationFrames - 1, durationFrames)
}

/** Whether dragging this layer rearranges the film. Titles and stickers always move freely. */
export function followsMagnet(layer: Layer): boolean {
  return useTimelineStore.getState().magnetic && isClip(layer, useProjectStore.getState().project)
}

/** Deletes the selection and closes the gap. Returns false when nothing was selected. */
export function rippleDeleteSelection(): boolean {
  const { selectedIds, selectedAudioId } = useSelectionStore.getState()
  const { project } = useProjectStore.getState()
  if (selectedIds.length > 0) edit((scene) => rippleDelete(scene, selectedIds, project))
  else if (selectedAudioId) edit((scene) => rippleDeleteSound(scene, selectedAudioId, project.fps))
  else return false
  return true
}

export function trimWithRipple(id: string, side: 'start' | 'end', delta: number): void {
  edit((scene) => rippleTrim(scene, id, side, delta, useProjectStore.getState().project))
}

export function moveWithRipple(id: string, delta: number): void {
  edit((scene) => rippleMove(scene, id, delta, useProjectStore.getState().project))
}

export function closeAllGaps(): void {
  edit((scene) => closeGaps(scene, useProjectStore.getState().project))
}

/** With the magnet on, a clip that gets longer or shorter moves the ones after it. */
function retime(id: string, change: (layer: Layer, scene: Scene) => Layer, coalesceKey?: string): void {
  const layer = selectLayers(useProjectStore.getState()).find((candidate) => candidate.id === id)
  if (layer) edit((scene) => retimeLayer(scene, id, (candidate) => change(candidate, scene), followsMagnet(layer)), coalesceKey)
}

export function setClipSpeed(id: string, speed: number): void {
  retime(id, (layer) => updateLayer([layer], id, { speed })[0])
}

export function setSpeedCurve(id: string, points: readonly SpeedPoint[] | null, coalesceKey?: string): void {
  const { fps } = useProjectStore.getState().project
  retime(id, (layer, scene) => (layer.type === 'video' ? rampClip(layer, points, fps, scene.durationFrames) : layer), coalesceKey)
}

export function reverseVideo(id: string): void {
  const { fps } = useProjectStore.getState().project
  useProjectStore.getState().editScene((scene) => ({ ...scene, layers: scene.layers.map((layer) => (layer.id === id && layer.type === 'video' ? reverseClip(layer, fps, scene.durationFrames) : layer)) }))
}

/** Holds the picture at the playhead for two seconds and selects the still, so its length can be changed right away. */
export function freezeAtPlayhead(id: string): boolean {
  const { currentFrame, notify } = useEditorStore.getState()
  const { fps } = useProjectStore.getState().project
  const scene = selectActiveScene(useProjectStore.getState())
  if (scene.layers.length + 2 > LIMITS.layersPerScene) {
    notify('error', `A scene can contain at most ${LIMITS.layersPerScene} layers.`)
    return false
  }
  const result = freezeFrame(scene, id, currentFrame, HOLD_SECONDS * fps, fps)
  if (!result) {
    notify('info', 'Move the playhead onto the video, to the picture you want to hold.')
    return false
  }
  edit(() => result.scene)
  useSelectionStore.getState().setSelection([result.still.id])
  return true
}
