import { z } from 'zod'
import { GENRES } from '../../audio/music/genres'
import type { GenreId } from '../../audio/music/genres'
import type { AudioAsset } from '../../engine/types'
import { makeSong, songKey } from './made-songs'
import type { LibrarySong } from './made-songs'
import type { MusicTrack } from './music-archive'

/** One song in any list: written by the app, from the archive, or a file of the user's. */
export type Song = { key: string; title: string; artist: string; seconds: number | null } & (
  | { kind: 'made'; made: LibrarySong }
  | { kind: 'track'; track: MusicTrack }
  | { kind: 'file'; source: File | AudioAsset }
)

const genreName = (id: GenreId) => GENRES.find((genre) => genre.id === id)?.name ?? 'Song'
export const madeSong = (made: LibrarySong): Song => ({ kind: 'made', key: songKey(made), title: made.name, artist: genreName(made.genre), seconds: null, made })
export const trackSong = (track: MusicTrack): Song => ({ kind: 'track', key: track.url, title: track.title, artist: track.credit.artist, seconds: track.seconds, track })
export const assetSong = (asset: AudioAsset): Song => ({ kind: 'file', key: `project-${asset.id}`, title: asset.credit?.title ?? asset.name, artist: asset.credit?.artist ?? 'In this project', seconds: asset.durationSeconds, source: asset })

/** As long as the video and a little more, so that there is a part to choose. */
export const madeLength = (videoSeconds: number) => Math.round(Math.max(30, Math.min(170, videoSeconds + 15)))

/** What can be heard: an address for the browser to play, and the sound itself where it is at hand. */
export async function openSong(song: Song, videoSeconds: number): Promise<{ url: string; asset: AudioAsset | null; release: () => void }> {
  const nothing = () => {}
  if (song.kind === 'made') {
    const { asset: played } = await makeSong(song.made, madeLength(videoSeconds))
    // The name goes with the number, however long the song is.
    const asset = { ...played, name: song.title }
    return { url: asset.dataUrl, asset, release: nothing }
  }
  if (song.kind === 'track') return { url: song.track.url, asset: null, release: nothing }
  if ('dataUrl' in song.source) return { url: song.source.dataUrl, asset: song.source, release: nothing }
  const url = URL.createObjectURL(song.source)
  return { url, asset: null, release: () => URL.revokeObjectURL(url) }
}

// ---- Saved and recent songs ----

const text = z.string().min(1).max(300)
const address = z.string().max(2000).refine((value) => value.startsWith('https://archive.org/'), 'Not from the archive')
const number = z.number().finite().nonnegative()
const keptSchema = z.union([
  z.object({ made: z.object({ genre: z.enum(GENRES.map(({ id }) => id) as [GenreId, ...GenreId[]]), seed: number, name: text, tempo: number }) }),
  z.object({ track: z.object({ title: text, url: address, seconds: number.nullable(), addedSeconds: number.nullable(), bytes: number, credit: z.object({ title: text, artist: text, license: text, licenseUrl: z.string().max(2000), sourceUrl: address }) }) }),
])

/** A song as it is remembered. Files cannot be: the browser does not say where they are. */
export function songToKeep(song: Song): unknown {
  return song.kind === 'made' ? { made: song.made } : song.kind === 'track' ? { track: song.track } : null
}

export function songFromKept(value: unknown): Song | null {
  const result = keptSchema.safeParse(value)
  if (!result.success) return null
  return 'made' in result.data ? madeSong(result.data.made) : trackSong(result.data.track)
}
