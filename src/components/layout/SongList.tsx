import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { videoSeconds } from '../../services/music/add-song'
import type { Song } from '../../services/music/song'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useSongStore } from '../../stores/song-store'
import { formatClock } from '../../utils/format'
import { Icons } from '../icons'
import { coverStyle } from './song-tools'
import type { SongAdder } from './song-tools'
import styles from './SongList.module.css'

/** One song: its cover plays it, the heart keeps it and the plus puts it on the video. */
export function SongRow({ song, adder, note }: { song: Song; adder: SongAdder; note?: string }) {
  const chosen = useSongStore((state) => state.song?.key === song.key)
  const status = useSongStore((state) => (state.song?.key === song.key ? state.status : 'paused'))
  const saved = useSongStore((state) => state.saved.some(({ key }) => key === song.key))
  const toggle = useSongStore((state) => state.toggle)
  const toggleSaved = useSongStore((state) => state.toggleSaved)
  const adding = adder.adding?.key === song.key ? adder.adding : null
  return (
    <div className={styles.row} data-chosen={chosen || undefined} data-song={song.key} data-testid="song-row">
      <button type="button" className={styles.listen} onClick={() => toggle(song, videoSeconds())} aria-label={status === 'playing' ? `Pause ${song.title}` : `Listen to ${song.title}`} data-testid="song-play">
        <span className={styles.cover} style={coverStyle(song.title)} data-status={chosen ? status : undefined}>
          {status === 'playing' ? (
            <span className={styles.bars} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          ) : (
            <Icons.Play />
          )}
        </span>
        <span className={styles.words}>
          <b dir="auto">{song.title}</b>
          <small>{status === 'failed' ? 'Could not be played' : chosen && status === 'loading' ? 'Getting it ready…' : [song.artist, song.seconds ? formatClock(song.seconds) : null, note].filter(Boolean).join(', ')}</small>
        </span>
      </button>
      {song.kind !== 'file' && (
        <button type="button" className={styles.heart} aria-pressed={saved} aria-label={saved ? `Remove ${song.title} from saved songs` : `Save ${song.title}`} title={saved ? 'Saved' : 'Save for later'} onClick={() => toggleSaved(song)} data-testid="song-save">
          {saved ? <Icons.HeartFull /> : <Icons.Heart />}
        </button>
      )}
      {adding ? (
        <button type="button" className={styles.plus} aria-label={`Cancel adding ${song.title}`} title="Cancel" onClick={adder.cancel} data-testid="song-cancel">
          {adding.percent === null ? <span className={styles.spinner} /> : `${adding.percent}%`}
        </button>
      ) : (
        <button type="button" className={styles.plus} disabled={adder.adding !== null} aria-label={`Add ${song.title}`} title="Add to the video" onClick={() => void adder.add(song)} data-testid="song-add">
          <Icons.Plus />
        </button>
      )}
    </div>
  )
}

const COLUMNS = 90

/** The song that is playing, with the part of it that will be used. */
export function NowPlaying({ adder }: { adder: SongAdder }) {
  const { song, status, time, duration, from, peaks } = useSongStore()
  const changing = useEditorStore((state) => state.changingSoundId !== null)
  const needed = useProjectStore((state) => selectActiveScene(state).durationFrames / state.project.fps)
  const line = useRef<HTMLDivElement>(null)
  const [dragged, setDragged] = useState<number | null>(null)
  if (!song || status === 'failed') return null
  const start = dragged ?? from
  const at = (event: PointerEvent) => {
    const { left, width } = line.current!.getBoundingClientRect()
    return Math.max(0, Math.min(1, (event.clientX - left) / width)) * duration
  }
  const keys = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, PageUp: 10, PageDown: -10 }[event.key]
    if (!step && event.key !== 'Home') return
    event.preventDefault()
    event.stopPropagation()
    useSongStore.getState().beginAt(step ? from + step : 0)
  }
  const share = (seconds: number) => (duration > 0 ? Math.min(100, (seconds / duration) * 100) : 0)
  const ready = duration > 0
  return (
    <div className={styles.player} data-testid="now-playing">
      <div className={styles.head}>
        <button type="button" className={styles.round} onClick={() => useSongStore.getState().toggle(song, needed)} aria-label={status === 'playing' ? 'Pause' : 'Play'} data-testid="now-toggle">
          {status === 'playing' ? <Icons.Pause /> : status === 'loading' ? <span className={styles.spinner} /> : <Icons.Play />}
        </button>
        <span className={styles.words}>
          <b dir="auto">{song.title}</b>
          <small>{ready ? `${formatClock(time)} of ${formatClock(duration)}` : 'Getting it ready…'}</small>
        </span>
        <button type="button" className={styles.use} disabled={adder.adding !== null} onClick={() => void adder.add(song)} data-testid="now-use">
          {adder.adding ? (adder.adding.percent === null ? 'Adding…' : `${adder.adding.percent}%`) : changing ? 'Change to this' : 'Use'}
        </button>
      </div>
      <div
        ref={line}
        className={styles.line}
        role="slider"
        tabIndex={ready ? 0 : -1}
        aria-label="Where the song begins"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(from)}
        aria-valuetext={`Begins at ${formatClock(from)}`}
        aria-disabled={!ready}
        onKeyDown={keys}
        onPointerDown={(event) => {
          if (!ready) return
          event.currentTarget.setPointerCapture(event.pointerId)
          setDragged(at(event))
        }}
        onPointerMove={(event) => dragged !== null && setDragged(at(event))}
        onPointerUp={() => {
          if (dragged !== null) useSongStore.getState().beginAt(dragged)
          setDragged(null)
        }}
        onPointerCancel={() => setDragged(null)}
        data-testid="song-start"
      >
        {peaks ? (
          <svg viewBox={`0 0 ${COLUMNS} 32`} preserveAspectRatio="none" aria-hidden="true">
            {Array.from({ length: COLUMNS }, (_, column) => {
              const size = peaks.length / COLUMNS
              let peak = 0.03
              for (let i = Math.floor(column * size); i < (column + 1) * size; i += 1) peak = Math.max(peak, peaks[i])
              const height = Math.min(1, peak) * 30
              return <rect key={column} x={column + 0.2} y={16 - height / 2} width={0.6} height={height} />
            })}
          </svg>
        ) : (
          <span className={styles.plain} />
        )}
        <span className={styles.part} style={{ left: `${share(start)}%`, width: `${Math.max(1, Math.min(100 - share(start), share(needed)))}%` }} />
        <span className={styles.now} style={{ left: `${share(time)}%` }} />
      </div>
      <p className={styles.hint}>{start > 0 ? `Begins at ${formatClock(start)} of the song` : 'Drag to choose where the song begins'}</p>
    </div>
  )
}
