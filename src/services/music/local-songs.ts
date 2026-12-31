import type { AudioAsset } from '../../engine/types'
import type { Listing } from './world-catalog'

export type LocalSong = { key: string; source: File | AudioAsset; listingId?: string }

const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim()

// Offer a file as a possible match only when both artist and title agree.
// Keep the actual file name and any existing credit when adding it to a project.
export function matchSong(songs: LocalSong[], listing: Listing) {
  const chosen = songs.find(item => item.listingId === listing.id)
  if (chosen) return chosen
  const title = normalize(listing.name)
  const artist = normalize(listing.artistName)
  if (!title || !artist) return
  const matches = songs.filter(({ source, listingId }) => {
    if (listingId) return false
    if ('credit' in source && source.credit) {
      return normalize(source.credit.title) === title && normalize(source.credit.artist) === artist
    }
    const name = normalize(source.name.replace(/\.(mp3|wav|ogg|m4a|aac|flac|webm|mp4)$/i, ''))
    return name === artist + ' ' + title || name === title + ' ' + artist
  })
  return matches.length === 1 ? matches[0] : undefined
}
