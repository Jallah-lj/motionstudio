import { z } from 'zod'

// Storefronts are markets, not an artist's nationality. Only request a selected market.
export const markets = new Set((
  'AE AG AI AL AM AO AR AT AU AZ BA BB BE BF BG BH BJ BM BO BR BS BT BW BY BZ ' +
  'CA CD CG CH CI CL CM CN CO CR CV CY CZ DE DK DM DO DZ EC EE EG ES FI FJ FR ' +
  'GA GB GD GE GH GM GR GT GW GY HK HN HR HU ID IE IL IN IQ IS IT JM JO JP KE KG KH KN KR KW KY KZ ' +
  'LA LB LC LK LR LT LU LV LY MA MD ME MG MK ML MN MO MR MS MT MU MV MW MX MY MZ ' +
  'NA NE NG NI NL NO NP NZ OM PA PE PG PH PK PL PS PT PY QA RO RS RW SA SB SC SE SG SI SK SL SN SR SV ' +
  'SZ TD TH TJ TM TN TO TR TT TW TZ UA UG US UY UZ VC VE VG VN VU ZA ZM ZW'
).split(' '))

// A discovery result is deliberately separate from a playable MusicTrack.
// Keep only text metadata and a link to the release. Never use previews as audio assets.
const id = z.union([z.number().int().positive().safe(), z.string().regex(/^[1-9]\d{0,18}$/)]).transform(String)
const label = z.string().trim().min(1).max(600)
const link = z.string().max(2048).refine((url) => {
  try {
    const target = new URL(url)
    return target.protocol === 'https:' && target.origin === 'https://music.apple.com' && !target.username && !target.password
  } catch { return false }
})
const song = z.object({
  id, artistId: id.optional(), name: label, artistName: label, url: link,
  releaseDate: z.string().transform(value => value.slice(0, 10)).pipe(z.iso.date()).optional().catch(undefined),
})
export type Listing = z.output<typeof song>

const chart = z.object({ feed: z.object({ country: z.string(), results: z.array(z.unknown()) }) })
export function chartListings(raw: unknown, country: string): Listing[] {
  const { feed } = chart.parse(raw)
  if (feed.country.toUpperCase() !== country) throw new Error('Wrong chart region')
  return listings(feed.results)
}

function listings(rows: unknown[]): Listing[] {
  const unique = new Map<string, Listing>()
  for (const row of rows) {
    const parsed = song.safeParse(row)
    if (parsed.success && !unique.has(parsed.data.id)) unique.set(parsed.data.id, parsed.data)
  }
  return [...unique.values()]
}

const searchResponse = z.object({ results: z.array(z.unknown()) })
const track = z.object({
  kind: z.literal('song'), trackId: id, artistId: id.optional(), trackName: label,
  artistName: label, trackViewUrl: link, releaseDate: z.string().optional(),
})
export type CatalogQuery = { kind: 'chart' } | { kind: 'search'; terms: string } | { kind: 'artist'; artistId: string; name: string }

export function catalogUrl(country: string, query: CatalogQuery): string {
  if (!markets.has(country)) throw new Error('Unknown market')
  if (query.kind === 'chart') return '/api/music-chart?country=' + country
  const params = new URLSearchParams({ country, entity: 'song', limit: '50' })
  if (query.kind === 'artist') {
    params.set('id', id.parse(query.artistId))
    params.set('sort', 'recent')
    return 'https://itunes.apple.com/lookup?' + params
  }
  params.set('term', query.terms.trim().slice(0, 80))
  return 'https://itunes.apple.com/search?' + params
}

export function newestFirst(items: Listing[]): Listing[] {
  return [...items].sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''))
}

export async function loadCatalog(country: string, query: CatalogQuery, signal: AbortSignal): Promise<Listing[]> {
  const response = await fetch(catalogUrl(country, query), {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]), credentials: 'omit', referrerPolicy: 'no-referrer',
  })
  if (!response.ok) throw new Error('Could not load music listings')
  const raw: unknown = await response.json()
  if (query.kind === 'chart') return listings(z.array(z.unknown()).parse(raw))
  const items = listings(searchResponse.parse(raw).results.flatMap((row) => {
    const parsed = track.safeParse(row)
    if (!parsed.success) return []
    const { trackId, artistId, trackName, artistName, trackViewUrl, releaseDate } = parsed.data
    return [{ id: trackId, artistId, name: trackName, artistName, url: trackViewUrl, releaseDate }]
  }))
  return query.kind === 'artist' ? newestFirst(items) : items
}
