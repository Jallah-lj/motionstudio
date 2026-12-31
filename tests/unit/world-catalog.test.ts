import { afterEach, expect, it, vi } from 'vitest'
import { onRequestGet } from '../../functions/api/music-chart'
import { catalogUrl, chartListings, loadCatalog, markets, newestFirst } from '../../src/services/music/world-catalog'
import { designLink } from '../../src/services/design-link'
import { matchRoute } from '../../src/app/routes'
import { EDIT_STYLES } from '../../src/engine/edit-styles'
import { TEMPLATES } from '../../src/engine/templates'
import { createProject } from '../../src/engine/project-factory'
import { projectSchema } from '../../src/engine/project-schema'

const listing = { id: '31', name: 'Song', artistName: 'Musician', artistId: '12', url: 'https://music.apple.com/lr/album/example/31' }
afterEach(() => vi.unstubAllGlobals())

it('keeps release metadata only, removing duplicate IDs, media URLs and unsafe links', () => {
  const feed = { country: 'lr', results: [{ ...listing, previewUrl: 'https://invalid.example/audio' }, listing, { ...listing, id: '2', url: 'https://music.apple.com.example/foo' }, { ...listing, id: '3', url: 'blob:https://music.apple.com/abc' }] }
  expect(chartListings({ feed }, 'LR')).toEqual([listing])
  expect(() => chartListings({ feed }, 'FR')).toThrow()
})

it('uses country-specific charts and rejects arbitrary destinations before fetching', async () => {
  const fetch = vi.fn(async () => Response.json({ feed: { country: 'lr', results: [listing] } }))
  vi.stubGlobal('fetch', fetch)
  const get = (country: string) => onRequestGet({ request: new Request('https://example.org/api/music-chart?country=' + country) })
  expect((await get('../other')).status).toBe(400)
  expect(fetch).not.toHaveBeenCalled()
  expect(await (await get('LR')).json()).toEqual([listing])
  expect(fetch).toHaveBeenCalledWith('https://rss.marketingtools.apple.com/api/v2/lr/music/most-played/50/songs.json', expect.objectContaining({ redirect: 'manual' }))
})

it('supports multilingual queries and recent releases in Liberia', async () => {
  expect(markets.has('LR')).toBe(true)
  const url = new URL(catalogUrl('LR', { kind: 'search', terms: '서울 & country=US' }))
  expect(url.searchParams.get('country')).toBe('LR')
  expect(url.searchParams.get('term')).toBe('서울 & country=US')
  const row = { kind: 'song', trackId: 31, artistId: 12, trackName: listing.name, artistName: listing.artistName, trackViewUrl: listing.url }
  vi.stubGlobal('fetch', async () => Response.json({ results: [{ wrapperType: 'artist' }, row, { ...row, trackId: 44, releaseDate: '2026-12-17T12:00:00Z' }] }))
  const rows = await loadCatalog('LR', { kind: 'artist', artistId: '12', name: 'Musician' }, new AbortController().signal)
  expect(rows.map(r => r.id)).toEqual(['44', '31'])
  expect(newestFirst(rows)).toEqual(rows)
})

it('all gallery links round trip without including personal project information', () => {
  for (const kind of ['template', 'style'] as const) {
    for (const { id } of kind === 'style' ? EDIT_STYLES : TEMPLATES) {
      const project = projectSchema.parse({ ...createProject(), design: { kind, id } })
      const link = designLink(project.design)!
      expect(matchRoute(link.path)).toEqual({ id: kind, designId: id })
      expect(link.path).toBe('/' + kind + '/' + id)
    }
  }
  expect(designLink(undefined)).toBeNull()
  expect(designLink({ kind: 'template', id: 'unknown' })).toBeNull()
  expect(matchRoute('/template/../other')).toEqual({ id: 'not-found' })
})

it('recovers from a temporary chart outage but never follows a redirect or retries a rate limit', async () => {
  const get = () => onRequestGet({ request: new Request('https://example.org/api/music-chart?country=LR') })
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ feed: { country: 'lr', results: [listing] } }))
  vi.stubGlobal('fetch', fetch)
  expect(await (await get()).json()).toEqual([listing])
  expect(fetch).toHaveBeenCalledTimes(2)
  for (const status of [302, 429]) {
    fetch.mockReset().mockResolvedValueOnce(new Response(null, { status }))
    const response = await get()
    expect(response.status).toBe(502)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(fetch).toHaveBeenCalledTimes(1)
  }
})
