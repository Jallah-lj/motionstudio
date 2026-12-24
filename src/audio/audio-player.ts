import type { Project, Scene } from '../engine/types'
import { loadSceneAudio } from './audio-buffers'
import { scheduleScene } from './mixer'

/** Plays a scene's sound alongside the playhead. The picture keeps time; sound starts wherever it has got to. */
export class AudioPlayer {
  private context: AudioContext | null = null
  private sources: AudioScheduledSourceNode[] = []
  private run = 0

  /** `position` returns the current time in the scene, in seconds. */
  async play(project: Project, scene: Scene, position: () => number): Promise<void> {
    this.stop()
    if (scene.audio.length === 0 || typeof AudioContext === 'undefined') return
    const run = this.run
    const context = (this.context ??= new AudioContext({ latencyHint: 'interactive' }))
    // Stays pending until the visitor has clicked somewhere, which is what browsers require.
    const ready = context.state === 'running' ? null : context.resume()
    const { buffers } = await loadSceneAudio(project, scene)
    await ready
    if (run !== this.run) return
    this.sources = scheduleScene(context, scene, project.fps, buffers, position())
  }

  stop(): void {
    this.run += 1
    for (const source of this.sources) source.stop()
    this.sources = []
  }

  dispose(): void {
    this.stop()
    void this.context?.close()
    this.context = null
  }
}

let previewContext: AudioContext | null = null
let previewSource: AudioBufferSourceNode | null = null

export function stopSoundPreview(): void {
  previewSource?.stop()
  previewSource = null
}

/** Plays one sound on its own, replacing any other preview. */
export async function previewSound(buffer: AudioBuffer, onEnded: () => void): Promise<void> {
  stopSoundPreview()
  previewContext ??= new AudioContext()
  if (previewContext.state !== 'running') await previewContext.resume()
  const source = previewContext.createBufferSource()
  source.buffer = buffer
  source.connect(previewContext.destination)
  source.onended = onEnded
  source.start()
  previewSource = source
}
