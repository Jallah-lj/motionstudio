import { describe, expect, it } from 'vitest'
import { planParts, playSong, readPattern, writeSong } from '../../src/audio/music/composer'
import { GENRES } from '../../src/audio/music/genres'
import { MUSIC_RATE } from '../../src/audio/music/instruments'
import { detectBeats } from '../../src/engine/beats'

describe('the music maker', () => {
  it('writes patterns that fill whole bars', () => {
    for (const genre of GENRES) {
      for (const beat of genre.beats) for (const [name, pattern] of beat) expect(pattern, `${genre.id} ${name}`).toHaveLength(16)
      for (const pattern of [...genre.bass.patterns, ...genre.comp.patterns]) expect(pattern, genre.id).toHaveLength(16)
      for (const rhythm of genre.lead.rhythms) expect(rhythm, genre.id).toHaveLength(32)
    }
    expect(readPattern('1--.5...')).toEqual([{ at: 0, length: 3, mark: '1' }, { at: 4, length: 1, mark: '5' }])
  })

  it('gives every song an opening, a main part and an ending', () => {
    for (let bars = 3; bars < 70; bars += 1) {
      const parts = planParts(bars)
      expect(parts).toHaveLength(bars)
      expect(parts[0]).toBe('intro')
      expect(parts.at(-1)).toBe('end')
      expect(parts).toContain('main')
    }
  })

  it('writes the same song for the same number and others for others', () => {
    for (const { id } of GENRES) {
      expect(writeSong(id, 5, 30)).toEqual(writeSong(id, 5, 30))
      const songs = new Set(Array.from({ length: 60 }, (_, seed) => JSON.stringify(writeSong(id, seed, 30).notes)))
      expect(songs.size, id).toBe(60)
    }
  })

  it.each(GENRES.map(({ id }) => id))('plays %s clean, loud enough and in stereo', (id) => {
    for (const seed of [1, 2]) {
      const { channels, score } = playSong(writeSong(id, seed, 14))
      expect(score.seconds).toBeGreaterThanOrEqual(14)
      const [left, right] = channels
      let [peak, sum, apart, jump] = [0, 0, 0, 0]
      for (let i = 0; i < left.length; i += 1) {
        if (!Number.isFinite(left[i]) || !Number.isFinite(right[i])) throw new Error(`Broken sample ${i} in ${id}`)
        peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
        sum += left[i] ** 2
        apart += (left[i] - right[i]) ** 2
        if (i > 0) jump = Math.max(jump, Math.abs(left[i] - left[i - 1]))
      }
      expect(peak).toBeLessThanOrEqual(0.96)
      expect(Math.sqrt(sum / left.length)).toBeGreaterThan(0.06)
      expect(apart).toBeGreaterThan(0)
      expect(Math.abs(left[left.length - 1])).toBeLessThan(0.001)
    }
  })

  it('knows its own beats', () => {
    const { channels, score } = playSong(writeSong('house', 3, 20))
    const heard = detectBeats(channels[0], MUSIC_RATE)
    const near = heard.filter((beat) => score.beats.some((known) => Math.abs(known - beat) < 0.05))
    expect(near.length / heard.length).toBeGreaterThan(0.8)
  })
})
