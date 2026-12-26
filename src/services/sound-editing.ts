import { loadPiece } from '../audio/audio-buffers'
import type { Samples } from '../audio/sound-processing'
import type { SoundClip } from '../engine/audio-operations'
import { frameAtSource, sourceSeconds } from '../engine/clip-timing'
import { cutOut } from '../engine/ripple-operations'
import { changesSamples, duckUnder, findSound, levelFor, NO_ENHANCE, pausesBetween, sanitizeLevels, silenceThreshold } from '../engine/sound-settings'
import type { Stretch } from '../engine/sound-settings'
import { LIMITS } from '../engine/types'
import type { AudioAsset, AudioClip, Project, VideoAsset } from '../engine/types'
import { soundClips } from '../engine/video-operations'
import { useEditorStore } from '../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import { useTimelineStore } from '../stores/timeline-store'
import { createId } from '../utils/id'

/** Edits to sounds that listen to them first. */

/** Enough to judge speech and loudness, and a third of the memory. */
const LISTEN_RATE = 16_000
/** Videos are read in stretches, so long ones need little memory. */
const STRETCH_SECONDS = 30

const assetOf = (project: Project, id: string): AudioAsset | VideoAsset | undefined => project.audioAssets.find((asset) => asset.id === id) ?? project.videoAssets.find((asset) => asset.id === id)

/** All channels of a part of a file mixed into one, at a low rate. */
async function listen(asset: AudioAsset | VideoAsset, from: number, to: number): Promise<Samples> {
  const result = new Float32Array(Math.max(1, Math.round((to - from) * LISTEN_RATE)))
  for (let start = from; start < to; start += STRETCH_SECONDS) {
    const { buffer, start: begins } = await loadPiece(asset, start, Math.min(to, start + STRETCH_SECONDS))
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, channel) => buffer.getChannelData(channel))
    const step = buffer.sampleRate / LISTEN_RATE
    const first = Math.round((start - from) * LISTEN_RATE)
    const last = Math.min(result.length, first + STRETCH_SECONDS * LISTEN_RATE)
    for (let i = first; i < last; i += 1) {
      const at = (from + i / LISTEN_RATE - begins) * buffer.sampleRate
      let sum = 0
      let count = 0
      for (let j = Math.max(0, Math.floor(at)); j < Math.min(buffer.length, at + step); j += 1) {
        for (const channel of channels) sum += channel[j]
        count += channels.length
      }
      result[i] = count > 0 ? sum / count : 0
    }
  }
  return result
}

/** The part of its file a sound uses. */
function usedPart(clip: SoundClip): Stretch {
  const { timing, offset, duration, speed = 1 } = clip
  if (!timing) return { from: offset, to: offset + duration * speed }
  const ends = [offset, offset + duration].map((seconds) => Math.max(0, sourceSeconds(timing, timing.begins + seconds * timing.fps, timing.fps)))
  return { from: Math.min(...ends), to: Math.max(...ends) }
}

/** The seconds of the scene at which a moment of the file is heard. */
function heardAt(clip: SoundClip, seconds: number, fps: number): number {
  return clip.timing ? frameAtSource(clip.timing, seconds, clip.timing.fps) / fps : clip.startFrame / fps + (seconds - clip.offset) / (clip.speed ?? 1)
}

function soundById(id: string): { project: Project; clip: SoundClip; asset: AudioAsset | VideoAsset } | null {
  const state = useProjectStore.getState()
  const clip = soundClips(state.project, selectActiveScene(state)).find((candidate) => candidate.id === id)
  const asset = clip && assetOf(state.project, clip.assetId)
  return clip && asset ? { project: state.project, clip, asset } : null
}

const working = new Set<string>()

/** Runs one of these edits, which take a moment, and says so when it fails. */
async function run(id: string, edit: () => Promise<void>): Promise<void> {
  if (working.has(id)) return
  working.add(id)
  try {
    await edit()
  } catch (error) {
    console.warn('A sound could not be edited', error)
    useEditorStore.getState().notify('error', 'This sound could not be read.')
  } finally {
    working.delete(id)
  }
}

const UNHEARD = 'Turn the sound on first. It is muted or has no volume.'

/** Brings a sound to the usual loudness, whatever the recording was like. */
export function evenLevel(id: string): Promise<void> {
  return run(id, async () => {
    const { notify } = useEditorStore.getState()
    const found = soundById(id)
    if (!found) return void notify('info', UNHEARD)
    const { clip, asset } = found
    const { from, to } = usedPart(clip)
    let samples = await listen(asset, from, to)
    // What will be heard counts, not the file.
    if (changesSamples(clip.enhance)) samples = (await (await import('../audio/enhance-client')).enhanceOffThread([samples], LISTEN_RATE, clip.enhance))[0]
    const level = levelFor(samples, LISTEN_RATE)
    if (level === null) return void notify('info', 'There is nothing to hear in this part.')
    const enhance = { ...(clip.enhance ?? NO_ENHANCE), level }
    const { updateAudioClip, updateLayer, project } = useProjectStore.getState()
    if (project.scenes.some((scene) => scene.audio.some((sound) => sound.id === id))) updateAudioClip(id, { enhance })
    else updateLayer(id, { enhance })
    notify('success', Math.abs(level) < 0.5 ? 'This sound already has a good loudness.' : `Made it ${Math.abs(level).toFixed(1)} dB ${level > 0 ? 'louder' : 'quieter'}.`)
  })
}

/** Music from the library is not something to make room for. */
const isBackground = (project: Project, clip: SoundClip) => project.audioAssets.some((asset) => asset.id === clip.assetId && asset.credit !== undefined)

/** Lowers a sound wherever one of the others can be heard. */
export function lowerUnderSpeech(id: string): Promise<void> {
  return run(id, async () => {
    const { notify } = useEditorStore.getState()
    const found = soundById(id)
    if (!found) return void notify('info', UNHEARD)
    const { project, clip } = found
    const { fps } = project
    const others = soundClips(project, selectActiveScene(useProjectStore.getState())).filter((other) => other.id !== id && !isBackground(project, other))
    if (others.length === 0) return void notify('info', 'Add a voice or a video with sound first. This sound then gets quieter under it.')
    const start = clip.startFrame / fps
    const heard: Stretch[] = []
    for (const other of others) {
      const asset = assetOf(project, other.assetId)
      if (!asset) continue
      const { from, to } = usedPart(other)
      const samples = await listen(asset, from, to)
      for (const sound of findSound(samples, LISTEN_RATE, { threshold: silenceThreshold(samples, LISTEN_RATE) })) {
        const ends = [heardAt(other, from + sound.from, fps), heardAt(other, from + sound.to, fps)]
        heard.push({ from: clip.offset + Math.min(...ends) - start, to: clip.offset + Math.max(...ends) - start })
      }
    }
    heard.sort((a, b) => a.from - b.from)
    const levels = sanitizeLevels(duckUnder(heard, { from: clip.offset, to: clip.offset + clip.duration }))
    if (!levels) return void notify('info', 'Nothing is heard over this sound, so it stays as it is.')
    useProjectStore.getState().updateAudioClip(id, { levels })
    notify('success', 'This sound now gets quieter whenever something else is heard. Drag the points on the timeline to change it.')
  })
}

function report(count: number, seconds: number): void {
  useEditorStore.getState().notify('success', `Cut out ${count} pause${count === 1 ? '' : 's'}, ${seconds.toFixed(1)} s in all.`)
}

async function findPauses(asset: AudioAsset | VideoAsset, { from, to }: Stretch): Promise<Stretch[]> {
  const samples = await listen(asset, from, to)
  const sounds = findSound(samples, LISTEN_RATE, { threshold: silenceThreshold(samples, LISTEN_RATE) })
  if (sounds.length === 0) return []
  return pausesBetween(sounds, to - from).map((pause) => ({ from: from + pause.from, to: from + pause.to }))
}

/** Removes the silent parts of a recording; what is left follows on directly. */
export function cutPauses(id: string): Promise<void> {
  return run(id, async () => {
    const { notify } = useEditorStore.getState()
    const found = soundById(id)
    if (!found) return void notify('info', UNHEARD)
    const part = usedPart(found.clip)
    const pauses = await findPauses(found.asset, part)
    if (pauses.length === 0) return void notify('info', 'No pauses were found.')
    const { fps } = found.project
    let cut = 0
    useTimelineStore.getState().settle()
    useProjectStore.getState().editScene((scene) => {
      const clip = scene.audio.find((candidate) => candidate.id === id)
      if (!clip) return scene
      const pieces: AudioClip[] = []
      let at = part.from
      let startFrame = clip.startFrame
      for (const pause of [...pauses, { from: part.to, to: part.to }]) {
        const duration = pause.from - at
        if (duration >= LIMITS.minClipSeconds) {
          const first = pieces.length === 0
          // A few milliseconds of fading keep the cuts from clicking.
          const fade = Math.min(0.01, duration / 2)
          pieces.push({ ...clip, id: first ? clip.id : createId(), startFrame: Math.round(startFrame), offset: at, duration, fadeIn: first ? Math.min(clip.fadeIn, duration - fade) : fade, fadeOut: fade })
          startFrame += duration * fps
        }
        at = pause.to
      }
      if (pieces.length === 0 || scene.audio.length - 1 + pieces.length > LIMITS.audioClipsPerScene) return scene
      cut = pauses.reduce((total, { from, to }) => total + to - from, 0)
      return { ...scene, audio: scene.audio.flatMap((candidate) => (candidate.id === id ? pieces : [candidate])) }
    })
    if (cut > 0) report(pauses.length, cut)
  })
}

/** Removes the parts of a video in which nobody speaks. The clips close up. */
export function cutPausesFromVideo(id: string): Promise<void> {
  return run(id, async () => {
    const { notify } = useEditorStore.getState()
    const found = soundById(id)
    if (!found) return void notify('info', UNHEARD)
    const { clip, asset, project } = found
    const pauses = await findPauses(asset, usedPart(clip))
    const stretches = pauses
      .map(({ from, to }) => [from, to].map((seconds) => Math.round(heardAt(clip, seconds, project.fps) * project.fps)).sort((a, b) => a - b))
      .map(([from, to]) => ({ from, to }))
      .filter(({ from, to }) => to > from)
    if (stretches.length === 0) return void notify('info', 'No pauses were found.')
    useTimelineStore.getState().settle()
    useProjectStore.getState().editScene((scene) => cutOut(scene, id, stretches, project))
    useSelectionStore.getState().clearSelection()
    report(stretches.length, stretches.reduce((total, { from, to }) => total + to - from, 0) / project.fps)
  })
}

const BLEND_SECONDS = 1

/** Lets a sound fade out while the next one fades in. */
export function blendWithNext(id: string): void {
  const { notify } = useEditorStore.getState()
  const { project, editScene } = useProjectStore.getState()
  const { fps } = project
  const { audio } = selectActiveScene(useProjectStore.getState())
  const clip = audio.find((candidate) => candidate.id === id)
  const next = clip && audio.filter((candidate) => candidate.id !== id && candidate.startFrame > clip.startFrame).sort((a, b) => a.startFrame - b.startFrame)[0]
  if (!clip || !next) return void notify('info', 'Put another sound after this one first.')
  const seconds = Math.min(BLEND_SECONDS, clip.duration / 2, next.duration / 2)
  const startFrame = Math.max(clip.startFrame + 1, Math.round(clip.startFrame + (clip.duration - seconds) * fps))
  const overlap = Math.min(seconds, clip.startFrame / fps + clip.duration - startFrame / fps)
  useTimelineStore.getState().settle()
  editScene((scene) => ({
    ...scene,
    audio: scene.audio.map((sound) => (sound.id === clip.id ? { ...sound, fadeOut: overlap, fadeIn: Math.min(sound.fadeIn, sound.duration - overlap) } : sound.id === next.id ? { ...sound, startFrame, fadeIn: overlap, fadeOut: Math.min(sound.fadeOut, sound.duration - overlap) } : sound)),
  }))
  notify('success', `“${clip.name}” now fades into “${next.name}”.`)
}
