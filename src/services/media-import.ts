import { sniffAudioType } from '../audio/audio-data'
import { LIMITS } from '../engine/types'
import type { VideoAsset, VideoMimeType } from '../engine/types'
import { addMedia } from '../media/media-library'
import { useEditorStore } from '../stores/editor-store'
import { useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import { createId } from '../utils/id'
import type { Point } from '../utils/viewport'
import { IMAGE_ACCEPT_ATTRIBUTE, imageNameFromFile } from './image-import'
import { importAndPlaceImage } from './image-placement'
import { PersistenceError } from './persistence/project-repository'

export const MEDIA_ACCEPT_ATTRIBUTE = `${IMAGE_ACCEPT_ATTRIBUTE},video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov`

export type VideoImportResult = { ok: true; asset: VideoAsset } | { ok: false; error: string }

/** The container is read from the bytes, never from the name. MP4 and MOV share one format. */
function sniffVideoType(bytes: Uint8Array): VideoMimeType | null {
  const type = sniffAudioType(bytes)
  return type === 'audio/mp4' ? 'video/mp4' : type === 'audio/webm' ? 'video/webm' : null
}

function readVideo(blob: Blob): Promise<{ width: number; height: number; duration: number } | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    const url = URL.createObjectURL(blob)
    const finish = (ok: boolean) => {
      resolve(ok ? { width: video.videoWidth, height: video.videoHeight, duration: video.duration } : null)
      video.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
    video.muted = true
    video.preload = 'auto'
    video.onloadeddata = () => finish(true)
    video.onerror = () => finish(false)
    video.src = url
  })
}

async function hasSoundTrack(blob: Blob): Promise<boolean> {
  const { ALL_FORMATS, BlobSource, Input } = await import('mediabunny')
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
  try {
    const track = await input.getPrimaryAudioTrack()
    return track !== null && (await track.canDecode())
  } catch {
    return false
  } finally {
    input.dispose()
  }
}

/** Turns a user-chosen file into a VideoAsset. The browser must be able to show it before it is kept. Never read as a whole, so any size works. */
export async function importVideoFile(file: File): Promise<VideoImportResult> {
  if (file.size === 0) return { ok: false, error: 'The video file is empty.' }
  const mimeType = sniffVideoType(new Uint8Array(await file.slice(0, 16).arrayBuffer()))
  if (!mimeType) return { ok: false, error: 'Unsupported video type. Use MP4, MOV or WebM.' }
  const video = file.slice(0, file.size, mimeType)
  const info = await readVideo(video)
  if (!info || info.width === 0) return { ok: false, error: 'This browser can’t play the video in that file. Try saving it as an H.264 MP4.' }
  if (!Number.isFinite(info.duration) || info.duration > LIMITS.maxVideoSeconds) return { ok: false, error: 'The video is too long, or its length is unknown.' }
  if (Math.max(info.width, info.height) > LIMITS.maxVideoDimension) return { ok: false, error: 'The video is larger than 8K.' }
  const asset: VideoAsset = {
    id: createId(),
    name: imageNameFromFile(file.name),
    mimeType,
    width: info.width,
    height: info.height,
    durationSeconds: info.duration,
    hasSound: await hasSoundTrack(video),
    size: file.size,
  }
  try {
    // Asks the browser not to clear the videos when the disk gets full.
    void navigator.storage?.persist?.()
    if (!(await addMedia(asset.id, video))) {
      useEditorStore.getState().notify('info', 'This browser can’t store videos. Export before you close the page.')
    }
  } catch (error) {
    return { ok: false, error: error instanceof PersistenceError ? error.message : 'The video could not be stored on this device.' }
  }
  return { ok: true, asset }
}

/** Above this, copying takes long enough to say so. */
const SLOW_BYTES = 200 * 1024 * 1024

/** Imports photos and videos. Several videos are placed one after another, starting at the playhead. */
export async function importAndPlaceMedia(files: readonly File[], center?: Point): Promise<void> {
  const { currentFrame, notify, setTool } = useEditorStore.getState()
  let startFrame = currentFrame
  for (const file of files) {
    if (file.type.startsWith('image/')) {
      await importAndPlaceImage(file, center)
      continue
    }
    if (file.size > SLOW_BYTES) notify('info', `Copying “${file.name}” into the project…`)
    const result = await importVideoFile(file)
    if (!result.ok) {
      notify('error', `Video import failed: ${result.error}`)
      continue
    }
    try {
      const layer = useProjectStore.getState().addVideoLayer(result.asset, startFrame)
      startFrame = layer.outFrame ?? startFrame
      useSelectionStore.getState().setSelection([layer.id])
      setTool('select')
    } catch (error) {
      notify('error', error instanceof Error ? error.message : 'Could not add the video.')
    }
  }
}
