import { decodeAudioBytes } from '../audio/audio-buffers'
import { bytesToBase64, sniffAudioType } from '../audio/audio-data'
import { LIMITS } from '../engine/types'
import type { AudioAsset } from '../engine/types'
import { useEditorStore } from '../stores/editor-store'
import { useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import { createId } from '../utils/id'
import { imageNameFromFile } from './image-import'

export const AUDIO_ACCEPT_ATTRIBUTE = 'audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac'

export type AudioImportResult = { ok: true; asset: AudioAsset } | { ok: false; error: string }

/**
 * Turns a user-chosen file into an AudioAsset. The type comes from the bytes,
 * not the name, and the browser must be able to decode it before it is kept.
 */
export async function importAudioFile(file: File): Promise<AudioImportResult> {
  if (file.size === 0) return { ok: false, error: 'The sound file is empty.' }
  if (file.size > LIMITS.maxImportAudioBytes) return { ok: false, error: 'The sound is too large (max 100 MB). An MP3 is much smaller than a WAV.' }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const mimeType = sniffAudioType(bytes)
  if (!mimeType) return { ok: false, error: 'Unsupported sound type. Use MP3, WAV, OGG, M4A or FLAC.' }
  let seconds: number
  try {
    // Decoding empties the buffer it is given, so hand over a copy.
    seconds = (await decodeAudioBytes(bytes.slice().buffer)).duration
  } catch {
    return { ok: false, error: 'This browser could not read the sound in that file.' }
  }
  if (seconds > LIMITS.maxAudioSeconds) return { ok: false, error: 'The sound is too long (max 30 minutes).' }
  const name = imageNameFromFile(file.name)
  return {
    ok: true,
    asset: { id: createId(), name, mimeType, durationSeconds: seconds, dataUrl: `data:${mimeType};base64,${bytesToBase64(bytes)}` },
  }
}

/** Puts a sound on the timeline at the playhead and selects it. */
export function placeSound(asset: AudioAsset): boolean {
  const { currentFrame, notify } = useEditorStore.getState()
  try {
    const clip = useProjectStore.getState().addAudioClip(asset, currentFrame)
    useSelectionStore.getState().selectAudio(clip.id)
    return true
  } catch (error) {
    notify('error', error instanceof Error ? error.message : 'Could not add the sound.')
    return false
  }
}

export async function importAndPlaceSound(file: File): Promise<boolean> {
  const result = await importAudioFile(file)
  if (result.ok) return placeSound(result.asset)
  useEditorStore.getState().notify('error', `Sound import failed: ${result.error}`)
  return false
}
