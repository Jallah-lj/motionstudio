import { bytesToBase64, encodeWav } from '../../audio/audio-data'
import { writeSong } from '../../audio/music/composer'
import { GENRES } from '../../audio/music/genres'
import type { GenreId } from '../../audio/music/genres'
import { MUSIC_RATE } from '../../audio/music/instruments'
import { playOffThread } from '../../audio/music/song-client'
import type { EditMusic } from '../../engine/auto-edit'
import { editStyle } from '../../engine/edit-styles'
import type { EditStyleId, StyleGroup } from '../../engine/edit-styles'
import type { AudioAsset } from '../../engine/types'

/**
 * Songs the app writes itself. Each has a number; a new number is a new song,
 * so every automatic edit gets music that no other video has.
 */

export interface SongPick {
  genre: GenreId
  seed: number
}
export const songKey = ({ genre, seed }: SongPick) => `${genre}-${seed}`

const LIBRARY_LENGTH = 45
const BITRATE = 192_000

/** A number nobody has had before, for all practical purposes. */
export const newSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]

/** Smaller than a WAV by a factor of seven, where the browser can do it. */
export async function pack(channels: Float32Array<ArrayBuffer>[]): Promise<{ bytes: Uint8Array; mimeType: AudioAsset['mimeType'] }> {
  try {
    const { AudioBufferSource, BufferTarget, canEncodeAudio, Mp4OutputFormat, Output } = await import('mediabunny')
    if (await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: MUSIC_RATE, bitrate: BITRATE })) {
      const buffer = new AudioBuffer({ length: channels[0].length, numberOfChannels: 2, sampleRate: MUSIC_RATE })
      channels.forEach((channel, index) => buffer.copyToChannel(channel, index))
      const target = new BufferTarget()
      const output = new Output({ format: new Mp4OutputFormat(), target })
      const source = new AudioBufferSource({ codec: 'aac', bitrate: BITRATE })
      output.addAudioTrack(source)
      await output.start()
      await source.add(buffer)
      await output.finalize()
      if (target.buffer) return { bytes: new Uint8Array(target.buffer), mimeType: 'audio/mp4' }
    }
  } catch (error) {
    console.warn('The song is kept as a WAV', error)
  }
  return { bytes: encodeWav(channels, MUSIC_RATE), mimeType: 'audio/wav' }
}

const KEPT = 6
const made = new Map<string, Promise<EditMusic>>()

/** The song, as long as it is needed, with the moments of its beats. */
export function makeSong(pick: SongPick, seconds = LIBRARY_LENGTH): Promise<EditMusic> {
  const length = Math.round(seconds)
  const key = `${songKey(pick)}-${length}`
  const known = made.get(key)
  if (known) return known
  const make = async (): Promise<EditMusic> => {
    const score = writeSong(pick.genre, pick.seed, length)
    const channels = await playOffThread(pick.genre, pick.seed, length)
    const { bytes, mimeType } = await pack(channels)
    const asset: AudioAsset = { id: `song-${key}`, name: score.name, mimeType, durationSeconds: channels[0].length / MUSIC_RATE, dataUrl: `data:${mimeType};base64,${bytesToBase64(bytes)}` }
    return { asset, offset: 0, beats: score.beats }
  }
  const song = make()
  made.set(key, song)
  song.catch(() => made.delete(key))
  if (made.size > KEPT) made.delete(made.keys().next().value!)
  return song
}

export interface LibrarySong extends SongPick {
  name: string
  tempo: number
}
const SONGS_PER_KIND = 8

/** Songs to choose from. They are only played once somebody wants to hear them. */
export const SONG_LIBRARY: ReadonlyMap<GenreId, readonly LibrarySong[]> = new Map(
  GENRES.map(({ id }) => {
    const names = new Set<string>()
    const songs: LibrarySong[] = []
    for (let seed = 1; songs.length < SONGS_PER_KIND; seed += 1) {
      const { name, tempo } = writeSong(id, seed, 8)
      if (names.has(name)) continue
      names.add(name)
      songs.push({ genre: id, seed, name, tempo })
    }
    return [id, songs]
  }),
)

// ---- What goes with an automatic edit ----

const BY_GROUP: Record<StyleGroup, readonly GenreId[]> = {
  cinema: ['cinematic', 'trailer', 'ambient'],
  action: ['trap', 'drill', 'house', 'synthwave'],
  social: ['afrobeats', 'amapiano', 'pop', 'house', 'latin'],
  elegant: ['piano', 'cinematic', 'acoustic', 'ambient'],
  retro: ['lofi', 'synthwave', 'hiphop', 'reggae'],
  business: ['corporate', 'pop', 'house'],
  moments: ['pop', 'acoustic', 'afrobeats', 'piano'],
}
const BY_STYLE: Partial<Record<EditStyleId, readonly GenreId[]>> = {
  'epic-trailer': ['trailer'], blockbuster: ['trailer', 'cinematic'], 'feature-film': ['cinematic', 'piano'], documentary: ['cinematic', 'ambient', 'piano'], 'travel-film': ['cinematic', 'acoustic', 'afrobeats'],
  'music-video': ['afrobeats', 'hiphop', 'trap', 'amapiano', 'drill'], noir: ['lofi', 'hiphop', 'cinematic'], aurora: ['ambient', 'cinematic'], 'dark-energy': ['trap', 'drill', 'trailer'],
  'wedding-film': ['piano', 'cinematic'], 'love-story': ['piano', 'acoustic'], baby: ['piano', 'acoustic', 'lofi'], birthday: ['pop', 'afrobeats', 'latin'], faith: ['gospel', 'piano'], graduation: ['pop', 'gospel', 'afrobeats'],
  memories: ['piano', 'lofi', 'acoustic'], winter: ['piano', 'cinematic', 'ambient'], celebration: ['afrobeats', 'pop', 'amapiano', 'latin', 'house'], gaming: ['synthwave', 'trap', 'house'], workout: ['trap', 'house', 'drill'],
  'match-day': ['trailer', 'trap', 'house'], 'deep-space': ['synthwave', 'ambient'], fashion: ['house', 'amapiano', 'trap'], foodie: ['latin', 'lofi', 'acoustic'], vlog: ['lofi', 'pop', 'acoustic', 'reggae'], y2k: ['house', 'pop'], seventies: ['reggae', 'hiphop', 'house'],
  'neon-club': ['house', 'amapiano', 'synthwave'], 'brand-film': ['corporate', 'cinematic', 'house'], 'real-estate': ['corporate', 'acoustic', 'house'],
}

/** A song for a style that nobody has heard yet, of another kind than the last one where there is a choice. */
export function freshSong(style: EditStyleId, genre?: GenreId, last?: GenreId, chance = Math.random): SongPick {
  const kinds = BY_STYLE[style] ?? BY_GROUP[editStyle(style).group]
  const others = kinds.filter((kind) => kind !== last)
  const from = others.length > 0 ? others : kinds
  return { genre: genre ?? from[Math.floor(chance() * from.length)], seed: newSeed() }
}
