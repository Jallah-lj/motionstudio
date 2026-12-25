import { describe, expect, it } from 'vitest'
import { createLayer } from '../../src/engine/project-factory'
import { FONTS } from '../../src/engine/text-styles'
import type { TextLayer } from '../../src/engine/types'
import { brandFontPatches, createBrandText, logoBounds } from '../../src/services/brand'
import { collectionTracks, SONG_COLLECTIONS } from '../../src/services/music/song-collections'
import { MAX_SONG_BYTES } from '../../src/services/music/music-archive'
import { parseBrand } from '../../src/stores/brand-store'
import type { Brand } from '../../src/stores/brand-store'

const brand: Brand = { name: 'Kigali Cakes', colors: ['#d4af37', '#111114'], titleFont: FONTS[1].family, textFont: FONTS[4].family, logo: null }
const text = (fontSize: number, patch: Partial<TextLayer> = {}) => ({ ...createLayer('text', { name: 'T', x: 0, y: 0, width: 10, height: 10 }), fontSize, ...patch }) as TextLayer

describe('brand', () => {
  it('reads back what was saved and drops only the damaged parts', () => {
    expect(parseBrand(JSON.stringify(brand))).toEqual(brand)
    expect(parseBrand('not json').colors).toEqual([])
    const repaired = parseBrand(JSON.stringify({ ...brand, colors: ['red; }'], titleFont: 'evil', logo: { dataUrl: 'javascript:1' } }))
    expect(repaired).toEqual({ ...brand, colors: [], titleFont: FONTS[0].family, logo: null })
  })

  it('keeps the logo inside every canvas shape', () => {
    for (const canvas of [{ width: 1080, height: 1920 }, { width: 1920, height: 1080 }, { width: 500, height: 500 }]) {
      for (const logo of [{ width: 700, height: 90 }, { width: 80, height: 720 }]) {
        const box = logoBounds(logo, canvas)
        expect(box.x).toBeGreaterThan(0)
        expect(box.x + box.width).toBeLessThan(canvas.width)
        expect(box.y + box.height).toBeLessThan(canvas.height)
        expect(box.width / box.height).toBeCloseTo(logo.width / logo.height, 0)
      }
    }
  })

  it('writes the name in the title font and main colour', () => {
    expect(createBrandText('title', brand, { width: 1080, height: 1920 })).toMatchObject({ text: 'Kigali Cakes', fontFamily: brand.titleFont, fill: '#d4af37' })
    expect(createBrandText('text', brand, { width: 1080, height: 1920 })).toMatchObject({ fontFamily: brand.textFont, fill: '#111114' })
  })

  it('gives large text the title font, small text the other, and leaves stickers and locked text', () => {
    const layers = [text(100), text(40), text(200, { fontFamily: 'Segoe UI Emoji, sans-serif' }), text(90, { locked: true }), text(30, { fontFamily: brand.textFont })]
    expect([...brandFontPatches(layers, brand)]).toEqual([
      [layers[0].id, { fontFamily: brand.titleFont }],
      [layers[1].id, { fontFamily: brand.textFont }],
    ])
  })
})

describe('song collections', () => {
  it('describes every song with its credit and a download that fits a project', () => {
    const tracks = SONG_COLLECTIONS.flatMap((collection) => collectionTracks(collection, 90))
    expect(new Set(tracks.map((track) => track.url)).size).toBe(tracks.length)
    for (const track of tracks) {
      expect(track.url).toMatch(/^https:\/\/archive\.org\/download\/KevinMacLeod_2019-04_Discography\/[^?#\s]+\.mp3$/)
      expect(track.bytes).toBeGreaterThan(200_000)
      expect(track.bytes).toBeLessThanOrEqual(MAX_SONG_BYTES)
      expect(track.credit).toMatchObject({ artist: 'Kevin MacLeod', license: 'CC BY 4.0' })
    }
  })
})
