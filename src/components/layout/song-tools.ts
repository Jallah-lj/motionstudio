import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { addSong } from '../../services/music/add-song'
import type { Song } from '../../services/music/song'
import { useEditorStore } from '../../stores/editor-store'
import { useSongStore } from '../../stores/song-store'

/** Two colours that always belong to the same name. */
export function coverStyle(name: string): CSSProperties {
  let hash = 7
  for (const letter of name) hash = (hash * 31 + letter.charCodeAt(0)) >>> 0
  const hue = hash % 360
  return { '--hue': hue, '--turn': `${(hash >>> 9) % 180}deg` } as CSSProperties
}

/** Adds songs one at a time, and says how far it is. */
export function useAddSong(onAdded: () => void) {
  const notify = useEditorStore((state) => state.notify)
  const [adding, setAdding] = useState<{ key: string; percent: number | null } | null>(null)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const cancel = () => {
    request.current?.abort()
    request.current = null
    setAdding(null)
  }
  const add = async (song: Song) => {
    cancel()
    const mine = (request.current = new AbortController())
    const player = useSongStore.getState()
    const from = player.song?.key === song.key ? player.from : 0
    setAdding({ key: song.key, percent: null })
    try {
      const placed = await addSong(song, from, mine.signal, (share) => {
        const percent = Math.min(99, Math.floor(share * 100))
        setAdding((now) => (now?.key === song.key && now.percent !== percent ? { key: song.key, percent } : now))
      })
      if (mine.signal.aborted) return
      if (placed) {
        useSongStore.getState().close()
        onAdded()
      }
    } catch (error) {
      console.warn('The song could not be added', error)
      if (!mine.signal.aborted) notify('error', song.kind === 'track' ? 'The song could not be downloaded. Check your connection or try another one.' : error instanceof Error ? error.message : 'The song could not be added.')
    }
    if (!mine.signal.aborted) setAdding(null)
  }
  return { adding, add, cancel }
}
export type SongAdder = ReturnType<typeof useAddSong>
