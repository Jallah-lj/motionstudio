import { useEffect, useMemo, useRef, useState } from 'react'
import { builtInSound, SOUND_LIBRARY } from '../../audio/sound-library'
import { GENRES } from '../../audio/music/genres'
import type { GenreId } from '../../audio/music/genres'
import { writeSong } from '../../audio/music/composer'
import { AUDIO_ACCEPT_ATTRIBUTE, importAudioFile } from '../../services/audio-import'
import { placeSong, videoSeconds } from '../../services/music/add-song'
import { newSeed, SONG_LIBRARY } from '../../services/music/made-songs'
import type { LibrarySong } from '../../services/music/made-songs'
import { loadTracks, searchMusic } from '../../services/music/music-archive'
import type { MusicRelease } from '../../services/music/music-archive'
import { assetSong, madeSong, trackSong } from '../../services/music/song'
import type { Song } from '../../services/music/song'
import { COLLECTION_ARTIST, collectionTracks, SONG_COLLECTIONS } from '../../services/music/song-collections'
import { soundOfVideo } from '../../services/video-sound'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useSongStore } from '../../stores/song-store'
import { createId } from '../../utils/id'
import { Icons } from '../icons'
import { coverStyle, useAddSong } from './song-tools'
import type { SongAdder } from './song-tools'
import { NowPlaying, SongRow } from './SongList'
import styles from './MusicSearch.module.css'
import { VoiceRecorder } from './VoiceRecorder'
import { Worldwide } from './Worldwide'

const STYLES = ['Afrobeats', 'Amapiano', 'K-pop', 'Dancehall', 'Bongo Flava', 'Bollywood', 'Salsa', 'Reggae', 'Hip hop', 'Gospel', 'Latin', 'Piano', 'Jazz', 'Lofi', 'Electronic', 'Classical', 'Rock', 'Folk']
const TABS = [
  { id: 'discover', name: 'Discover' },
  { id: 'search', name: 'Search' },
  { id: 'charts', name: 'Charts' },
  { id: 'mine', name: 'My music' },
] as const
type Tab = (typeof TABS)[number]['id']

/** Enough to choose a good part of the song, even for a short video. */
const keepSeconds = () => Math.max(90, videoSeconds() + 30)

/** Every way to music: listen first, choose the part, then put it on the video with one tap. */
export function MusicSearch({ onAdded }: { onAdded: () => void }) {
  const [tab, setTab] = useState<Tab>('discover')
  const [terms, setTerms] = useState('')
  const projectId = useProjectStore((state) => state.project.id)
  const changing = useProjectStore((state) => selectActiveScene(state).audio)
  const changingId = useEditorStore((state) => state.changingSoundId)
  const adder = useAddSong(onAdded)
  /** Songs chosen from this device. They are shown in the charts too, next to their names. */
  const [files, setFiles] = useState<Song[]>([])
  useEffect(() => () => useSongStore.getState().close(), [])
  const old = changing.find(({ id }) => id === changingId)
  const find = (words: string) => {
    setTerms(words)
    setTab('search')
  }

  return (
    <div className={styles.music}>
      {old && (
        <p className={styles.changing} data-testid="changing-song">
          <Icons.Change />
          <span>
            Choose what plays instead of <b>{old.name}</b>. Its place and fades stay.
          </span>
          <button type="button" onClick={() => useEditorStore.getState().changeSound(null)}>
            Cancel
          </button>
        </p>
      )}
      <div className={styles.tabs} role="tablist" aria-label="Music">
        {TABS.map(({ id, name }) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} data-testid={`music-tab-${id}`}>
            {name}
          </button>
        ))}
      </div>
      {tab === 'discover' && <Discover adder={adder} find={find} />}
      {tab === 'search' && <Search key={terms} adder={adder} initialTerms={terms} discover={() => setTab('charts')} />}
      {tab === 'charts' && <Worldwide key={projectId} initialTerms="" files={files} onAdded={onAdded} />}
      {tab === 'mine' && <MyMusic adder={adder} onAdded={onAdded} files={files} addFiles={(songs) => setFiles((before) => [...songs, ...before])} />}
      <NowPlaying adder={adder} />
    </div>
  )
}

type Shelf = { kind: 'genre'; id: GenreId } | { kind: 'occasion'; id: string } | { kind: 'saved' } | { kind: 'recent' } | { kind: 'loops' }

/** A few songs of different kinds, the same ones for the same project. */
function suggestions(projectId: string): Song[] {
  let hash = 5
  for (const letter of projectId) hash = (hash * 33 + letter.charCodeAt(0)) >>> 0
  return Array.from({ length: 6 }, (_, index) => {
    const genre = GENRES[(hash + index * 7) % GENRES.length]
    const shelf = SONG_LIBRARY.get(genre.id)!
    return madeSong(shelf[(hash >>> (index + 3)) % shelf.length])
  })
}

function Discover({ adder, find }: { adder: SongAdder; find: (terms: string) => void }) {
  const [shelf, setShelf] = useState<Shelf | null>(null)
  const [words, setWords] = useState('')
  const [written, setWritten] = useState<LibrarySong[]>([])
  const projectId = useProjectStore((state) => state.project.id)
  const saved = useSongStore((state) => state.saved)
  const recent = useSongStore((state) => state.recent)
  const offered = useMemo(() => suggestions(projectId), [projectId])
  const wanted = words.trim().toLowerCase()
  const everything = useMemo(() => [...GENRES.flatMap(({ id }) => SONG_LIBRARY.get(id)!.map(madeSong)), ...SONG_COLLECTIONS.flatMap((collection) => collectionTracks(collection, keepSeconds()).map(trackSong))], [])
  const found = wanted ? everything.filter(({ title, artist }) => `${title} ${artist}`.toLowerCase().includes(wanted)) : []
  const rows = (songs: readonly Song[]) => songs.map((song) => <SongRow key={song.key} song={song} adder={adder} />)

  if (shelf && !wanted) {
    const genre = shelf.kind === 'genre' ? GENRES.find(({ id }) => id === shelf.id)! : null
    const occasion = shelf.kind === 'occasion' ? SONG_COLLECTIONS.find(({ id }) => id === shelf.id)! : null
    const title = genre?.name ?? occasion?.label ?? { saved: 'Saved songs', recent: 'Used lately', loops: 'Short loops', genre: '', occasion: '' }[shelf.kind]
    const writeNew = () => {
      const seed = newSeed()
      const { name, tempo } = writeSong(genre!.id, seed, 8)
      const song = { genre: genre!.id, seed, name, tempo }
      setWritten((songs) => [song, ...songs].slice(0, 30))
      useSongStore.getState().toggle(madeSong(song), videoSeconds())
    }
    return (
      <section aria-label={title} data-testid="song-shelf">
        <div className={styles.shelfHead}>
          <button type="button" onClick={() => setShelf(null)} aria-label="Back to all music" data-testid="shelf-back">
            <Icons.Back />
          </button>
          <div>
            <h3>{title}</h3>
            {genre && <small>{genre.mood}</small>}
            {occasion && <small>By {COLLECTION_ARTIST}</small>}
          </div>
        </div>
        {genre && (
          <button type="button" className={styles.write} onClick={writeNew} data-testid="write-song">
            <Icons.Sparkles />
            <span>
              <strong>Write me a new one</strong>
              <small>{genre.name} that nobody else has</small>
            </span>
          </button>
        )}
        {genre && rows([...written.filter((song) => song.genre === genre.id), ...SONG_LIBRARY.get(genre.id)!].map(madeSong))}
        {occasion && rows(collectionTracks(occasion, keepSeconds()).map(trackSong))}
        {shelf.kind === 'saved' && rows(saved)}
        {shelf.kind === 'recent' && rows(recent)}
        {shelf.kind === 'loops' && rows(SOUND_LIBRARY.filter(({ category }) => category === 'music').map(({ id, label }) => ({ ...assetSong(builtInSound(id)), title: label, artist: 'Loop' })))}
        {occasion && <p className={styles.note}>Free for any video, also for business, as long as you name him. Select the song in your video to copy the credit.</p>}
        {genre && <p className={styles.note}>Written and played by MotionStudio on this device. No credit is needed.</p>}
      </section>
    )
  }

  return (
    <section className={styles.search} aria-label="Discover music">
      <form
        role="search"
        className={styles.box}
        onSubmit={(event) => {
          event.preventDefault()
          if (wanted) find(words.trim())
        }}
      >
        <Icons.Search />
        <input type="search" value={words} maxLength={80} placeholder="Songs, moods and occasions" aria-label="Find a song here" onChange={(event) => setWords(event.target.value)} data-testid="song-query" />
      </form>
      {wanted ? (
        <div>
          {rows(found.slice(0, 40))}
          {found.length === 0 && <p className={styles.note}>Nothing here is called “{words.trim()}”.</p>}
          <button type="button" className={styles.more} onClick={() => find(words.trim())} data-testid="song-query-web">
            Search the web for “{words.trim()}”
          </button>
        </div>
      ) : (
        <>
          {(saved.length > 0 || recent.length > 0) && (
            <div className={styles.kept}>
              {saved.length > 0 && (
                <button type="button" onClick={() => setShelf({ kind: 'saved' })} data-testid="shelf-saved">
                  <Icons.Heart /> Saved <small>{saved.length}</small>
                </button>
              )}
              {recent.length > 0 && (
                <button type="button" onClick={() => setShelf({ kind: 'recent' })} data-testid="shelf-recent">
                  <Icons.Recent /> Used lately <small>{recent.length}</small>
                </button>
              )}
            </div>
          )}
          <div>
            <h3 className={styles.title}>For this video</h3>
            {rows(offered)}
          </div>
          <div>
            <h3 className={styles.title}>Music by kind</h3>
            <div className={styles.tiles}>
              {GENRES.map(({ id, name }) => (
                <button key={id} type="button" style={coverStyle(name)} onClick={() => setShelf({ kind: 'genre', id })} data-testid={`song-kind-${id}`}>
                  {name}
                </button>
              ))}
              <button type="button" style={coverStyle('Short loops')} onClick={() => setShelf({ kind: 'loops' })} data-testid="song-loops">
                Short loops
              </button>
            </div>
          </div>
          <div>
            <h3 className={styles.title}>For an occasion</h3>
            <div className={styles.tiles}>
              {SONG_COLLECTIONS.map(({ id, label }) => (
                <button key={id} type="button" style={coverStyle(label)} onClick={() => setShelf({ kind: 'occasion', id })} data-testid={`songs-${id}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  )
}

type Results = { status: 'idle' } | { status: 'loading' } | { status: 'error' } | { status: 'ready'; releases: MusicRelease[]; page: number; hasMore: boolean }

/** Openly licensed songs of the Internet Archive. */
function Search({ adder, initialTerms, discover }: { adder: SongAdder; initialTerms: string; discover: () => void }) {
  const notify = useEditorStore((state) => state.notify)
  const [terms, setTerms] = useState(initialTerms)
  const [searched, setSearched] = useState('')
  const [newest, setNewest] = useState(false)
  const [nonCommercial, setNonCommercial] = useState(false)
  const [results, setResults] = useState<Results>({ status: 'idle' })
  const [loadingMore, setLoadingMore] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [tracks, setTracks] = useState<Song[] | 'loading' | 'error'>('loading')
  const searchRequest = useRef<AbortController | null>(null)
  const trackRequest = useRef<AbortController | null>(null)

  const search = async (query: string, includeNonCommercial: boolean, byDate = newest) => {
    adder.cancel()
    setNewest(byDate)
    trackRequest.current?.abort()
    searchRequest.current?.abort()
    const request = (searchRequest.current = new AbortController())
    setSearched(query)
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
  // Words brought along from Discover are searched for at once.
  const first = useRef(search)
  useEffect(() => {
    const timer = initialTerms ? setTimeout(() => void first.current(initialTerms, false, false)) : undefined
    return () => {
      clearTimeout(timer)
      searchRequest.current?.abort()
      trackRequest.current?.abort()
    }
  }, [initialTerms])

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
    trackRequest.current?.abort()
    if (openId === release.id) return setOpenId(null)
    const request = (trackRequest.current = new AbortController())
    setOpenId(release.id)
    setTracks('loading')
    try {
      const found = await loadTracks(release, keepSeconds(), request.signal)
      if (!request.signal.aborted) setTracks(found.map(trackSong))
    } catch {
      if (!request.signal.aborted) setTracks('error')
    }
  }

  return (
    <section className={styles.search} aria-label="Find songs">
      <form
        role="search"
        className={styles.box}
        onSubmit={(event) => {
          event.preventDefault()
          if (terms.trim()) void search(terms, nonCommercial)
        }}
      >
        <Icons.Search />
        <input type="search" value={terms} maxLength={80} placeholder="Song, artist or style" aria-label="Search for music" onChange={(event) => setTerms(event.target.value)} data-testid="music-query" />
        <button type="submit" disabled={!terms.trim()} data-testid="music-search">
          Search
        </button>
      </form>
      <div className={styles.chips}>
        <button type="button" aria-pressed={results.status !== 'idle' && !newest} onClick={() => void search(terms, nonCommercial, false)}>
          Popular
        </button>
        <button type="button" aria-pressed={results.status !== 'idle' && newest} onClick={() => void search(terms, nonCommercial, true)}>
          Newest
        </button>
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
        {results.status === 'idle' && <p className={styles.note}>Songs from around the world that their makers share with an open licence. The label beside each shows what it asks for.</p>}
        {results.status === 'loading' && <p className={styles.note}>Searching…</p>}
        {results.status === 'error' && <p className={styles.note}>The music archive didn’t answer. Check your connection and search again.</p>}
        {results.status === 'ready' && results.releases.length === 0 && (
          <p className={styles.note}>
            {searched ? `Nothing found for “${searched}”.` : 'No matching releases on this page.'}{' '}
            {searched && (
              <button type="button" className={styles.link} onClick={discover}>
                Look in the charts
              </button>
            )}
          </p>
        )}
      </div>

      {results.status === 'ready' && results.releases.length > 0 && (
        <ul className={styles.releases}>
          {results.releases.map((release) => (
            <li key={release.id}>
              <button type="button" className={styles.release} aria-expanded={openId === release.id} onClick={() => void toggleRelease(release)} data-testid="music-release">
                <span>
                  <strong>{release.title}</strong>
                  <small>
                    {release.artist}
                    {release.date && ` · ${release.date}`}
                  </small>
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
                  {Array.isArray(tracks) && tracks.map((song) => <SongRow key={song.key} song={song} adder={adder} />)}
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
    </section>
  )
}

/** Songs brought in from this device, the sound of a video, and a voice. */
function MyMusic({ adder, onAdded, files, addFiles }: { adder: SongAdder; onAdded: () => void; files: readonly Song[]; addFiles: (songs: Song[]) => void }) {
  const notify = useEditorStore((state) => state.notify)
  const assets = useProjectStore((state) => state.project.audioAssets)
  const [busy, setBusy] = useState<string | null>(null)
  const songInput = useRef<HTMLInputElement>(null)
  const videoInput = useRef<HTMLInputElement>(null)
  const read = async (chosen: File[]) => {
    const project = useProjectStore.getState().project.id
    const gone = () => !songInput.current || useProjectStore.getState().project.id !== project
    // One song goes straight onto the video; several wait in the list to be listened to.
    if (chosen.length > 1) {
      addFiles(chosen.map((source): Song => ({ kind: 'file', key: `file-${createId()}`, title: source.name.replace(/\.[^.]+$/, ''), artist: 'On this device', seconds: null, source })))
      return
    }
    setBusy('Reading the song…')
    try {
      const result = await importAudioFile(chosen[0])
      if (gone()) return
      if (!result.ok) notify('error', result.error)
      else if (placeSong(result.asset)) onAdded()
    } catch {
      notify('error', 'Could not read this sound. Try a different file.')
    } finally {
      setBusy(null)
    }
  }
  const readVideo = async (file: File) => {
    const project = useProjectStore.getState().project.id
    setBusy('Taking the sound out of the video…')
    const result = await soundOfVideo(file, file.name.replace(/\.[^.]+$/, ''))
    setBusy(null)
    if (!videoInput.current || useProjectStore.getState().project.id !== project) return
    if (!result.ok) notify('error', result.error)
    else if (placeSong(result.asset)) onAdded()
  }

  return (
    <section className={styles.search} aria-label="My music">
      <div className={styles.ways}>
        <button type="button" disabled={busy !== null} onClick={() => songInput.current?.click()} data-testid="import-sound">
          <Icons.Upload />
          <b>Add a song</b>
          <small>MP3, WAV, M4A or FLAC</small>
        </button>
        <button type="button" disabled={busy !== null} onClick={() => videoInput.current?.click()} data-testid="extract-sound">
          <Icons.Video />
          <b>Sound of a video</b>
          <small>Takes out the sound only</small>
        </button>
      </div>
      {busy && (
        <p className={styles.note} role="status">
          {busy}
        </p>
      )}
      <input
        ref={songInput}
        type="file"
        multiple
        hidden
        accept={AUDIO_ACCEPT_ATTRIBUTE}
        data-testid="sound-input"
        onChange={(event) => {
          const chosen = [...(event.target.files ?? [])]
          event.target.value = ''
          if (chosen.length > 0 && busy === null) void read(chosen)
        }}
      />
      <input
        ref={videoInput}
        type="file"
        hidden
        accept="video/*,.mp4,.mov,.webm,.mkv"
        data-testid="extract-input"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file && busy === null) void readVideo(file)
        }}
      />
      <VoiceRecorder onAdded={onAdded} />
      {(files.length > 0 || assets.length > 0) && (
        <div data-testid="my-songs">
          <h3 className={styles.title}>Here and in this project</h3>
          {[...files, ...assets.map(assetSong)].map((song) => (
            <SongRow key={song.key} song={song} adder={adder} />
          ))}
        </div>
      )}
      <p className={styles.note}>Only use music you have permission to use. Your files stay on this device until you share or sync the project.</p>
    </section>
  )
}
