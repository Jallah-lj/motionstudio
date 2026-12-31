import { afterEach, describe, expect, it, vi } from 'vitest'
import { creditLine, musicCredits } from '../../src/engine/credits'
import { audioAssetSchema } from '../../src/engine/project-schema'
import { createProject } from '../../src/engine/project-factory'
import type { AudioAsset } from '../../src/engine/types'
import { buildQuery, downloadTrack, loadTracks, MAX_SONG_BYTES, parseLength, parseLicense, searchMusic } from '../../src/services/music/music-archive'

const signal = new AbortController().signal
const reply = (body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body))))
const credit = { title: 'Sunrise', artist: 'Ama', license: 'CC BY 3.0', licenseUrl: 'https://creativecommons.org/licenses/by/3.0/', sourceUrl: 'https://archive.org/details/sun-1' }
const asset: AudioAsset = { id: '8d7f2f0e-6c1a-4a57-9f5e-0c3f3d6b1a11', name: 'Sunrise', mimeType: 'audio/mpeg', durationSeconds: 2, dataUrl: 'data:audio/mpeg;base64,AAAA', credit }

afterEach(() => vi.unstubAllGlobals())

describe('music search', () => {
  it('treats everything typed as plain words, in any script', () => {
    expect(buildQuery('  ) OR mediatype:* "', false)).toContain('title:("OR" AND "mediatype")')
    expect(buildQuery('हिन्दी संगीत', false)).toContain('"हिन्दी" AND "संगीत"')
    expect(buildQuery('?!', false)).toBeNull()
  })

  it('asks for non-commercial music only when told to', () => {
    expect(buildQuery('jazz', false)).not.toContain('by-nc')
    expect(buildQuery('jazz', true)).toContain('by-nc')
  })

  it('accepts only licences that leave the video free', () => {
    expect(parseLicense('http://creativecommons.org/licenses/by/3.0/us/')).toEqual({ license: 'CC BY 3.0', licenseUrl: 'https://creativecommons.org/licenses/by/3.0/us/', nonCommercial: false })
    expect(parseLicense('http://creativecommons.org/publicdomain/zero/1.0/')?.license).toBe('CC0')
    expect(parseLicense('https://creativecommons.org/licenses/by-nc/4.0/')?.nonCommercial).toBe(true)
    for (const url of ['https://creativecommons.org/licenses/by-nc-nd/3.0/', 'https://creativecommons.org/licenses/by-sa/3.0/', 'https://evil.example/creativecommons.org/licenses/by/3.0/', '']) expect(parseLicense(url)).toBeNull()
  })

  it('reads lengths in every form the archive uses', () => {
    expect([parseLength('215.4'), parseLength('3:35'), parseLength('1:02:03'), parseLength('n/a'), parseLength(undefined)]).toEqual([215.4, 215, 3723, null, null])
  })

  it('lists releases and leaves out unsuitable licences', async () => {
    reply({ response: { numFound: 45, docs: [
      { identifier: 'a', title: 'Ama - Sunrise', creator: 'Ama', licenseurl: 'http://creativecommons.org/licenses/by/3.0/' },
      { identifier: 'd', title: 'Kofi - Dawn', licenseurl: 'http://creativecommons.org/licenses/by/3.0/' },
      { identifier: 'c', title: 'Some hit (360p)', licenseurl: 'http://creativecommons.org/licenses/by/3.0/' },
      { identifier: 'b', title: 'No', licenseurl: 'http://creativecommons.org/licenses/by-nd/3.0/' },
    ] } })
    const { releases, hasMore } = await searchMusic('sunrise', { includeNonCommercial: false, page: 1 }, signal)
    expect(releases).toMatchObject([{ id: 'a', title: 'Sunrise', artist: 'Ama' }, { title: 'Dawn', artist: 'Kofi' }])
    expect(hasMore).toBe(true)
  })

  it('lists each song once and says when only the start is added', async () => {
    reply({ files: [
      { name: 'cd 1/01 Sun#rise.mp3', title: 'Sunrise', length: '400', size: String(MAX_SONG_BYTES * 2) },
      { name: 'cd 1/01 Sun#rise_64kb.mp3', length: '400', size: '10' },
      { name: 'cover.jpg' },
    ] })
    const tracks = await loadTracks({ id: 'sun-1', nonCommercial: false, ...credit }, 90, signal)
    expect(tracks).toHaveLength(1)
    expect(tracks[0]).toMatchObject({ url: 'https://archive.org/download/sun-1/cd%201/01%20Sun%23rise.mp3', addedSeconds: 90, credit })
    expect(tracks[0].bytes).toBeLessThan(MAX_SONG_BYTES)
  })

  it('stops downloading at the size limit', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array(MAX_SONG_BYTES + 5000))))
    const file = await downloadTrack({ title: 'Sunrise', url: 'https://archive.org/x.mp3', seconds: 1, addedSeconds: null, bytes: MAX_SONG_BYTES, credit }, signal)
    expect(file.size).toBe(MAX_SONG_BYTES)
  })
})

describe('music credits', () => {
  it('are kept with the project, and only with safe links', () => {
    expect(audioAssetSchema.parse(asset).credit).toEqual(credit)
    expect(audioAssetSchema.safeParse({ ...asset, credit: { ...credit, sourceUrl: 'javascript:alert(1)' } }).success).toBe(false)
    expect(audioAssetSchema.safeParse({ ...asset, credit: { ...credit, licenseUrl: 'https://creativecommons.org.evil.example/' } }).success).toBe(false)
  })

  it('cover only sounds on the timeline', () => {
    const project = { ...createProject(), audioAssets: [asset] }
    expect(musicCredits(project)).toEqual([])
    const clip = { assetId: asset.id } as (typeof project.scenes)[0]['audio'][0]
    const used = { ...project, scenes: [{ ...project.scenes[0], audio: [clip, clip] }] }
    expect(musicCredits(used)).toEqual([credit])
    expect(creditLine(credit)).toBe('“Sunrise” by Ama (https://archive.org/details/sun-1), CC BY 3.0: https://creativecommons.org/licenses/by/3.0/')
  })
})

it('browses newest music without keywords and checks the returned licences', async () => {
  const docs = [
    { identifier: 'open', date: '2026-12-25T00:00:00Z', licenseurl: 'https://creativecommons.org/licenses/by/4.0/' },
    { identifier: 'limited', licenseurl: 'https://creativecommons.org/licenses/by-nc/4.0/' },
  ]
  const fetch = vi.fn(async (url: string) => {
    expect(url).toContain('https://archive.org/advancedsearch.php')
    return Response.json({ response: { numFound: 2, docs } })
  })
  vi.stubGlobal('fetch', fetch)
  const found = await searchMusic('', { includeNonCommercial: false, newest: true, page: 1 }, signal)
  expect(found.releases).toHaveLength(1)
  expect(found.releases[0]).toMatchObject({ id: 'open', date: '2026-12-25' })
  const query = new URL(fetch.mock.calls[0][0]).searchParams
  expect(query.get('sort[]')).toBe('date desc')
  expect(query.get('q')).toContain('collection:')
  expect(query.get('q')).not.toContain('by-nc')
  expect((await searchMusic('', { includeNonCommercial: true, page: 1 }, signal)).releases).toHaveLength(2)
})
