import { planClip } from '../engine/audio-operations'
import type { Project, Scene } from '../engine/types'
import { loadSceneAudio, MIX_SAMPLE_RATE } from './audio-buffers'

/**
 * Schedules a scene's clips on any audio context, starting `from` seconds into
 * the scene. Playback and export share this, so they sound the same.
 */
export function scheduleScene(
  context: BaseAudioContext,
  scene: Scene,
  fps: number,
  buffers: ReadonlyMap<string, AudioBuffer>,
  from: number,
): AudioScheduledSourceNode[] {
  const now = context.currentTime
  return scene.audio.flatMap((clip) => {
    const buffer = buffers.get(clip.assetId)
    const plan = buffer && planClip(clip, fps, from, scene.durationFrames / fps)
    if (!plan) return []
    const source = context.createBufferSource()
    source.buffer = buffer
    const gain = context.createGain()
    plan.gain.forEach(({ at, value }, index) => {
      if (index === 0) gain.gain.setValueAtTime(value, now + at)
      else gain.gain.linearRampToValueAtTime(value, now + at)
    })
    source.connect(gain).connect(context.destination)
    source.start(now + plan.delay, plan.offset, plan.length)
    source.onended = () => gain.disconnect()
    return [source]
  })
}

export interface MixedAudio {
  sampleRate: number
  channels: Float32Array<ArrayBuffer>[]
}

/** Renders the whole scene's sound to stereo samples, or null when there is nothing to hear. */
export async function mixScene(project: Project, scene: Scene): Promise<{ audio: MixedAudio | null; failed: string[] }> {
  if (!scene.audio.some((clip) => planClip(clip, project.fps, 0, scene.durationFrames / project.fps))) return { audio: null, failed: [] }
  const { buffers, failed } = await loadSceneAudio(project, scene)
  const length = Math.ceil((scene.durationFrames / project.fps) * MIX_SAMPLE_RATE)
  const context = new OfflineAudioContext(2, length, MIX_SAMPLE_RATE)
  if (scheduleScene(context, scene, project.fps, buffers, 0).length === 0) return { audio: null, failed }
  const mix = await context.startRendering()
  return { audio: { sampleRate: MIX_SAMPLE_RATE, channels: [mix.getChannelData(0), mix.getChannelData(1)] }, failed }
}
