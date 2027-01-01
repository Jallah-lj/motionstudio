import { encodeWav } from '../audio/audio-data'
import { MIX_SAMPLE_RATE } from '../audio/audio-buffers'
import { openSceneMix } from '../audio/mixer'
import { createAudioClip } from '../engine/audio-operations'
import { createCaptionLayer } from '../engine/captions'
import { withCinemaFrame } from '../engine/cinema-frame'
import { creditRoll, isCredits, rollSeconds } from '../engine/credit-roll'
import { gainFor, LoudnessMeter } from '../engine/loudness'
import type { Loudness } from '../engine/loudness'
import { buildProduction, productionKind, shotListCsv, soundRole } from '../engine/production'
import type { ProductionOptions, SoundRole } from '../engine/production'
import type { ShotSize } from '../engine/production-kinds'
import type { SampleId } from '../engine/pro/types'
import { readSubtitles, toSrt, toVtt } from '../engine/subtitle-files'
import { LIMITS } from '../engine/types'
import type { CaptionCue, Chapter, Project, Scene } from '../engine/types'
import { soundClips } from '../engine/video-operations'
import { useEditorStore } from '../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import { useTimelineStore } from '../stores/timeline-store'
import { downloadBlob } from '../utils/download'
import { toSafeFilename } from '../utils/format'
import { createId } from '../utils/id'
import { withExamples } from './example-pictures'
import { makeSong, newSeed } from './music/made-songs'
import { startNewProject } from './project-session'
import { lowerUnderSpeech } from './sound-editing'

/** What a production needs besides cutting: planning, mixing and delivering. */

const EXAMPLES: Record<ShotSize, readonly SampleId[]> = {
  aerial: ['lake', 'ocean', 'desert'],
  wide: ['city', 'villa', 'aurora', 'desert', 'lake'],
  medium: ['hair', 'concert', 'boxer'],
  close: ['model', 'boxer', 'hair'],
  detail: ['watch', 'perfume', 'serum', 'cream'],
  move: ['surf', 'city', 'ocean'],
  talk: ['hair', 'model'],
}

/** Lays out the film, with example pictures where shots are missing and a song of its own. */
export async function startProduction(options: ProductionOptions, music: boolean, tell: (step: string) => void): Promise<void> {
  tell('Laying out the film…')
  const planned = buildProduction(options)
  const used = new Map<ShotSize, number>()
  const ids = planned.scenes[0].plan!.shots.map(({ size }) => {
    const from = EXAMPLES[size as ShotSize]
    const index = used.get(size as ShotSize) ?? 0
    used.set(size as ShotSize, index + 1)
    return from[index % from.length]
  })
  let project = await withExamples(planned, ids)
  if (music) {
    tell('Writing the music…')
    const kinds = productionKind(options.kind).music
    const genre = kinds[Math.floor(Math.random() * kinds.length)]
    const { asset, offset } = await makeSong({ genre, seed: newSeed() }, project.scenes[0].durationFrames / project.fps + 1)
    const [scene] = project.scenes
    const clip = { ...createAudioClip(asset, 0), offset, duration: Math.min(asset.durationSeconds - offset, scene.durationFrames / project.fps), volume: 0.8, fadeOut: 3 }
    project = { ...project, audioAssets: [asset], scenes: [{ ...scene, audio: [clip] }] }
  }
  await startNewProject(project)
  const editor = useEditorStore.getState()
  editor.setWelcomeOpen(false)
  editor.openLibrary('shots')
}

// ---- Chapters, frame and credits ----

const active = () => selectActiveScene(useProjectStore.getState())
const say = (kind: 'success' | 'info' | 'error', text: string): void => void useEditorStore.getState().notify(kind, text)
/** Saves a typed name or a value that is still open on the timeline first. */
const edit = (change: (scene: Scene) => Scene) => {
  useTimelineStore.getState().settle()
  useProjectStore.getState().editScene(change)
}
const withChapters = (scene: Scene, chapters: Chapter[]): Scene => ({ ...scene, plan: { shots: scene.plan?.shots ?? [], chapters: chapters.sort((a, b) => a.frame - b.frame) } })

export function addChapter(name: string, frame: number): void {
  edit((scene) => {
    const chapters = scene.plan?.chapters ?? []
    if (chapters.length >= LIMITS.chaptersPerScene) return scene
    return withChapters(scene, [...chapters.filter((chapter) => chapter.frame !== frame), { id: createId(), name: name.trim().slice(0, LIMITS.nameLength) || `Part ${chapters.length + 1}`, frame }])
  })
}

export const renameChapter = (id: string, name: string): void => edit((scene) => withChapters(scene, (scene.plan?.chapters ?? []).map((chapter) => (chapter.id === id && name.trim() ? { ...chapter, name: name.trim().slice(0, LIMITS.nameLength) } : chapter))))
export const removeChapter = (id: string): void => edit((scene) => withChapters(scene, (scene.plan?.chapters ?? []).filter((chapter) => chapter.id !== id)))

export const setCinemaFrame = (ratio: number | null): void => edit((scene) => ({ ...scene, layers: withCinemaFrame(scene.layers, useProjectStore.getState().project, ratio) }))

const creditsStart = (scene: Scene) => Math.min(...scene.layers.filter(isCredits).map(({ inFrame }) => inFrame))

/** Puts rolling credits after the film, in place of the ones there are. */
export function putCredits(text: string): void {
  const { project } = useProjectStore.getState()
  let first: string[] = []
  edit((scene) => {
    const from = scene.layers.some(isCredits) ? creditsStart(scene) : scene.durationFrames
    const to = Math.min(LIMITS.maxDurationFrames, from + Math.round(rollSeconds(text.trim().split(/\r?\n/).length) * project.fps))
    const rest = scene.layers.filter((layer) => !isCredits(layer)).map((layer) => (layer.outFrame === null ? { ...layer, outFrame: from } : layer))
    const roll = creditRoll(text, project, from, to)
    first = roll.slice(1).map(({ id }) => id)
    return { ...scene, durationFrames: to, layers: [...roll, ...rest].map((layer, zIndex) => ({ ...layer, zIndex })) }
  })
  useSelectionStore.getState().setSelection(first)
  useEditorStore.getState().setFrame(creditsStart(active()) + Math.round(project.fps * 3), active().durationFrames)
}

/** The credits as they can be typed again. */
export function creditsText(scene: Scene): string | null {
  const column = (name: string) => {
    const layer = scene.layers.find((one) => one.name === `Credits: ${name}`)
    return layer?.type === 'text' ? layer.text.split('\n') : []
  }
  const [roles, names, headings] = [column('roles'), column('names'), column('headings')]
  const count = Math.max(roles.length, names.length, headings.length)
  if (count === 0) return null
  return Array.from({ length: count }, (_, index) => (roles[index]?.trim() ? `${roles[index].trim()}: ${names[index]?.trim() ?? ''}` : (headings[index]?.trim() ?? ''))).join('\n')
}

// ---- Subtitles ----

const nameFor = (extension: string, extra = '') => toSafeFilename(`${useProjectStore.getState().project.name}${extra}`, extension)
const save = (content: string | Uint8Array<ArrayBuffer>, type: string, name: string) => downloadBlob(new Blob([content], { type }), name)

export const subtitlesOf = (scene: Scene): CaptionCue[] => scene.layers.flatMap((layer) => (layer.type === 'text' && layer.captions && layer.visible ? layer.captions : [])).sort((a, b) => a.start - b.start)

export function saveSubtitles(kind: 'srt' | 'vtt'): void {
  const { fps } = useProjectStore.getState().project
  const cues = subtitlesOf(active())
  if (cues.length === 0) return say('info', 'There are no captions yet. Make them under Text, or open a subtitle file.')
  save(kind === 'srt' ? toSrt(cues, fps) : toVtt(cues, fps), 'text/plain;charset=utf-8', nameFor(kind))
}

export async function openSubtitles(file: File): Promise<void> {
  const { project, addPreparedLayer } = useProjectStore.getState()
  if (file.size > 5 * 1024 * 1024) return say('error', 'This file is too large for subtitles.')
  const cues = readSubtitles(await file.text(), project.fps)
  if (cues.length === 0) return say('error', 'No subtitles were found in this file. SRT and VTT files work.')
  const layer = addPreparedLayer(createCaptionLayer(project, cues))
  useSelectionStore.getState().setSelection([layer.id])
  say('success', `Added ${cues.length} subtitle${cues.length === 1 ? '' : 's'}.`)
}

export const saveShotList = (): void => save(shotListCsv(active(), useProjectStore.getState().project.fps), 'text/csv;charset=utf-8', nameFor('csv', ' shot list'))

// ---- Mixing and masters ----

const PIECE_SECONDS = 20

/** Plays the mix silently, piece by piece. */
async function hear(project: Project, scene: Scene, role: SoundRole | null, take: (channels: Float32Array<ArrayBuffer>[], at: number, duration: number) => void, progress: (share: number) => void): Promise<boolean> {
  const all = soundClips(project, scene)
  const mix = openSceneMix(project, scene, role ? all.filter((clip) => soundRole(project, clip) === role) : all)
  if (!mix) return false
  for (let from = 0; from < mix.duration; from += PIECE_SECONDS) {
    take(await mix.render(from, Math.min(mix.duration, from + PIECE_SECONDS)), from, mix.duration)
    progress(Math.min(1, (from + PIECE_SECONDS) / mix.duration))
  }
  return true
}

export async function measureMix(progress: (share: number) => void = () => {}): Promise<Loudness> {
  const meter = new LoudnessMeter(MIX_SAMPLE_RATE, 2)
  await hear(useProjectStore.getState().project, active(), null, (channels) => meter.add(channels), progress)
  return meter.result()
}

/**
 * Brings the whole mix to a loudness, by the volume of every sound alike, so
 * that the balance between them stays. Music first makes room for voices.
 */
export async function masterMix(target: number, progress: (share: number) => void): Promise<Loudness | null> {
  const started = useProjectStore.getState().project.id
  const project = useProjectStore.getState().project
  const talks = soundClips(project, active()).some((clip) => soundRole(project, clip) === 'voice')
  if (talks) for (const clip of active().audio.filter((one) => !one.muted && !one.levels && soundRole(project, one) === 'music')) await lowerUnderSpeech(clip.id)
  const before = await measureMix((share) => progress(share / 2))
  const change = gainFor(before, target)
  if (!change || useProjectStore.getState().project.id !== started) return null
  const louder = (volume: number) => Math.round(Math.min(LIMITS.maxVolume, volume * change.gain) * 1000) / 1000
  edit((scene) => ({
    ...scene,
    audio: scene.audio.map((clip) => ({ ...clip, volume: louder(clip.volume) })),
    layers: scene.layers.map((layer) => (layer.type === 'video' ? { ...layer, volume: louder(layer.volume) } : layer)),
  }))
  return measureMix((share) => progress(0.5 + share / 2))
}

/** The sound alone, uncompressed: everything, or one of its stems. */
export async function saveSound(role: SoundRole | null, progress: (share: number) => void): Promise<boolean> {
  const { project } = useProjectStore.getState()
  const scene = active()
  const total = Math.ceil((scene.durationFrames / project.fps) * MIX_SAMPLE_RATE)
  const channels = [new Float32Array(total), new Float32Array(total)]
  const heard = await hear(project, scene, role, (piece, from) => piece.forEach((samples, index) => channels[index].set(samples.subarray(0, Math.max(0, total - Math.round(from * MIX_SAMPLE_RATE))), Math.round(from * MIX_SAMPLE_RATE))), progress)
  if (!heard) return false
  save(encodeWav(channels, MIX_SAMPLE_RATE) as Uint8Array<ArrayBuffer>, 'audio/wav', nameFor('wav', role ? ` ${role}` : ' sound'))
  return true
}
