import { useEffect, useRef, useState } from 'react'
import { getDesktop } from '../../services/desktop'
import { loadCatalog, markets, newestFirst } from '../../services/music/world-catalog'
import type { CatalogQuery, Listing } from '../../services/music/world-catalog'
import { AUDIO_ACCEPT_ATTRIBUTE } from '../../services/audio-import'
import { matchSong } from '../../services/music/local-songs'
import type { LocalSong } from '../../services/music/local-songs'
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

export function Worldwide({ initialTerms, onAdded, mine, showMine }: {
  initialTerms: string; onAdded: () => void; mine: boolean; showMine: () => void
}) {
  const assets = useProjectStore(state => state.project.audioAssets)
  const [files, setFiles] = useState<(LocalSong & { assetId?: string })[]>([])
  const [filter, setFilter] = useState('')
  const [active, setActive] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const target = useRef<string | undefined>(undefined)
  const counter = useRef(0)
  const imported = new Set(files.map(item => item.assetId))
  const songs = [
    ...files.map(item => ({ ...item, source: assets.find(asset => asset.id === item.assetId) ?? item.source })),
    ...assets.filter(asset => !imported.has(asset.id)).map(source => ({ key: 'project-' + source.id, source })),
  ]
  const added = (song: LocalSong, assetId: string) => {
    if (!('dataUrl' in song.source)) setFiles(previous => previous.map(item => item.key === song.key ? { ...item, assetId } : item))
    onAdded()
  }
  const chooseFile = (id?: string) => {
    target.current = id
    const input = fileInput.current!
    input.multiple = !id
    input.click()
  }
  const [country, setCountry] = useState(defaultMarket)
  const [terms, setTerms] = useState(initialTerms)
  const [query, setQuery] = useState<CatalogQuery | null>(() => initialTerms
    ? { kind: 'search', terms: initialTerms }
    : getDesktop() ? null : { kind: 'chart' })
  const [artist, setArtist] = useState<Extract<CatalogQuery, { kind: 'artist' }> | null>(null)
  const current = artist ?? query
  const visible = songs.filter(song => song.source.name.toLowerCase().includes(filter.trim().toLowerCase()))

  return (
    <section className={styles.search} aria-label={mine ? 'My music' : 'Worldwide music'}>
      <input ref={fileInput} type="file" hidden accept={AUDIO_ACCEPT_ATTRIBUTE} onChange={event => {
        const listingId = target.current
        const selected = Array.from(event.target.files ?? [], source => ({ key: 'file-' + counter.current++, source, listingId }))
        event.target.value = ''
        if (!selected.length) return
        setFiles(previous => [...selected, ...previous.filter(item => !listingId || item.listingId !== listingId)])
        if (!listingId) {
          setFilter('')
          showMine()
          setActive(selected[0].key)
        }
      }} />
      <button type="button" className={styles.pickSongs} onClick={() => chooseFile()}><Icons.Upload /> Choose songs</button>
      {mine ? <>
        <p className={styles.note}>Pick one or more audio files to preview here. Use music you have permission to share. Only songs you add are saved in your project.</p>
        {songs.length > 0 && <label className={styles.box}>
          <Icons.Search />
          <input type="search" aria-label="Search my songs" placeholder="Search my songs" value={filter} onChange={event => setFilter(event.target.value)} />
        </label>}
        {filter && !visible.length && <p role="status" className={styles.note}>No matching files.</p>}
        <ul className={styles.releases} aria-label="My songs">
          {visible.map(song => <li key={song.key}>
            <button type="button" className={styles.release} aria-expanded={active === song.key} onClick={() => setActive(active === song.key ? '' : song.key)}>
              <Icons.Music /><span><strong dir="auto">{song.source.name}</strong><small>{'dataUrl' in song.source ? 'In this project' : 'On this device'}</small></span>
              <Icons.ChevronDown />
            </button>
            {active === song.key && <SongPlayer key={'id' in song.source ? song.source.id : song.key} song={song} onAdded={added} />}
          </li>)}
        </ul>
      </> : <>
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
        <p className={styles.note}>Charts and search show song details. Choose files you have permission to use to listen here and add music to your video.</p>
        {artist && <button type="button" className={styles.link} onClick={() => setArtist(null)}><Icons.Back /> Back to {query?.kind === 'chart' ? 'chart' : 'results'}</button>}
        {current && <Results key={country + JSON.stringify(current)} country={country} query={current} chooseFile={chooseFile} songs={songs} onAdded={added}
          onArtist={(artistId, name) => setArtist({ kind: 'artist', artistId, name })} />}
      </>}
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
