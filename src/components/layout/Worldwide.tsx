import { useEffect, useRef, useState } from 'react'
import { getDesktop } from '../../services/desktop'
import { loadCatalog, markets, newestFirst } from '../../services/music/world-catalog'
import type { CatalogQuery, Listing } from '../../services/music/world-catalog'
import { AUDIO_ACCEPT_ATTRIBUTE } from '../../services/audio-import'
import { matchSong } from '../../services/music/local-songs'
import type { LocalSong } from '../../services/music/local-songs'
import type { Song } from '../../services/music/song'
import { useProjectStore } from '../../stores/project-store'
import { SongPlayer } from './SongPlayer'
import { Icons } from '../icons'
import styles from './MusicSearch.module.css'

const names = new Intl.DisplayNames(['en'], { type: 'region' })
const countries = [...markets].map(code => ({ code, name: names.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name))
const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })

function defaultMarket() {
  const region = new Intl.Locale(navigator.language).maximize().region
  return region && markets.has(region) ? region : 'US'
}

interface Playback {
  songs: LocalSong[]
  chooseFile: (id: string) => void
  onAdded: (song: LocalSong, assetId: string) => void
}

/** What people listen to in every country. The charts only show names; the recordings are the user's own. */
export function Worldwide({ initialTerms, onAdded, files: known }: { initialTerms: string; onAdded: () => void; files: readonly Song[] }) {
  const assets = useProjectStore(state => state.project.audioAssets)
  const [files, setFiles] = useState<LocalSong[]>([])
  /** The asset each file became when it was added. */
  const [placed, setPlaced] = useState<Record<string, string>>({})
  const fileInput = useRef<HTMLInputElement>(null)
  const target = useRef<string | undefined>(undefined)
  const counter = useRef(0)
  const own: LocalSong[] = [...known.flatMap(song => song.kind === 'file' ? [{ key: song.key, source: song.source }] : []), ...files]
  const imported = new Set(own.map(item => placed[item.key]))
  const songs: LocalSong[] = [
    ...own.map(item => ({ ...item, source: assets.find(asset => asset.id === placed[item.key]) ?? item.source })),
    ...assets.filter(asset => !imported.has(asset.id)).map(source => ({ key: 'project-' + source.id, source })),
  ]
  const added = (song: LocalSong, assetId: string) => {
    if (!('dataUrl' in song.source)) setPlaced(previous => ({ ...previous, [song.key]: assetId }))
    onAdded()
  }
  const chooseFile = (id: string) => {
    target.current = id
    fileInput.current!.click()
  }
  const [country, setCountry] = useState(defaultMarket)
  const [terms, setTerms] = useState(initialTerms)
  const [query, setQuery] = useState<CatalogQuery | null>(() => initialTerms
    ? { kind: 'search', terms: initialTerms }
    : getDesktop() ? null : { kind: 'chart' })
  const [artist, setArtist] = useState<Extract<CatalogQuery, { kind: 'artist' }> | null>(null)
  const current = artist ?? query

  return (
    <section className={styles.search} aria-label="Worldwide music">
      <input ref={fileInput} type="file" hidden accept={AUDIO_ACCEPT_ATTRIBUTE} onChange={event => {
        const listingId = target.current
        const selected = Array.from(event.target.files ?? [], source => ({ key: 'file-' + counter.current++, source, listingId }))
        event.target.value = ''
        if (selected.length) setFiles(previous => [...selected, ...previous.filter(item => item.listingId !== listingId)])
      }} />
        <form className={styles.box} role="search" onSubmit={event => {
          event.preventDefault()
          if (!terms.trim()) return
          setArtist(null)
          setQuery({ kind: 'search', terms: terms.trim() })
        }}>
          <Icons.Search />
          <input type="search" aria-label="Worldwide song or artist" placeholder="Song or artist" maxLength={80} value={terms} onChange={event => setTerms(event.target.value)} />
          <button type="submit" disabled={!terms.trim()}>Search</button>
        </form>
        <div className={styles.chips} role="group" aria-label="Discover Liberia">
          <button type="button" aria-pressed={country === 'LR'} onClick={() => {
            setCountry('LR')
            setArtist(null)
            setTerms('')
            setQuery(getDesktop() ? null : { kind: 'chart' })
          }}>Liberia</button>
          {country === 'LR' && ['JZyNO', 'Teddyride', 'Bucky Raw', 'Kobazzie', 'Takun J'].map(name => (
            <button key={name} type="button" onClick={() => {
              setTerms(name)
              setArtist(null)
              setQuery({ kind: 'search', terms: name })
            }}>{name}</button>
          ))}
        </div>
        <div className={styles.controls}>
          <select aria-label="Music country" value={country} onChange={event => setCountry(event.target.value)}>
            {countries.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
          </select>
          {!getDesktop() && <button type="button" className={styles.link} onClick={() => {
            setTerms('')
            setArtist(null)
            setQuery({ kind: 'chart' })
          }}>Top songs</button>}
        </div>
        <p className={styles.note}>See what is popular, then choose your own file of the song to hear it here and add it. Use music you have permission to use.</p>
        {artist && <button type="button" className={styles.link} onClick={() => setArtist(null)}><Icons.Back /> Back to {query?.kind === 'chart' ? 'chart' : 'results'}</button>}
        {current && <Results key={country + JSON.stringify(current)} country={country} query={current} chooseFile={chooseFile} songs={songs} onAdded={added}
          onArtist={(artistId, name) => setArtist({ kind: 'artist', artistId, name })} />}
    </section>
  )
}

type Props = Playback & { country: string; query: CatalogQuery; onArtist: (id: string, name: string) => void }
function Results({ country, query, chooseFile, songs, onAdded, onArtist }: Props) {
  const [items, setItems] = useState<Listing[] | 'loading' | 'error'>('loading')
  const [newest, setNewest] = useState(false)
  const [open, setOpen] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    void loadCatalog(country, query, signal).then(
      data => { if (!signal.aborted) setItems(data) },
      () => { if (!signal.aborted) setItems('error') },
    )
    return () => controller.abort()
  }, [country, query, attempt])

  if (items === 'loading') return <p role="status" className={styles.note}>Finding songs…</p>
  if (items === 'error') return (
    <p role="status" className={styles.note}>
      {query.kind === 'chart' ? 'Chart unavailable. Try an artist search or another country.' : 'Search is unavailable. Try again in a moment.'}{' '}
      <button type="button" className={styles.link} onClick={() => { setItems('loading'); setAttempt(value => value + 1) }}>Retry</button>
    </p>
  )
  if (!items.length) return <p role="status" className={styles.note}>No songs found here. Try another country or spelling.</p>
  const chart = query.kind === 'chart'
  const heading = chart ? 'Top ' + items.length : query.kind === 'artist' ? 'Latest · ' + query.name : 'Results for “' + query.terms + '”'
  return (
    <>
      <div className={styles.controls}>
        <strong role="status">{heading}</strong>
        {query.kind !== 'artist' && <button className={styles.link} type="button" aria-pressed={newest} onClick={() => setNewest(!newest)}>
          {newest ? (chart ? 'Chart order' : 'Best match') : 'Newest first'}
        </button>}
      </div>
      <ul className={styles.releases}>
        {(newest ? newestFirst(items) : items).map((song, index) => {
          const match = matchSong(songs, song)
          return <li key={song.id}>
            <button type="button" className={styles.release} aria-expanded={open === song.id} onClick={() => setOpen(open === song.id ? '' : song.id)}>
              {chart && !newest && <b className={styles.rank}>{String(index + 1).padStart(2, '0')}</b>}
              <span>
                <strong dir="auto">{song.name}</strong>
                <small>{match && <b className={styles.available}>Play here · </b>}{song.artistName}{song.releaseDate && ' · ' + dateFormat.format(new Date(song.releaseDate))}</small>
              </span>
              <Icons.ChevronDown />
            </button>
            {open === song.id && (
              <div className={styles.actions}>
                {query.kind !== 'artist' && song.artistId && <button type="button" className={styles.link} onClick={() => onArtist(song.artistId!, song.artistName)}>Latest from {song.artistName} <Icons.ArrowRight /></button>}
                {match && <SongPlayer key={match.key} song={match} onAdded={onAdded} />}
                <button className={match ? styles.link : styles.add} type="button" onClick={() => chooseFile(song.id)}>
                  <Icons.Upload /> {match ? 'Choose another file' : 'Choose a file to play'}
                </button>
              </div>
            )}
          </li>
        })}
      </ul>
    </>
  )
}
