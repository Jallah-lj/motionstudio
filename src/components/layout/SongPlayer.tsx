import { useEffect, useRef, useState } from 'react'
import { beginMusicPreview } from '../../audio/audio-player'
import { importAudioFile } from '../../services/audio-import'
import { placeSong } from '../../services/music/add-song'
import type { LocalSong } from '../../services/music/local-songs'
import { useProjectStore } from '../../stores/project-store'
import { Icons } from '../icons'
import styles from './MusicSearch.module.css'

/** Preview the selected local recording. Only Add to video writes to the project. */
export function SongPlayer({ song, onAdded }: { song: LocalSong; onAdded: (song: LocalSong, assetId: string) => void }) {
  const { source } = song
  const player = useRef<HTMLAudioElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const audio = player.current!
    const url = 'dataUrl' in source ? source.dataUrl : URL.createObjectURL(source)
    audio.src = url
    return () => {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      if (!('dataUrl' in source)) URL.revokeObjectURL(url)
    }
  }, [source])

  const add = async () => {
    const audio = player.current!
    audio.pause()
    const project = useProjectStore.getState().project.id
    setBusy(true)
    setError('')
    try {
      const result = 'dataUrl' in source ? { ok: true as const, asset: source } : await importAudioFile(source)
      const current = useProjectStore.getState().project
      if (player.current !== audio || current.id !== project) return
      if (!result.ok) return setError(result.error)
      const asset = current.audioAssets.find(item => item.id === result.asset.id || item.dataUrl === result.asset.dataUrl) ?? result.asset
      if (placeSong(asset, Math.min(audio.currentTime, asset.durationSeconds - 1))) onAdded(song, asset.id)
    } catch {
      setError('Could not add this recording. Try another audio file.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={styles.player}>
      <strong dir="auto">{source.name}</strong>
      <audio ref={player} aria-label={'Preview ' + source.name} controls preload="metadata"
        onPlay={event => beginMusicPreview(event.currentTarget)}
        onError={() => { setFailed(true); setError('This recording cannot play here. Try an MP3 or WAV file.') }} />
      {error && <p className={styles.note} role="alert">{error}</p>}
      <button type="button" className={styles.add} disabled={busy || failed} onClick={() => void add()}>
        <Icons.Plus /> {busy ? 'Adding…' : 'Add to video'}
      </button>
      <small className={styles.note}>Begins where you stopped listening, at the playhead of your video.</small>
    </div>
  )
}
