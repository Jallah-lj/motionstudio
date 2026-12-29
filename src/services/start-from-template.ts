import { resolveLayerAtFrame, isOnScreen } from '../engine/animation'
import { layerBounds } from '../engine/geometry'
import { isPhotoSlot, photoSlots } from '../engine/picture-frames'
import type { Project } from '../engine/types'
import { addMedia, mediaBlob } from '../media/media-library'
import { useEditorStore } from '../stores/editor-store'
import { createId } from '../utils/id'
import { startNewProject } from './project-session'

/**
 * A moment that shows what the edit is about: edits often start from nothing. The
 * earliest one with the most to see, where a space for a photo counts for more.
 */
export function tellingFrame(project: Project): number {
  const [{ layers, durationFrames }] = project.scenes
  const visible = layers.filter((layer) => layer.visible)
  const toSee = (frame: number) =>
    visible.reduce((total, layer) => {
      if (!isOnScreen(layer, frame) || frame < layer.inFrame + (layer.enter?.frames ?? 0)) return total
      const shown = resolveLayerAtFrame(layer, frame)
      if (shown.scale < 0.1) return total
      // What is still flying in is mostly beside the canvas; a backdrop larger than the canvas is not.
      const { x, y, width, height } = layerBounds(shown)
      const inside = Math.max(0, Math.min(x + width, project.width) - Math.max(x, 0)) * Math.max(0, Math.min(y + height, project.height) - Math.max(y, 0))
      const share = inside / Math.max(1, Math.min(width * height, project.width * project.height))
      return share < 0.8 ? total : total + shown.opacity * (isPhotoSlot(layer) ? 3 : 1)
    }, 0)
  let best = { frame: 0, score: toSee(0) }
  for (let step = 1; step < 40; step += 1) {
    const frame = Math.round((step / 40) * (durationFrames - 1))
    const score = toSee(frame)
    // A little more to see is not worth a later moment.
    if (score > best.score * 1.1) best = { frame, score }
  }
  return best.frame
}

/** Opens a shared template as a new project of this person. The shared one never changes. */
export async function startFromTemplate(template: Project): Promise<void> {
  const { notify } = useEditorStore.getState()
  try {
    // The share page only held the videos for the visit; now they belong to a project here.
    for (const { id } of template.videoAssets) {
      const blob = mediaBlob(id)
      if (blob) await addMedia(id, blob)
    }
    const now = new Date().toISOString()
    await startNewProject({ ...template, id: createId(), createdAt: now, updatedAt: now })
    useEditorStore.getState().setFrame(tellingFrame(template), template.scenes[0].durationFrames)
    const slots = template.scenes.reduce((total, scene) => total + photoSlots(scene.layers).length, 0)
    notify('success', slots === 0 ? 'This is your own copy. Change anything you like.' : `This is your own copy. Add ${slots === 1 ? 'your photo or video' : `your ${slots} photos or videos`} to finish it.`)
  } catch (error) {
    console.error('Template could not be opened', error)
    notify('error', 'The template could not be opened. Open its link again to retry.')
  }
}
