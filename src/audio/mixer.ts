import { planClip } from '../engine/audio-operations'
import { slowSounds } from '../engine/slow-motion'
import type { SoundClip } from '../engine/audio-operations'
import type { Project, Scene } from '../engine/types'
import { soundClips } from '../engine/video-operations'
import { loadSounds, MIX_SAMPLE_RATE } from './audio-buffers'
import type { LoadedSound } from './audio-buffers'

/**
 * Schedules the sounds between two moments of a scene on any audio context, so
 * that `from` is heard at context time `at`. Playback and export share this, so
 * they sound the same.
 */
export function scheduleSounds(
  context: BaseAudioContext,
  clips: readonly SoundClip[],
  fps: number,
  sounds: ReadonlyMap<string, LoadedSound>,
  from: number,
  to: number,
  at: number,
  output: AudioNode = context.destination,
): AudioScheduledSourceNode[] {
  // Too late for the beginning: join in where the scene has got to by now.
  const late = Math.max(0, context.currentTime - at)
  return clips.flatMap((clip) => {
    const sound = sounds.get(clip.id)
    const plan = sound && planClip(clip, fps, from + late, to)
    if (!plan) return []
    const source = context.createBufferSource()
    source.buffer = sound.buffer
    source.playbackRate.value = plan.speed
    const gain = context.createGain()
    plan.gain.forEach((point, index) => {
      if (index === 0) gain.gain.setValueAtTime(point.value, at + late + point.at)
      else gain.gain.linearRampToValueAtTime(point.value, at + late + point.at)
    })
    source.connect(gain).connect(output)
    source.start(at + late + plan.delay, Math.max(0, plan.offset - sound.start), plan.length * plan.speed)
    source.onended = () => gain.disconnect()
    return [source]
  })
}

/** A scene's whole sound, rendered in pieces so its length doesn't matter. */
export interface SceneMix {
  sampleRate: number
  channelCount: number
  /** Seconds. */
  duration: number
  render(from: number, to: number): Promise<Float32Array<ArrayBuffer>[]>
  /** Names of sounds that could not be read so far. */
  failed: ReadonlySet<string>
}

/** Null when there is nothing to hear. `sounds` defaults to every sound in the scene. `speed` below 1 is slow motion. */
export function openSceneMix(source: Project, scene: Scene, sounds: readonly SoundClip[] = soundClips(source, scene), sampleRate = MIX_SAMPLE_RATE, channelCount = 2, speed = 1): SceneMix | null {
  const project = { ...source, fps: source.fps * speed }
  const clips = slowSounds(sounds, speed)
  const duration = scene.durationFrames / project.fps
  if (!clips.some((clip) => planClip(clip, project.fps, 0, duration))) return null
  const failed = new Set<string>()
  return {
    sampleRate,
    channelCount,
    duration,
    failed,
    async render(from, to) {
      const loaded = await loadSounds(project, clips, from, to)
      for (const name of loaded.failed) failed.add(name)
      const context = new OfflineAudioContext(channelCount, Math.max(1, Math.round((to - from) * sampleRate)), sampleRate)
      scheduleSounds(context, clips, project.fps, loaded.sounds, from, to, 0)
      const mix = await context.startRendering()
      return Array.from({ length: channelCount }, (_, channel) => mix.getChannelData(channel))
    },
  }
}
