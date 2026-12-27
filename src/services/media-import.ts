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

/** Phones that save power or data may hold back the first picture; the size and length are enough to go on. */
const PICTURE_WAIT_MS = 2500
const OPEN_LIMIT_MS = 20_000

type VideoInfo = { width: number; height: number; duration: number }

/** Resolves to null when the browser can't play it, and to 'timeout' when it never answers. */
function readVideo(blob: Blob): Promise<VideoInfo | null | 'timeout'> {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    const url = URL.createObjectURL(blob)
    let pictureTimer: ReturnType<typeof setTimeout> | undefined
    const finish = (result: VideoInfo | null | 'timeout') => {
      clearTimeout(pictureTimer)
      clearTimeout(limit)
      resolve(result)
      video.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
    const accept = () => finish({ width: video.videoWidth, height: video.videoHeight, duration: video.duration })
    const limit = setTimeout(() => finish('timeout'), OPEN_LIMIT_MS)
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.addEventListener('loadeddata', accept)
    video.addEventListener('loadedmetadata', () => {
      pictureTimer = setTimeout(accept, PICTURE_WAIT_MS)
    })
    video.addEventListener('error', () => finish(null))
    video.src = url
    video.load()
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

/** Below this, an import is over before a message could be read. */
const NOTICE_DELAY_MS = 700

/** Turns a user-chosen file into a VideoAsset, and says so when that takes a while. */
export async function importVideoFile(file: File): Promise<VideoImportResult> {
  const { notify, dismissNotification } = useEditorStore.getState()
  let notice: string | undefined
  const timer = setTimeout(() => {
    notice = notify('info', `Adding “${file.name}”…`)
  }, NOTICE_DELAY_MS)
  try {
    return await readAndStoreVideo(file)
  } finally {
    clearTimeout(timer)
    if (notice) dismissNotification(notice)
  }
}

/** The browser must be able to show a video before it is kept. Never read as a whole, so any size works. */
async function readAndStoreVideo(file: File): Promise<VideoImportResult> {
  if (file.size === 0) return { ok: false, error: 'The video file is empty.' }
  const mimeType = sniffVideoType(new Uint8Array(await file.slice(0, 16).arrayBuffer()))
  if (!mimeType) return { ok: false, error: 'Unsupported video type. Use MP4, MOV or WebM.' }
  const video = file.slice(0, file.size, mimeType)
  const info = await readVideo(video)
  if (info === 'timeout') return { ok: false, error: 'The video took too long to open. Turn off low power mode or data saver, then try again.' }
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

/** Imports photos and videos. Several videos are placed one after another, starting at the playhead. */
export async function importAndPlaceMedia(files: readonly File[], center?: Point): Promise<void> {
  const { currentFrame, notify, setTool } = useEditorStore.getState()
  let startFrame = currentFrame
  for (const file of files) {
    if (file.type.startsWith('image/')) {
      await importAndPlaceImage(file, center)
      continue
    }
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
