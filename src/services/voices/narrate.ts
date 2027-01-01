import { bytesToBase64 } from '../../audio/audio-data'
import { MUSIC_RATE } from '../../audio/music/instruments'
import { resampleAt } from '../../audio/sound-processing'
import { createAudioClip } from '../../engine/audio-operations'
import { captionLength, createCaptionLayer, wordsToCaptions } from '../../engine/captions'
import type { SpokenWord } from '../../engine/captions'
import { BREATH, buildScriptVideo, readingSeconds, sentencesOf, spokenGroups, spokenWords } from '../../engine/narration'
import { photoSlots, replacePictures } from '../../engine/picture-frames'
import { LIMITS } from '../../engine/types'
import type { AudioAsset, AudioClip, CaptionCue, CaptionStyle, ImageAsset, VideoAsset } from '../../engine/types'
import type { GenreId } from '../../audio/music/genres'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { createId } from '../../utils/id'
import { withExamples } from '../example-pictures'
import { importImageFile } from '../image-import'
import { importVideoFile } from '../media-import'
import { makeSong, newSeed, pack } from '../music/made-songs'
import { startNewProject } from '../project-session'
import { speak } from './speak'
import type { Speech, SpeakProgress } from './speak'

export interface VoiceChoice {
  voice: string
  speed: number
}

const secondsOf = ({ samples, rate }: Speech) => samples.length / rate
const short = (text: string) => (text.length > 40 ? `${text.slice(0, 38).trim()}…` : text)

async function voiceAsset({ samples, rate }: Speech, text: string): Promise<AudioAsset> {
  const length = Math.max(1, Math.round((samples.length * MUSIC_RATE) / rate))
  const sound = rate === MUSIC_RATE ? samples : resampleAt(samples, Float64Array.from({ length }, (_, index) => (index * rate) / MUSIC_RATE), 1, length)
  const { bytes, mimeType } = await pack([sound, sound])
  // The name says what it is for: the mixer lowers the music under everything called "Voice".
  return { id: createId(), name: `Voice: ${short(text)}`.slice(0, LIMITS.nameLength), mimeType, durationSeconds: sound.length / MUSIC_RATE, dataUrl: `data:${mimeType};base64,${bytesToBase64(bytes)}` }
}

/** Adds sounds in one step, and makes the video longer where they need it. */
function putVoices(voices: readonly { asset: AudioAsset; start: number }[], cues: CaptionCue[] = [], style: CaptionStyle | null = null): void {
  const store = useProjectStore.getState()
  const { project } = store
  const scene = selectActiveScene(store)
  if (scene.audio.length + voices.length > LIMITS.audioClipsPerScene || project.audioAssets.length + voices.length > LIMITS.audioAssetsPerProject) throw new Error('This project has too many sounds already.')
  const clips: AudioClip[] = voices.map(({ asset, start }) => createAudioClip(asset, start))
  const end = Math.ceil(Math.max(...voices.map(({ asset, start }) => start + asset.durationSeconds * project.fps), ...cues.map((cue) => cue.end)))
  const layer = cues.length > 0 ? createCaptionLayer(project, cues, style) : null
  store.addVoices(voices.map(({ asset }) => asset), clips, Math.min(LIMITS.maxDurationFrames, end), layer)
  if (layer) useSelectionStore.getState().setSelection([layer.id])
  else useSelectionStore.getState().selectAudio(clips[0].id)
}

/** Reads a text aloud from the playhead on. */
export async function readAloud(text: string, choice: VoiceChoice, captions: boolean, onProgress: (progress: SpeakProgress) => void, signal: AbortSignal): Promise<void> {
  const projectId = useProjectStore.getState().project.id
  const from = useEditorStore.getState().currentFrame
  const sentences = sentencesOf(text)
  if (sentences.length === 0) throw new Error('Write something to read first.')
  const spoken = await speak(sentences, choice, onProgress, signal)
  const { project } = useProjectStore.getState()
  if (project.id !== projectId) return
  const words: SpokenWord[] = []
  const pause = Math.round(BREATH * spoken[0].rate)
  const whole = new Float32Array(spoken.reduce((total, { samples }) => total + samples.length + pause, -pause))
  let at = 0
  spoken.forEach((speech, index) => {
    whole.set(speech.samples, at)
    words.push(...spokenWords(sentences[index], from / project.fps + at / speech.rate, secondsOf(speech)))
    at += speech.samples.length + pause
  })
  const asset = await voiceAsset({ samples: whole, rate: spoken[0].rate }, text.trim().replace(/\s+/g, ' '))
  signal.throwIfAborted()
  if (useProjectStore.getState().project.id !== projectId) return
  putVoices([{ asset, start: from }], captions ? wordsToCaptions(words, project.fps, captionLength(project, project.height > project.width)) : [], { motion: 'color', color: '#ffd54a' })
}

/** Gives captions a voice: each sentence is spoken when it is shown. Returns how many are longer than their place. */
export async function readCaptions(cues: readonly CaptionCue[], choice: VoiceChoice, onProgress: (progress: SpeakProgress) => void, signal: AbortSignal): Promise<number> {
  const { project } = useProjectStore.getState()
  const groups = spokenGroups(cues, project.fps)
  const spoken = await speak(groups.map(({ text }) => text), choice, onProgress, signal)
  const voices: { asset: AudioAsset; start: number }[] = []
  let [free, late] = [0, 0]
  for (const [index, speech] of spoken.entries()) {
    // Nobody talks over themselves: a sentence waits until the one before is over.
    const start = Math.max(groups[index].start, free)
    if (start > groups[index].start + project.fps * 0.3) late += 1
    free = Math.ceil(start + secondsOf(speech) * project.fps) + 1
    voices.push({ asset: await voiceAsset(speech, groups[index].text), start })
  }
  signal.throwIfAborted()
  if (useProjectStore.getState().project.id === project.id) putVoices(voices)
  return late
}

export interface ScriptOptions {
  script: string
  title: string
  width: number
  height: number
  /** Null makes a video without a voice, as long as it takes to read. */
  voice: VoiceChoice | null
  captions: boolean
  music: GenreId | null
  files: readonly File[]
}

/** A whole video from a written script: a voice, a picture for every sentence, captions and music. */
export async function startScriptVideo(options: ScriptOptions, tell: (step: string, done?: number) => void, signal: AbortSignal): Promise<number> {
  const sentences = sentencesOf(options.script)
  if (sentences.length === 0) throw new Error('Write or paste a script first.')
  const speech = options.voice
    ? await speak(sentences, options.voice, ({ stage, done }) => tell(stage === 'download' ? 'Getting the voices' : 'Reading the script', done), signal)
    : null
  tell('Laying out the video')
  const fps = 30
  const built = buildScriptVideo({
    title: options.title.trim() || short(sentences[0]), width: options.width, height: options.height, fps, captions: options.captions, style: { motion: 'color', color: '#ffd54a' },
    shots: sentences.map((text, index) => ({ text, seconds: speech ? secondsOf(speech[index]) : readingSeconds(text) })),
  })
  let { project } = built
  const audioAssets: AudioAsset[] = []
  const audio: AudioClip[] = []
  for (const [index, one] of (speech ?? []).entries()) {
    signal.throwIfAborted()
    const asset = await voiceAsset(one, sentences[index])
    audioAssets.push(asset)
    audio.push(createAudioClip(asset, Math.round(built.starts[index] * fps)))
  }
  if (options.files.length > 0) {
    tell('Adding your pictures')
    const pictures = new Map<string, ImageAsset | VideoAsset>()
    const places = photoSlots(project.scenes[0].layers)
    for (const [index, file] of options.files.slice(0, places.length).entries()) {
      const result = await (file.type.startsWith('image/') ? importImageFile(file) : importVideoFile(file))
      if (!result.ok) throw new Error(`${file.name}: ${result.error}`)
      pictures.set(places[index].id, result.asset)
    }
    project = replacePictures(project, project.scenes[0].id, pictures)
  }
  project = await withExamples(project)
  const [scene] = project.scenes
  if (options.music) {
    tell('Writing the music')
    const { asset, offset } = await makeSong({ genre: options.music, seed: newSeed() }, scene.durationFrames / fps + 1)
    audioAssets.push(asset)
    audio.push({ ...createAudioClip(asset, 0), offset, duration: Math.min(asset.durationSeconds - offset, scene.durationFrames / fps), volume: speech ? 0.22 : 0.8, fadeOut: 2 })
  }
  signal.throwIfAborted()
  // The sound of somebody's clips would talk over the voice.
  const layers = scene.layers.map((layer) => (speech && layer.type === 'video' ? { ...layer, muted: true } : layer))
  await startNewProject({ ...project, audioAssets, scenes: [{ ...scene, layers, audio }] })
  useEditorStore.getState().setWelcomeOpen(false)
  return sentences.length
}
