import { useEffect, useRef, useState } from 'react'
import { decodeAsset } from '../../audio/audio-buffers'
import { previewSound, stopSoundPreview } from '../../audio/audio-player'
import { GENRES } from '../../audio/music/genres'
import type { GenreId } from '../../audio/music/genres'
import { writeSong } from '../../audio/music/composer'
import { placeSound } from '../../services/audio-import'
import { makeSong, newSeed, SONG_LIBRARY, songKey } from '../../services/music/made-songs'
import type { LibrarySong } from '../../services/music/made-songs'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { Icons } from '../icons'
import { IconButton } from '../ui/IconButton'
import styles from './MusicSearch.module.css'

/** As long as the video, so that the song ends with it. */
const songSeconds = () => {
  const state = useProjectStore.getState()
  return Math.max(15, Math.min(150, selectActiveScene(state).durationFrames / state.project.fps))
}

/** Songs the app writes and plays itself: a shelf for each kind, and a new one whenever it is asked for. */
export function SongLibrary({ onAdded }: { onAdded: () => void }) {
  const notify = useEditorStore((state) => state.notify)
  const [genre, setGenre] = useState<GenreId>('cinematic')
  const [written, setWritten] = useState<LibrarySong[]>([])
  const [playing, setPlaying] = useState<string | null>(null)
  const [busy, setBusy] = useState<{ key: string; what: 'play' | 'add' } | null>(null)
  /** Only the last thing asked for may still happen. */
  const request = useRef(0)
  useEffect(
    () => () => {
      request.current += 1
      stopSoundPreview()
    },
    [],
  )
  const chosen = GENRES.find(({ id }) => id === genre)!

  const stop = () => {
    request.current += 1
    stopSoundPreview()
    setPlaying(null)
    setBusy(null)
  }
  const act = async (song: LibrarySong, what: 'play' | 'add') => {
    const key = songKey(song)
    if (what === 'play' && playing === key) return stop()
    stop()
    const mine = request.current
    setBusy({ key, what })
    try {
      const { asset } = await makeSong(song, songSeconds())
      if (mine !== request.current) return
      if (what === 'add') {
        if (placeSound(asset)) onAdded()
      } else {
        const buffer = await decodeAsset(asset)
        if (mine !== request.current) return
        await previewSound(buffer, () => setPlaying((now) => (now === key ? null : now)))
        setPlaying(key)
      }
    } catch (error) {
      console.warn('The song could not be made', error)
      if (mine === request.current) notify('error', 'The song could not be made. Try another one.')
    }
    if (mine === request.current) setBusy(null)
  }
  const writeNew = () => {
    const seed = newSeed()
    const { name, tempo } = writeSong(genre, seed, 8)
    const song = { genre, seed, name, tempo }
    setWritten((songs) => [song, ...songs].slice(0, 30))
    void act(song, 'play')
  }

  return (
    <section className={styles.search} aria-label="MotionStudio songs">
      <div className={styles.chips} role="group" aria-label="Kind of music">
        {GENRES.map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={genre === id} onClick={() => setGenre(id)} data-testid={`song-kind-${id}`}>
            {name}
          </button>
        ))}
      </div>
      <button type="button" className={styles.write} onClick={writeNew} data-testid="write-song">
        <Icons.Sparkles />
        <span>
          <strong>Write me a new {chosen.name} song</strong>
          <small>{chosen.mood}. Nobody else has it.</small>
        </span>
      </button>
      <div data-testid="song-shelf">
        {[...written.filter((song) => song.genre === genre), ...SONG_LIBRARY.get(genre)!].map((song) => {
          const key = songKey(song)
          const loading = busy?.key === key ? busy.what : null
          return (
            <div key={key} className={styles.track} data-playing={playing === key || undefined}>
              <IconButton size="sm" label={playing === key ? `Stop ${song.name}` : `Listen to ${song.name}`} icon={playing === key ? <Icons.Stop /> : <Icons.Play />} onClick={() => void act(song, 'play')} data-testid="song-play" />
              <span>
                {song.name}
                <small>{loading ? 'Playing it in…' : `${song.tempo} beats a minute`}</small>
              </span>
              <button type="button" className={styles.add} disabled={busy?.what === 'add'} aria-label={`Add ${song.name}`} onClick={() => void act(song, 'add')} data-testid="song-add">
                Add
              </button>
            </div>
          )
        })}
      </div>
      <p className={styles.note}>Written and played by MotionStudio on this device, as long as your video. There is no recording behind them, so no credit is needed.</p>
    </section>
  )
}
