import { croppedOpen } from './canvas-cover'
import { outsideCanvas } from './geometry'
import { gapsBetweenClips } from './ripple-operations'
import { photoSlots } from './picture-frames'
import type { Project, Scene, VideoLayer } from './types'

/** Only check layers used by this output. Animated entrances may begin outside the frame. */
export function checkExport(project: Project, scene: Scene, hasVideo: (id: string) => boolean, includeAudio = true) {
  const missing = new Set<string>()
  const outside: string[] = []
  const visible = scene.layers.filter((layer) => layer.visible && layer.inFrame < scene.durationFrames)
  for (const layer of visible) {
    if (layer.type === 'video' && (!project.videoAssets.some((asset) => asset.id === layer.assetId) || !hasVideo(layer.assetId))) missing.add(layer.name)
    if (layer.type === 'image' && !project.assets.some((asset) => asset.id === layer.assetId)) missing.add(layer.name)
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
  const slots = photoSlots(visible).length
  const notes = []
  if (!visible.length) notes.push('No visible layers. Only the background will appear.')
  if (slots) notes.push(slots === 1 ? '1 place still needs your own photo or video.' : slots + ' places still need your own photos or videos.')
  if (outside.length) notes.push('Outside the canvas: ' + outside.join(', ') + '. Select the layer and choose Move into canvas.')
  if (missing.size) notes.unshift('Missing media: ' + [...missing].join(', ') + '. Restore or remove these clips to export.')
  const open = visible.filter((layer): layer is VideoLayer => layer.type === 'video' && !layer.locked && croppedOpen(layer, project))
  if (open.length) notes.push('The canvas shows around ' + open.map(({ name }) => name).join(', ') + ' because of the crop.')
  // A film of photos may pause on purpose; between videos an empty moment is what a cut left behind.
  const gaps = visible.some(({ type }) => type === 'video') ? gapsBetweenClips(scene, project).length : 0
  if (gaps) notes.push(gaps === 1 ? 'Nothing shows for a moment between two clips.' : `Nothing shows for a moment in ${gaps} places between clips.`)
  return { notes, blocked: missing.size > 0, open: open.map(({ id }) => id), gaps }
}
