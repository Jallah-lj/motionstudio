import { decodeAsset } from '../audio/audio-buffers'
import { liveliestStart } from '../engine/auto-edit'
import type { EditItem, EditMusic } from '../engine/auto-edit'
import { detectBeats } from '../engine/beats'
import type { AudioAsset } from '../engine/types'
import { importImageFile } from './image-import'
import { importVideoFile } from './media-import'

/** Listens to a song: where its liveliest part begins, and its beats from there. */
export async function prepareMusic(asset: AudioAsset, seconds: number): Promise<EditMusic> {
  const buffer = await decodeAsset(asset)
  const samples = buffer.getChannelData(0)
  let offset = liveliestStart(samples, buffer.sampleRate, seconds)
  const from = Math.floor(offset * buffer.sampleRate)
  const heard = detectBeats(samples.subarray(from, from + Math.ceil((seconds + 4) * buffer.sampleRate)), buffer.sampleRate)
  // Short loops have to begin at their own start to join up.
  const first = offset > 0 ? (heard[0] ?? 0) : 0
  offset += first
  return { asset, offset, beats: heard.map((beat) => beat - first) }
}

/** Reads the chosen files, reporting those that can't be used. */
export async function importEditItems(files: readonly File[], onItem: (item: EditItem) => void, onError: (message: string) => void): Promise<void> {
  for (const file of files) {
    if (file.type.startsWith('image/')) {
      const result = await importImageFile(file)
      if (result.ok) onItem({ kind: 'photo', asset: result.asset })
      else onError(`${file.name}: ${result.error}`)
    } else {
      const result = await importVideoFile(file)
      if (result.ok) onItem({ kind: 'video', asset: result.asset })
      else onError(`${file.name}: ${result.error}`)
    }
  }
}
