import { clamp } from '../utils/math'
import { createAudioClip } from './audio-operations'
import { sanitizeCaptions } from './layer-looks'
import { soundFades } from './layer-transitions'
import type { SoundClip } from './audio-operations'
import type { Layer, Project, Scene, VideoAsset } from './types'
import { framesWithPictures, isRetimed, videoTimeAt } from './clip-timing'

/** Timing rules for video layers. Nothing here touches media elements or decoders. */

export { videoTimeAt }

/** The video a layer shows, when it is part of the project. */
export function videoAssetOf(project: Project, layer: Layer): VideoAsset | undefined {
  return layer.type === 'video' ? project.videoAssets.find((asset) => asset.id === layer.assetId) : undefined
}

/** Long enough to avoid a click where a clip is cut, too short to hear as a fade. */
const CUT_FADE_SECONDS = 0.02

/** The sound of a scene's video layers, as ordinary clips so playback and export treat all sound alike. */
export function videoSoundClips(project: Project, scene: Scene): SoundClip[] {
  return scene.layers.flatMap((layer) => {
    const asset = videoAssetOf(project, layer)
    if (layer.type !== 'video' || !asset?.hasSound || !layer.visible || layer.muted || layer.volume === 0 || layer.still) return []
    const retimed = isRetimed(layer)
    const start = Math.max(layer.inFrame, retimed ? framesWithPictures(layer, asset.durationSeconds, project.fps).start : layer.startFrame)
    // The sound of a retimed clip is worked out in scene time, so it begins at 0 and plays at normal speed.
    const offset = retimed ? 0 : ((start - layer.startFrame) / project.fps) * layer.speed
    const end = Math.min(layer.outFrame ?? scene.durationFrames, scene.durationFrames)
    const duration = Math.min((end - start) / project.fps, retimed ? Infinity : (asset.durationSeconds - offset) / layer.speed)
    if (duration <= CUT_FADE_SECONDS * 2) return []
    const fades = soundFades(scene.layers, layer, scene.durationFrames)
    const fadeIn = clamp(fades.enter / project.fps, CUT_FADE_SECONDS, duration - CUT_FADE_SECONDS)
    const fadeOut = clamp(fades.exit / project.fps, CUT_FADE_SECONDS, duration - fadeIn)
    const { inFrame, startFrame, speed, from, reversed, ramp, enhance } = layer
    return [{
      ...createAudioClip(asset, start), id: layer.id, startFrame: start, speed: retimed ? 1 : speed, offset, duration, volume: layer.volume, fadeIn, fadeOut,
      ...(enhance ? { enhance } : {}),
      ...(retimed ? { timing: { inFrame, startFrame, speed, from, reversed, ramp, fps: project.fps, begins: start } } : {}),
    }]
  })
}

/** Everything that can be heard in a scene. */
export function soundClips(project: Project, scene: Scene): SoundClip[] {
  return scene.layers.some((layer) => layer.type === 'video') ? [...scene.audio, ...videoSoundClips(project, scene)] : scene.audio
}

/** Moves a layer along the timeline, taking its keyframes and video position with it. */
export function shiftLayerInTime(layer: Layer, deltaFrames: number, durationFrames: number): Layer {
  const delta = Math.round(clamp(deltaFrames, -layer.inFrame, durationFrames - 1 - layer.inFrame))
  if (delta === 0) return layer
  const tracks = Object.fromEntries(
    Object.entries(layer.animation.tracks).map(([property, track]) => {
      // Keys pushed before the scene collapse onto its first frame; the latest one is what was showing.
      const byFrame = new Map((track ?? []).map((key) => [Math.max(0, key.frame + delta), key]))
      return [property, [...byFrame].map(([frame, key]) => ({ ...key, frame }))]
    }),
  )
  const outFrame = layer.outFrame === null ? (delta < 0 ? durationFrames + delta : null) : layer.outFrame + delta
  const moved = { ...layer, inFrame: layer.inFrame + delta, outFrame, animation: { tracks } }
  if (moved.type === 'video') return { ...moved, startFrame: moved.startFrame + delta }
  if (moved.type === 'text' && moved.captions) {
    return { ...moved, captions: sanitizeCaptions(moved.captions.map((cue) => ({ ...cue, start: cue.start + delta, end: cue.end + delta, ...(cue.words ? { words: cue.words.map((start) => start + delta) } : {}) }))) }
  }
  return moved
}
