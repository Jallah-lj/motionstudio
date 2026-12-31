import { slowSounds } from '../engine/slow-motion'
import type { Project, Scene } from '../engine/types'
import { soundClips } from '../engine/video-operations'
import { loadSounds } from './audio-buffers'
import { scheduleSounds } from './mixer'

/** Sound is decoded this many seconds at a time, so long videos need little memory... */
const PIECE_SECONDS = 15
/** ...and the next piece is fetched this long before it is needed. */
const AHEAD_SECONDS = 8

/** Plays a scene's sound alongside the playhead. The picture keeps time; sound starts wherever it has got to. */
export class AudioPlayer {
  private context: AudioContext | null = null
  private sources: AudioScheduledSourceNode[] = []
  private run = 0
  private meter: AnalyserNode | null = null
  private readonly wave = new Float32Array(1024)

  /** How loud it is right now, from 0 to 1 and beyond where the sound would distort. */
  level(): number {
    if (!this.meter || this.sources.length === 0) return 0
    this.meter.getFloatTimeDomainData(this.wave)
    let peak = 0
    for (const sample of this.wave) peak = Math.max(peak, Math.abs(sample))
    return peak
  }

  /** Everything goes past the meter on its way out. */
  private output(context: AudioContext): AudioNode {
    if (!this.meter) {
      this.meter = context.createAnalyser()
      this.meter.fftSize = this.wave.length
      this.meter.connect(context.destination)
    }
    return this.meter
  }

  /** `position` returns the current time in the scene, in seconds as it is played: at half speed the scene lasts twice as long. */
  async play(source: Project, scene: Scene, position: () => number, speed = 1): Promise<void> {
    this.stop()
    const project = { ...source, fps: source.fps * speed }
    const clips = slowSounds(soundClips(source, scene), speed)
    if (clips.length === 0 || typeof AudioContext === 'undefined') return
    const run = this.run
    const context = (this.context ??= new AudioContext({ latencyHint: 'interactive' }))
    // Stays pending until the visitor has clicked somewhere, which is what browsers require.
    const ready = context.state === 'running' ? null : context.resume()
    const { fps } = project
    const end = scene.durationFrames / fps
    let to = Math.min(end, position() + PIECE_SECONDS)
    const first = await loadSounds(project, clips, position(), to)
    await ready
    if (run !== this.run) return
    const from = position()
    const startedAt = context.currentTime
    this.sources = scheduleSounds(context, clips, fps, first.sounds, from, to, startedAt, this.output(context))
    while (to < end) {
      const next = Math.min(end, to + PIECE_SECONDS)
      const { sounds } = await loadSounds(project, clips, to, next)
      if (run !== this.run) return
      this.sources.push(...scheduleSounds(context, clips, fps, sounds, to, next, startedAt + to - from, this.output(context)))
      to = next
      const wait = startedAt + to - from - AHEAD_SECONDS - context.currentTime
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, wait * 1000)))
      if (run !== this.run) return
    }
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
    this.meter = null
  }
}

let previewContext: AudioContext | null = null
let previewSource: AudioBufferSourceNode | null = null

let musicPreview: HTMLAudioElement | null = null

export function beginMusicPreview(audio: HTMLAudioElement) {
  if (musicPreview === audio) return
  stopSoundPreview()
  musicPreview = audio
  audio.addEventListener('pause', () => {
    if (musicPreview === audio && audio.paused) musicPreview = null
  }, { once: true })
}

export function stopSoundPreview(): void {
  musicPreview?.pause()
  musicPreview = null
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
