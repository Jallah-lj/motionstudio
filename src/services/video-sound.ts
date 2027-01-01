import { createAudioClip } from '../engine/audio-operations'
import type { AudioAsset, VideoLayer } from '../engine/types'
import { videoSoundClips } from '../engine/video-operations'
import { mediaBlob } from '../media/media-library'
import { useEditorStore } from '../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import { importAudioFile } from './audio-import'
import type { AudioImportResult } from './audio-import'

/** Takes the sound out of a video, as it is where possible, without reading the pictures. */
export async function soundOfVideo(video: Blob, name: string): Promise<AudioImportResult> {
  const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output } = await import('mediabunny')
  const input = new Input({ source: new BlobSource(video), formats: ALL_FORMATS })
  try {
    if (!(await input.getPrimaryAudioTrack())) return { ok: false, error: 'This video has no sound.' }
    const target = new BufferTarget()
    const conversion = await Conversion.init({ input, output: new Output({ format: new Mp4OutputFormat(), target }), video: { discard: true } })
    await conversion.execute()
    if (!target.buffer) return { ok: false, error: 'The sound of this video could not be read.' }
    return await importAudioFile(new File([target.buffer], `${name}.m4a`))
  } catch (error) {
    console.warn('The sound could not be taken out', error)
    return { ok: false, error: 'The sound of this video could not be read.' }
  } finally {
    input.dispose()
  }
}

let busy = false

/** The sound of a clip in the video becomes a sound of its own on the timeline, where it can be moved, cut and mixed. */
export async function separateSound(layer: VideoLayer): Promise<void> {
  const { notify } = useEditorStore.getState()
  const { project } = useProjectStore.getState()
  if (busy) return
  const heard = videoSoundClips(project, selectActiveScene(useProjectStore.getState())).find(({ id }) => id === layer.id)
  if (!heard) return notifyOnly('This clip has no sound that can be heard.')
  if (heard.timing || heard.speed !== 1) return notifyOnly('Set the speed of the clip back to normal first. Its sound changes with the speed.')
  const video = mediaBlob(heard.assetId)
  if (!video) return notifyOnly('The video is not on this device.')
  busy = true
  try {
    const result = await soundOfVideo(video, `Sound of ${layer.name}`)
    const now = useProjectStore.getState()
    if (now.project.id !== project.id || !selectActiveScene(now).layers.some(({ id }) => id === layer.id)) return
    if (!result.ok) return void notify('error', result.error)
    const asset: AudioAsset = result.asset
    const clip = { ...createAudioClip(asset, heard.startFrame), offset: Math.min(heard.offset, asset.durationSeconds - 0.05), duration: Math.min(heard.duration, asset.durationSeconds - heard.offset), volume: heard.volume, ...(heard.enhance ? { enhance: heard.enhance } : {}) }
    now.separateSound(layer.id, asset, clip)
    useSelectionStore.getState().selectAudio(clip.id)
    notify('success', 'The sound now has its own row under the video.')
  } finally {
    busy = false
  }
  function notifyOnly(message: string): void {
    notify('info', message)
  }
}
