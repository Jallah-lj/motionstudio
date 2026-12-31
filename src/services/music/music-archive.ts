import { z } from 'zod'
import { LIMITS } from '../../engine/types'
import type { AudioCredit } from '../../engine/types'

/**
 * Searches openly licensed music in the Internet Archive. It needs no key and
 * allows loading its files from other sites. Only label and artist collections
 * are searched: general uploads often carry licences the uploader had no right to give.
 */
const HOST = 'https://archive.org'
const COLLECTIONS = 'collection:(netlabels OR jamendo-albums OR freemusicarchive)'
/** Licences that allow videos of any kind. "No derivatives" and "share alike" would restrict the user's video, so they are left out. */
const ANY_USE = '(licenseurl:*creativecommons.org\\/licenses\\/by\\/* OR licenseurl:*creativecommons.org\\/publicdomain\\/zero*)'
const NON_COMMERCIAL = 'licenseurl:*creativecommons.org\\/licenses\\/by-nc\\/*'
const PAGE_SIZE = 20
const MAX_TRACKS = 60
const TIMEOUT_MS = 20_000
/** Room for embedded cover art, which comes before the music in the file. */
const ARTWORK_BYTES = 200 * 1024
const DOWNLOAD_TIMEOUT_MS = 180_000
/** Titles that show a file was copied from a video or streaming site, whatever licence it claims. */
const RIPPED = /\b(240|360|480|720|1080)p\b|converter|youtube|spotify|mp3 ?download|official (music )?video/i
/** About three minutes of MP3. Keeps a project with a song small enough to sync and share. */
export const MAX_SONG_BYTES = 4 * 1024 * 1024

export interface MusicRelease {
  id: string
  title: string
  artist: string
  license: string
  licenseUrl: string
  nonCommercial: boolean
  date?: string
}

export interface MusicTrack {
  title: string
  url: string
  seconds: number | null
  /** Set when only the start of the track is added. */
  addedSeconds: number | null
  /** How much of the file to download. */
  bytes: number
  credit: AudioCredit
}

/** The archive returns either one value or a list for most fields. */
const text = z.union([z.string(), z.number().transform(String), z.array(z.union([z.string(), z.number()])).transform((values) => values.join(', '))])
const searchSchema = z.object({
  response: z.object({
    numFound: z.number(),
    docs: z.array(z.object({ identifier: z.string().regex(/^[\w.-]+$/), title: text.optional(), creator: text.optional(), date: text.nullish(), licenseurl: text.optional() })),
  }),
})
const metadataSchema = z.object({
  files: z.array(z.object({ name: z.string(), title: text.optional(), creator: text.optional(), artist: text.optional(), length: text.optional(), size: text.optional(), track: text.optional() })),
})

/** Keeps letters and digits of every script, so nothing typed can act as search syntax. */
export function buildQuery(terms: string, includeNonCommercial: boolean): string | null {
  const words = terms.normalize('NFC').match(/[\p{L}\p{M}\p{N}]+/gu)?.slice(0, 8)
  if (!words) return null
  // Quoted, so words such as "or" and "not" stay words.
  const all = words.map((word) => `"${word}"`).join(' AND ')
  const licence = includeNonCommercial ? `(${ANY_USE} OR ${NON_COMMERCIAL})` : ANY_USE
  return `(title:(${all}) OR creator:(${all}) OR subject:(${all})) AND mediatype:audio AND ${COLLECTIONS} AND ${licence}`
}

/** Reads a Creative Commons address; null for anything this app doesn't offer. */
export function parseLicense(url: string): Pick<MusicRelease, 'license' | 'licenseUrl' | 'nonCommercial'> | null {
  if (/^https?:\/\/(www\.)?creativecommons\.org\/publicdomain\/zero\//.test(url)) {
    return { license: 'CC0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', nonCommercial: false }
  }
  const match = /^https?:\/\/(?:www\.)?creativecommons\.org\/licenses\/(by|by-nc)\/(\d\.\d)(\/[a-z]{2})?(?:\/|$)/.exec(url)
  if (!match) return null
  const [, kind, version, country = ''] = match
  return { license: `CC ${kind.toUpperCase()} ${version}`, licenseUrl: `https://creativecommons.org/licenses/${kind}/${version}${country}/`, nonCommercial: kind === 'by-nc' }
}

/** "215.4", "3:35" or "1:02:03" in seconds. */
export function parseLength(value: string | undefined): number | null {
  if (!value || !/^[\d:.]+$/.test(value)) return null
  const seconds = value.split(':').reduce((total, part) => total * 60 + Number(part), 0)
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null
}

async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]), credentials: 'omit', referrerPolicy: 'no-referrer' })
  if (!response.ok) throw new Error(`The music archive answered with an error (${response.status}).`)
  return response.json()
}

const clip = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, LIMITS.nameLength)

export async function searchMusic(terms: string, options: { includeNonCommercial: boolean; page: number; newest?: boolean }, signal: AbortSignal): Promise<{ releases: MusicRelease[]; hasMore: boolean }> {
  const query = terms.trim() ? buildQuery(terms, options.includeNonCommercial)
    : `mediatype:audio AND ${COLLECTIONS} AND ${options.includeNonCommercial ? `(${ANY_USE} OR ${NON_COMMERCIAL})` : ANY_USE}`
  if (!query) return { releases: [], hasMore: false }
  const params = new URLSearchParams({ q: options.newest ? `${query} AND date:[1900-01-01 TO ${new Date().toISOString().slice(0, 10)}]` : query, rows: String(PAGE_SIZE), page: String(options.page), output: 'json', 'sort[]': options.newest ? 'date desc' : 'downloads desc' })
  for (const field of ['identifier', 'title', 'creator', 'licenseurl', 'date']) params.append('fl[]', field)
  const { response } = searchSchema.parse(await getJson(`${HOST}/advancedsearch.php?${params}`, signal))
  const releases = response.docs.flatMap((doc): MusicRelease[] => {
    const license = parseLicense(doc.licenseurl ?? '')
    if (!license || (license.nonCommercial && !options.includeNonCommercial) || RIPPED.test(doc.title ?? '')) return []
    const listed = clip(doc.title ?? '') || doc.identifier
    // Many titles are "Artist - Song", sometimes with the artist given nowhere else.
    const creator = clip(doc.creator ?? '')
    const split = listed.indexOf(' - ')
    const artist = creator || (split > 0 ? listed.slice(0, split) : 'Unknown artist')
    const date = doc.date?.match(/^\d{4}-\d{2}-\d{2}/)?.[0]
    return [{ id: doc.identifier, date, title: listed.startsWith(`${artist} - `) ? listed.slice(artist.length + 3) : listed, artist, ...license }]
  })
  return { releases, hasMore: options.page * PAGE_SIZE < response.numFound }
}

/** Describes one file of a release. The archive can be slow, so only `keepSeconds` of it are fetched. */
export function archiveTrack(
  { release, file, size, seconds, keepSeconds }: { release: string; file: string; size: number; seconds: number | null; keepSeconds: number },
  credit: Omit<AudioCredit, 'sourceUrl'>,
): MusicTrack {
  const bytes = Math.min(size, MAX_SONG_BYTES, seconds ? Math.ceil((size * keepSeconds) / seconds) + ARTWORK_BYTES : MAX_SONG_BYTES)
  return {
    title: credit.title,
    url: `${HOST}/download/${release}/${file.split('/').map(encodeURIComponent).join('/')}`,
    seconds,
    bytes,
    addedSeconds: seconds && bytes < size ? Math.min(keepSeconds, (seconds * bytes) / size) : null,
    credit: { ...credit, sourceUrl: `${HOST}/details/${release}` },
  }
}

/** The archive can be slow, so only `keepSeconds` of each song are fetched. */
export async function loadTracks(release: MusicRelease, keepSeconds: number, signal: AbortSignal): Promise<MusicTrack[]> {
  const { files } = metadataSchema.parse(await getJson(`${HOST}/metadata/${release.id}`, signal))
  const songs = files.filter((file) => /\.mp3$/i.test(file.name))
  // Smaller copies of the same songs are listed next to the originals.
  const originals = songs.filter((file) => !/_(64kb|vbr|sample)\.mp3$/i.test(file.name))
  return (originals.length > 0 ? originals : songs).slice(0, MAX_TRACKS).map((file) => {
    const fileTitle = file.name.split('/').pop()!.replace(/\.mp3$/i, '').replace(/_/g, ' ')
    const title = clip(file.title ?? '') || clip(fileTitle)
    return archiveTrack(
      { release: release.id, file: file.name, size: Number(file.size) || MAX_SONG_BYTES, seconds: parseLength(file.length), keepSeconds },
      { title, artist: clip(file.artist ?? file.creator ?? '') || release.artist, license: release.license, licenseUrl: release.licenseUrl },
    )
  })
}

/** Downloads the part that is kept. MP3 is a series of independent frames, so the start of a file plays on its own. */
export async function downloadTrack(track: MusicTrack, signal: AbortSignal, onProgress?: (fraction: number) => void): Promise<File> {
  const response = await fetch(track.url, { signal: AbortSignal.any([signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)]), credentials: 'omit', referrerPolicy: 'no-referrer' })
  if (!response.ok || !response.body) throw new Error('The song could not be downloaded. Try another one.')
  const reader = response.body.getReader()
  const parts: Uint8Array<ArrayBuffer>[] = []
  let total = 0
  while (total < track.bytes) {
    const { done, value } = await reader.read()
    if (done) break
    const part = value.slice(0, track.bytes - total)
    parts.push(part)
    total += part.byteLength
    onProgress?.(total / track.bytes)
  }
  void reader.cancel().catch(() => undefined)
  return new File(parts, `${track.title}.mp3`)
}
