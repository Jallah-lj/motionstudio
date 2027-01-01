import { useEffect, useRef, useState } from 'react'
import { stopSoundPreview } from '../../audio/audio-player'
import { importAudioFile, placeSound } from '../../services/audio-import'
import { downloadTrack, loadTracks, searchMusic } from '../../services/music/music-archive'
import type { MusicRelease, MusicTrack } from '../../services/music/music-archive'
import { COLLECTION_ARTIST, collectionTracks, SONG_COLLECTIONS } from '../../services/music/song-collections'
import type { SongCollection } from '../../services/music/song-collections'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { Icons } from '../icons'
import { IconButton } from '../ui/IconButton'
import { SongLibrary } from './SongLibrary'
import { Worldwide } from './Worldwide'
import styles from './MusicSearch.module.css'

const STYLES = ['Afrobeats', 'Amapiano', 'Afrobeat', 'K-pop', 'Dancehall', 'Bongo Flava', 'Bollywood', 'Salsa', 'Reggae', 'Hip hop', 'Gospel', 'Latin', 'Piano', 'Jazz', 'Lofi', 'Electronic', 'Classical', 'Rock', 'Folk']

type Results = { status: 'idle' } | { status: 'loading' } | { status: 'error' } | { status: 'ready'; releases: MusicRelease[]; page: number; hasMore: boolean }

/** Enough to choose a good part of the song, even for a short animation. */
const MIN_SECONDS = 90

function keepSeconds(): number {
  const state = useProjectStore.getState()
  return Math.max(MIN_SECONDS, selectActiveScene(state).durationFrames / state.project.fps + 30)
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** Finds openly licensed songs, plays them, and adds them at the playhead with their credit. */
export function MusicSearch({ onAdded }: { onAdded: () => void }) {
  const [world, setWorld] = useState<string | null>(null)
  const [mine, setMine] = useState(false)
  const [studio, setStudio] = useState(true)
  const projectId = useProjectStore(state => state.project.id)
  const browse = (terms: string | null, personal = false) => {
    setStudio(false)
    setMine(personal)
    setWorld(terms)
  }
  return (
    <div className={styles.search}>
      <div className={styles.sources} role="group" aria-label="Music source">
        <button type="button" aria-pressed={studio} onClick={() => setStudio(true)} data-testid="music-studio">Studio</button>
        <button type="button" aria-pressed={!studio && world === null} onClick={() => browse(null)}>For videos</button>
        <button type="button" aria-pressed={!studio && world !== null && !mine} onClick={() => browse('')}>Worldwide</button>
        <button type="button" aria-pressed={!studio && mine} onClick={() => browse('', true)}>My songs</button>
      </div>
      {studio ? <SongLibrary onAdded={onAdded} /> : world === null ? <Archive onAdded={onAdded} discover={browse} /> :
        <Worldwide key={projectId} initialTerms={world} mine={mine} showMine={() => setMine(true)} onAdded={onAdded} />}
    </div>
  )
}

function Archive({ onAdded, discover }: { onAdded: () => void; discover: (terms: string) => void }) {
  const notify = useEditorStore((state) => state.notify)
  const [terms, setTerms] = useState('')
  const [searched, setSearched] = useState('')
  const [newest, setNewest] = useState(false)
  const [nonCommercial, setNonCommercial] = useState(false)
  const [results, setResults] = useState<Results>({ status: 'idle' })
  const [collection, setCollection] = useState<{ id: string; tracks: MusicTrack[] } | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [tracks, setTracks] = useState<MusicTrack[] | 'loading' | 'error'>('loading')
  const [playing, setPlaying] = useState<string | null>(null)
  const [buffering, setBuffering] = useState(false)
  const [adding, setAdding] = useState<{ url: string; percent: number } | null>(null)
  const searchRequest = useRef<AbortController | null>(null)
  const trackRequest = useRef<AbortController | null>(null)
  const addRequest = useRef<AbortController | null>(null)
  const playerRef = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    const player = playerRef.current
    return () => {
      searchRequest.current?.abort()
      trackRequest.current?.abort()
      addRequest.current?.abort()
      if (player?.hasAttribute('src')) {
        player.pause()
        player.removeAttribute('src')
        player.load()
      }
    }
  }, [])

  const cancelDownload = () => {
    addRequest.current?.abort()
    addRequest.current = null
    setAdding(null)
  }

  const stop = () => {
    playerRef.current?.pause()
    setPlaying(null)
  }

  const search = async (query: string, includeNonCommercial: boolean, byDate = newest) => {
    cancelDownload()
    setNewest(byDate)
    trackRequest.current?.abort()
    stop()
    searchRequest.current?.abort()
    const request = (searchRequest.current = new AbortController())
    setSearched(query)
    setCollection(null)
    setOpenId(null)
    setLoadingMore(false)
    setResults({ status: 'loading' })
    try {
      const found = await searchMusic(query, { includeNonCommercial, page: 1, newest: byDate }, request.signal)
      if (!request.signal.aborted) setResults({ status: 'ready', page: 1, ...found })
    } catch {
      if (!request.signal.aborted) setResults({ status: 'error' })
    }
  }

  const openCollection = (chosen: SongCollection) => {
    cancelDownload()
    stop()
    searchRequest.current?.abort()
    trackRequest.current?.abort()
    setTerms('')
    setSearched('')
    setOpenId(null)
    setResults({ status: 'idle' })
    setCollection(collection?.id === chosen.id ? null : { id: chosen.id, tracks: collectionTracks(chosen, keepSeconds()) })
  }

  const showMore = async () => {
    const request = searchRequest.current
    if (results.status !== 'ready' || !request) return
    setLoadingMore(true)
    try {
      const page = results.page + 1
      const found = await searchMusic(searched, { includeNonCommercial: nonCommercial, page, newest }, request.signal)
      if (!request.signal.aborted) setResults({ status: 'ready', page, releases: [...results.releases, ...found.releases], hasMore: found.hasMore })
    } catch {
      if (!request.signal.aborted) notify('error', 'More music could not be loaded. Try again.')
    }
    if (!request.signal.aborted) setLoadingMore(false)
  }

  const toggleRelease = async (release: MusicRelease) => {
    cancelDownload()
    stop()
    trackRequest.current?.abort()
    if (openId === release.id) {
      setOpenId(null)
      return
    }
    const request = (trackRequest.current = new AbortController())
    setOpenId(release.id)
    setTracks('loading')
    try {
      const found = await loadTracks(release, keepSeconds(), request.signal)
      if (!request.signal.aborted) setTracks(found)
    } catch {
      if (!request.signal.aborted) setTracks('error')
    }
  }

  const togglePlay = async (track: MusicTrack) => {
    const player = playerRef.current
    if (!player) return
    if (playing === track.url) {
      stop()
      return
    }
    stopSoundPreview()
    setPlaying(track.url)
    setBuffering(true)
    player.src = track.url
    try {
      await player.play()
    } catch (error) {
      // Choosing another song interrupts this one; that is not a failure.
      if (error instanceof DOMException && error.name === 'AbortError') return
      setPlaying((current) => (current === track.url ? null : current))
      notify('error', 'This song could not be played.')
    }
  }

  const add = async (track: MusicTrack) => {
    const { credit } = track
    // Reuse a song that is already in the project instead of storing it twice.
    const known = useProjectStore.getState().project.audioAssets.find((asset) => asset.credit?.sourceUrl === credit.sourceUrl && asset.credit.title === credit.title)
    if (known) {
      stop()
      if (placeSound(known)) onAdded()
      return
    }
    const request = (addRequest.current = new AbortController())
    const projectId = useProjectStore.getState().project.id
    // The connection is better spent on the download.
    stop()
    setAdding({ url: track.url, percent: 0 })
    try {
      const result = await importAudioFile(await downloadTrack(track, request.signal, (fraction) => {
        const percent = Math.min(99, Math.floor(fraction * 100))
        setAdding((current) => (current?.url === track.url && current.percent !== percent ? { url: track.url, percent } : current))
      }))
      // The panel may have closed, or another project opened, during the download.
      if (request.signal.aborted || useProjectStore.getState().project.id !== projectId) return
      if (!result.ok) notify('error', result.error)
      else if (placeSound({ ...result.asset, name: credit.title, credit })) onAdded()
    } catch {
      if (!request.signal.aborted) notify('error', 'The song could not be downloaded. Check your connection or try another one.')
    } finally {
      if (!request.signal.aborted) setAdding(null)
    }
  }

  const trackRow = (track: MusicTrack) => (
    <div key={track.url} className={styles.track} data-playing={playing === track.url || undefined}>
      <IconButton
        size="sm"
        label={playing === track.url ? `Stop ${track.title}` : `Listen to ${track.title}`}
        icon={playing === track.url ? <Icons.Stop /> : <Icons.Play />}
        onClick={() => void togglePlay(track)}
        data-testid="music-play"
      />
      <span>
        {track.title}
        <small>
          {track.seconds ? clock(track.seconds) : ''}
          {playing === track.url && buffering ? ' · loading…' : track.addedSeconds ? ` · adds the first ${clock(track.addedSeconds)}` : ''}
        </small>
      </span>
      {adding?.url === track.url ? (
        <button
          type="button"
          className={styles.cancel}
          aria-label={`Cancel adding ${track.title}`}
          title="Cancel"
          onClick={cancelDownload}
          data-testid="music-cancel"
        >
          {adding.percent}% <Icons.Close />
        </button>
      ) : (
        <button type="button" className={styles.add} disabled={adding !== null} aria-label={`Add ${track.title}`} onClick={() => void add(track)} data-testid="music-add">
          Add
        </button>
      )}
    </div>
  )

  return (
    <section className={styles.search} aria-label="Find songs">
      <form
        role="search"
        className={styles.box}
        onSubmit={(event) => {
          event.preventDefault()
          void search(terms, nonCommercial)
        }}
      >
        <Icons.Search />
        <input type="search" value={terms} maxLength={80} placeholder="Song, artist or style" aria-label="Search for music" onChange={(event) => setTerms(event.target.value)} data-testid="music-query" />
        <button type="submit" disabled={!terms.trim()} data-testid="music-search">
          Search
        </button>
      </form>
      <div className={styles.chips}>
        <button type="button" aria-pressed={results.status !== 'idle' && !newest} onClick={() => void search(terms, nonCommercial, false)}>Popular</button>
        <button type="button" aria-pressed={results.status !== 'idle' && newest} onClick={() => void search(terms, nonCommercial, true)}>Newest</button>
        {results.status !== 'idle' && <button type="button" onClick={() => {
          cancelDownload()
          searchRequest.current?.abort()
          trackRequest.current?.abort()
          stop()
          setOpenId(null)
          setTerms('')
          setSearched('')
          setResults({ status: 'idle' })
          setNewest(false)
        }}>Reset</button>}
      </div>
      <label className={styles.option}>
        <input
          type="checkbox"
          checked={nonCommercial}
          onChange={(event) => {
            setNonCommercial(event.target.checked)
            if (results.status !== 'idle') void search(searched, event.target.checked)
          }}
          data-testid="music-non-commercial"
        />
        Include songs for non-commercial videos only
      </label>

      <div aria-live="polite">
        {results.status === 'idle' && !collection && <p className={styles.note}>Browse Internet Archive releases. Check each licence before publishing. For chart hits, try Worldwide.</p>}
        {results.status === 'loading' && <p className={styles.note}>Searching…</p>}
        {results.status === 'error' && <p className={styles.note}>The music archive didn’t answer. Check your connection and search again.</p>}
        {results.status === 'ready' && results.releases.length === 0 && <p className={styles.note}>{searched ? `Nothing found for “${searched}”.` : 'No matching releases on this page.'} {searched && <button type="button" className={styles.link} onClick={() => discover(searched)}>Search Worldwide</button>}</p>}
      </div>

      {results.status === 'ready' && results.releases.length > 0 && (
        <ul className={styles.releases}>
          {results.releases.map((release) => (
            <li key={release.id}>
              <button type="button" className={styles.release} aria-expanded={openId === release.id} onClick={() => void toggleRelease(release)} data-testid="music-release">
                <span>
                  <strong>{release.title}</strong>
                  <small>{release.artist}{release.date && ` · ${release.date}`}</small>
                </span>
                <em data-limited={release.nonCommercial || undefined} title={release.nonCommercial ? 'Non-commercial videos only, with credit' : release.license === 'CC0' ? 'Any video, no credit needed' : 'Any video, with credit'}>
                  {release.license}
                </em>
                <Icons.ChevronDown />
              </button>
              {openId === release.id && (
                <div className={styles.tracks}>
                  {tracks === 'loading' && <p className={styles.note}>Loading songs…</p>}
                  {tracks === 'error' && <p className={styles.note}>These songs could not be loaded.</p>}
                  {Array.isArray(tracks) && tracks.length === 0 && <p className={styles.note}>No MP3 songs here.</p>}
                  {Array.isArray(tracks) &&
                    tracks.map(trackRow)}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {results.status === 'ready' && results.hasMore && (
        <button type="button" className={styles.more} disabled={loadingMore} onClick={() => void showMore()}>
          {loadingMore ? 'Loading…' : 'Show more'}
        </button>
      )}
      <h3 className={styles.label}>Songs for an occasion</h3>
      <div className={styles.chips}>
        {SONG_COLLECTIONS.map((each) => (
          <button key={each.id} type="button" aria-pressed={collection?.id === each.id} onClick={() => openCollection(each)} data-testid={`songs-${each.id}`}>
            {each.label}
          </button>
        ))}
      </div>
      {collection && (
        <div className={styles.collection} data-testid="song-collection">
          {collection.tracks.map(trackRow)}
          <p className={styles.note}>By {COLLECTION_ARTIST}. Free for any video, also for business, as long as you credit him. Select the song in your video to copy the credit.</p>
        </div>
      )}
      <h3 className={styles.label}>Search by style</h3>
      <div className={styles.chips}>
        {STYLES.map((style) => (
          <button
            key={style}
            type="button"
            aria-pressed={searched === style}
            onClick={() => {
              setTerms(style)
              void search(style, nonCommercial)
            }}
          >
            {style}
          </button>
        ))}
      </div>
      <audio ref={playerRef} preload="none" onPlaying={() => setBuffering(false)} onWaiting={() => setBuffering(true)} onEnded={() => setPlaying(null)} />
    </section>
  )
}
