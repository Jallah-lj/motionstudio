import { decodeAsset } from '../audio/audio-buffers'
import { detectBeats } from '../engine/beats'
import type { AudioClip } from '../engine/types'
import { useEditorStore } from '../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../stores/project-store'

/** Puts a marker on every beat of a sound, replacing the markers that were there while it plays. */
export async function markBeats(clip: AudioClip): Promise<void> {
  const { notify } = useEditorStore.getState()
  const asset = useProjectStore.getState().project.audioAssets.find((candidate) => candidate.id === clip.assetId)
  if (!asset) return
  let beats: number[]
  try {
    const buffer = await decodeAsset(asset)
    const from = Math.floor(clip.offset * buffer.sampleRate)
    beats = detectBeats(buffer.getChannelData(0).subarray(from, from + Math.ceil(clip.duration * buffer.sampleRate)), buffer.sampleRate)
  } catch {
    return void notify('error', 'This sound could not be read.')
  }
  if (beats.length === 0) return void notify('info', 'No steady beat was found in this sound.')
  const { project, updateActiveScene } = useProjectStore.getState()
  const scene = selectActiveScene(useProjectStore.getState())
  const end = Math.min(scene.durationFrames, clip.startFrame + clip.duration * project.fps)
  const frames = beats.map((beat) => Math.round(clip.startFrame + beat * project.fps)).filter((frame) => frame < end)
  updateActiveScene({ markers: [...scene.markers.filter((frame) => frame < clip.startFrame || frame >= end), ...frames] })
  notify('success', `Marked ${frames.length} beats.`)
}
