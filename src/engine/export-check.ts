import { outsideCanvas } from './geometry'
import { isPhotoSlot } from './picture-frames'
import type { Project, Scene } from './types'

/** Only check layers used by this output. Animated entrances may begin outside the frame. */
export function checkExport(project: Project, scene: Scene, hasVideo: (id: string) => boolean, includeAudio = true) {
  const missing = new Set<string>()
  const outside: string[] = []
  let slots = 0
  const visible = scene.layers.filter((layer) => layer.visible && layer.inFrame < scene.durationFrames)
  for (const layer of visible) {
    if (layer.type === 'video' && (!project.videoAssets.some((asset) => asset.id === layer.assetId) || !hasVideo(layer.assetId))) missing.add(layer.name)
    if (layer.type === 'image' && !project.assets.some((asset) => asset.id === layer.assetId)) missing.add(layer.name)
    if (isPhotoSlot(layer)) slots++
    const { x, y, width, height, scale, rotation } = layer.animation.tracks
    if (!layer.enter && !layer.exit && ![x, y, width, height, scale, rotation].some((track) => track?.length) && outsideCanvas(layer, project)) {
      outside.push(layer.name)
    }
  }
  if (includeAudio) {
    for (const clip of scene.audio) {
      if (!clip.muted && clip.startFrame < scene.durationFrames && !project.audioAssets.some((asset) => asset.id === clip.assetId)) missing.add('Audio clip')
    }
  }
  const notes = []
  if (!visible.length) notes.push('No visible layers. Only the background will appear.')
  if (slots) notes.push(slots === 1 ? '1 photo placeholder is still empty.' : slots + ' photo placeholders are still empty.')
  if (outside.length) notes.push('Outside the canvas: ' + outside.join(', ') + '. Select the layer and choose Move into canvas.')
  if (missing.size) notes.unshift('Missing media: ' + [...missing].join(', ') + '. Restore or remove these clips to export.')
  return { notes, blocked: missing.size > 0 }
}
