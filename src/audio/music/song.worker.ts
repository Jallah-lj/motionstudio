import { playSong, writeSong } from './composer'
import type { SongRequest, SongResponse } from './song-client'

const post = (response: SongResponse, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(response, transfer)

self.onmessage = ({ data }: MessageEvent<SongRequest>) => {
  try {
    const { channels } = playSong(writeSong(data.genre, data.seed, data.seconds))
    post({ id: data.id, channels }, channels.map(({ buffer }) => buffer))
  } catch (error) {
    post({ id: data.id, error: error instanceof Error ? error.message : 'The song could not be made.' })
  }
}
