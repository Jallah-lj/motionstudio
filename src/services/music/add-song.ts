import type { AudioAsset } from '../../engine/types'
import { soundRole } from '../../engine/production'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { useSongStore } from '../../stores/song-store'
import { formatClock } from '../../utils/format'
import { importAudioFile } from '../audio-import'
import { downloadTrack } from './music-archive'
import type { MusicTrack } from './music-archive'
import { openSong } from './song'
import type { Song } from './song'

/** How a song gets onto the video: under all of it, or at the playhead when there is music already, from the chosen second, no longer than the video, and ending softly. */

/** Seconds over which a song that is cut off fades out. */
const SOFT_END = 1.5
const MOST_BYTES = 12 * 1024 * 1024
const BYTES_A_SECOND = 40_000

export const videoSeconds = (): number => {
  const state = useProjectStore.getState()
  return selectActiveScene(state).durationFrames / state.project.fps
}

/** Where a song goes, or null where the video has nothing to fit it to. */
export function fitSong({ durationFrames, fps, empty, first, playhead }: { durationFrames: number; fps: number; empty: boolean; first: boolean; playhead: number }, songSeconds: number, from: number) {
  // The first song plays under the whole video. Others begin at the playhead, unless nothing is left there.
  const startFrame = first || playhead >= durationFrames - fps ? 0 : playhead
  const rest = songSeconds - from
  const room = (durationFrames - startFrame) / fps
  const duration = empty ? rest : Math.min(rest, room)
  return { startFrame, duration, fadeOut: duration < rest - 0.05 ? Math.min(SOFT_END, duration / 3) : 0 }
}

export function placeSong(asset: AudioAsset, from = 0): boolean {
  const editor = useEditorStore.getState()
  const store = useProjectStore.getState()
  const scene = selectActiveScene(store)
  const changing = scene.audio.find(({ id }) => id === editor.changingSoundId)
  try {
    if (changing) {
      store.replaceAudioClip(changing.id, asset, from)
      editor.changeSound(null)
      useSelectionStore.getState().selectAudio(changing.id)
      editor.notify('success', `“${asset.name}” now plays instead of “${changing.name}”.`)
      return true
    }
    const empty = scene.layers.length === 0
    const first = !scene.audio.some((one) => soundRole(store.project, one) === 'music')
    const { startFrame, duration, fadeOut } = fitSong({ durationFrames: scene.durationFrames, fps: store.project.fps, empty, first, playhead: editor.currentFrame }, asset.durationSeconds, from)
    const clip = store.addAudioClip(asset, startFrame, { offset: from, duration, fadeOut })
    useSelectionStore.getState().selectAudio(clip.id)
    editor.notify('success', `Added “${asset.name}” ${startFrame === 0 ? 'from the start' : `at ${formatClock(startFrame / store.project.fps)}`}${fadeOut > 0 ? '. It ends softly with the video' : ''}.`)
    return true
  } catch (error) {
    editor.notify('error', error instanceof Error ? error.message : 'Could not add the song.')
    return false
  }
}

/** The track with enough of its file to play from `from` under the whole video. */
export function trackFor(track: MusicTrack, from: number, needed: number): MusicTrack {
  if (!track.addedSeconds || from + needed + 5 <= track.addedSeconds) return track
  const perSecond = track.bytes / track.addedSeconds
  return { ...track, bytes: Math.ceil(Math.min(MOST_BYTES, Math.max(track.bytes, (from + needed + 10) * (perSecond || BYTES_A_SECOND)))) }
}

/** Fetches what is missing and puts the song on the video. False when it did not work or is no longer wanted. */
export async function addSong(song: Song, from: number, signal: AbortSignal, progress: (share: number) => void): Promise<boolean> {
  const projectId = useProjectStore.getState().project.id
  const still = () => !signal.aborted && useProjectStore.getState().project.id === projectId
  const place = (asset: AudioAsset) => {
    if (!still() || !placeSong(asset, Math.min(from, Math.max(0, asset.durationSeconds - 1)))) return false
    useSongStore.getState().used(song)
    return true
  }
  if (song.kind === 'track') {
    const { credit } = song.track
    const needed = videoSeconds()
    // Reuse a song that is already in the project instead of storing it twice.
    const known = useProjectStore.getState().project.audioAssets.find((asset) => asset.credit?.sourceUrl === credit.sourceUrl && asset.credit.title === credit.title && asset.durationSeconds > from + Math.min(needed, 5))
    if (known) return place(known)
    const result = await importAudioFile(await downloadTrack(trackFor(song.track, from, needed), signal, progress))
    if (!still()) return false
    if (!result.ok) throw new Error(result.error)
    return place({ ...result.asset, name: credit.title, credit })
  }
  if (song.kind === 'file' && !('dataUrl' in song.source)) {
    const result = await importAudioFile(song.source)
    if (!still()) return false
    if (!result.ok) throw new Error(result.error)
    const { asset } = result
    return place(useProjectStore.getState().project.audioAssets.find((known) => known.dataUrl === asset.dataUrl) ?? asset)
  }
  const { asset } = await openSong(song, videoSeconds())
  return asset ? place(asset) : false
}
