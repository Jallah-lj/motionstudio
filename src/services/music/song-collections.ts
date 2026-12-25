import { LIMITS } from '../../engine/types'
import { archiveTrack } from './music-archive'
import type { MusicTrack } from './music-archive'

/**
 * Songs picked by hand for the things people make videos about. All are by one
 * composer, Kevin MacLeod, who shares his work under CC BY: any video may use it,
 * also for business, when he is credited.
 */

const ALBUM = 'KevinMacLeod_2019-04_Discography'
const FOLDER = 'Kevin MacLeod'

export const COLLECTION_ARTIST = 'Kevin MacLeod'

/** Title, file without ending, length in seconds, size in bytes. */
type Song = readonly [title: string, file: string, seconds: number, bytes: number]

export interface SongCollection {
  id: string
  label: string
  songs: readonly Song[]
}

export const SONG_COLLECTIONS: readonly SongCollection[] = [
  {
    id: 'christmas',
    label: 'Christmas',
    songs: [
      ['We Wish You a Merry Christmas', 'Christmas!/Kevin MacLeod - 02 - We Wish You a Merry Christmas', 138, 5634048],
      ['Jingle Bells', 'Christmas!/Kevin MacLeod - 07 - Jingle Bells', 102, 4196352],
      ['Deck the Halls', 'Christmas!/Kevin MacLeod - 04 - Deck the Halls', 248, 9709568],
      ['Silent Night', 'Christmas!/Kevin MacLeod - 09 - Silent Night', 131, 5361664],
      ['Oh Holy Night', 'Christmas!/Kevin MacLeod - 08 - Oh Holy Night', 242, 9551872],
      ['Angels We Have Heard on High', 'Christmas!/Kevin MacLeod - 01 - Angels We Have Heard on High', 146, 4769792],
      ['Oh Christmas Tree', 'Royalty Free/Kevin MacLeod - 00 - Oh Christmas Tree', 49, 1968128],
    ],
  },
  {
    id: 'party',
    label: 'New Year and parties',
    songs: [
      ['Who Likes to Party', 'Disco Ultralounge/Kevin MacLeod - 21 - Who Likes to Party', 257, 10416128],
      ['Street Party', 'Miami Nights/Kevin MacLeod - 11 - Street Party', 173, 10000384],
      ['Beachfront Celebration', 'Latinesque/Kevin MacLeod - 04 - Beachfront Celebration', 187, 7606272],
      ['Disco con Tutti', 'Disco Ultralounge/Kevin MacLeod - 08 - Disco con Tutti', 236, 9570304],
      ['Enter the Party', 'Medium Electronic/Kevin MacLeod - 06 - Enter the Party', 188, 7723008],
      ['Funkorama', 'Funkorama/Kevin MacLeod - 09 - Funkorama', 201, 8259584],
    ],
  },
  {
    id: 'birthday',
    label: 'Birthday',
    songs: [
      ['Monkeys Spinning Monkeys', 'Royalty Free/Kevin MacLeod - 00 - Monkeys Spinning Monkeys', 125, 5005335],
      ['Life of Riley', 'Royalty Free/Kevin MacLeod - 00 - Life of Riley', 235, 7533959],
      ['Carefree', 'Calming/Kevin MacLeod - 04 - Carefree', 205, 6662144],
      ['Happy Boy End Theme', 'Comedy Scoring/Kevin MacLeod - 04 - Happy Boy End Theme', 54, 2275328],
      ['Sunshine', 'Somewhere Sunny/Kevin MacLeod - 05 - Sunshine', 202, 8284160],
      ['Hyperfun', 'Silent Film- Light Collection/Kevin MacLeod - 13 - Hyperfun', 233, 7571456],
    ],
  },
  {
    id: 'wedding',
    label: 'Wedding and love',
    songs: [
      ['Canon in D Major', 'Famous Classics/Kevin MacLeod - 02 - Canon in D Major', 356, 11886592],
      ['Gymnopedie No 1', 'Royalty Free/Kevin MacLeod - 00 - Gymnopedie No 1', 187, 7487784],
      ['Heartwarming', 'Healing/Kevin MacLeod - 07 - Heartwarming', 72, 3061760],
      ['Melody', 'Touching Moments/Kevin MacLeod - 02 - Melody', 109, 3674112],
      ['Dreamer', 'Mesmerize/Kevin MacLeod - 03 - Dreamer', 204, 6696960],
      ['Touching Story', 'Healing/Kevin MacLeod - 17 - Touching Story', 66, 2850816],
    ],
  },
  {
    id: 'faith',
    label: 'Church and faith',
    songs: [
      ['Amazing Grace 2011', 'Royalty Free/Kevin MacLeod - 00 - Amazing Grace 2011', 189, 7572420],
      ["Jesu, Joy of Man's Desiring", "Famous Classics/Kevin MacLeod - 09 - Jesu, Joy of Man's Desiring", 193, 7456768],
      ['Meditation Impromptu 01', 'Calming/Kevin MacLeod - 12 - Meditation Impromptu 01', 213, 7102464],
      ['Bright Wish', 'Healing/Kevin MacLeod - 02 - Bright Wish', 41, 1816576],
      ['Ascending the Vale', 'Royalty Free/Kevin MacLeod - 00 - Ascending the Vale', 248, 7926871],
    ],
  },
  {
    id: 'graduation',
    label: 'Graduation',
    songs: [
      ['Inspired', 'Royalty Free/Kevin MacLeod - 00 - Inspired', 286, 9156521],
      ['Motivator', 'Happyrock/Kevin MacLeod - 09 - Motivator', 238, 9617408],
      ['Heroic Age', 'Action Cuts/Kevin MacLeod - 12 - Heroic Age', 97, 4009984],
      ['Winner Winner!', 'Oddities/Kevin MacLeod - 13 - Winner Winner!', 198, 6451200],
      ['Rainbows', 'Royalty Free/Kevin MacLeod - 00 - Rainbows', 219, 7021562],
    ],
  },
  {
    id: 'business',
    label: 'Shop and business',
    songs: [
      ['Wallpaper', 'Light Electronic/Kevin MacLeod - 17 - Wallpaper', 220, 8908800],
      ['Cipher', 'Light Electronic/Kevin MacLeod - 18 - Cipher', 231, 9357312],
      ['Easy Lemon', 'Reunited/Kevin MacLeod - 05 - Easy Lemon', 126, 5163008],
      ['Airport Lounge', 'Disco Ultralounge/Kevin MacLeod - 01 - Airport Lounge', 308, 12423168],
      ['Local Forecast - Elevator', 'Disco Ultralounge/Kevin MacLeod - 13 - Local Forecast - Elevator', 189, 7686144],
      ['George Street Shuffle', 'Disco Ultralounge/Kevin MacLeod - 11 - George Street Shuffle', 268, 10848256],
    ],
  },
  {
    id: 'african',
    label: 'African rhythms',
    songs: [
      ['Accralate', 'Dark Continent/Kevin MacLeod - 01 - Accralate', 305, 11120640],
      ['Artifact', 'Dark Continent/Kevin MacLeod - 04 - Artifact', 211, 8654848],
      ['At The Shore', 'Dark Continent/Kevin MacLeod - 05 - At The Shore', 38, 1632256],
      ['Infados', 'Dark Continent/Kevin MacLeod - 10 - Infados', 223, 9132032],
      ['Kumasi Groove', 'Dark Continent/Kevin MacLeod - 12 - Kumasi Groove', 223, 8513536],
      ['Monkoto', 'Dark Continent/Kevin MacLeod - 13 - Monkoto', 76, 3258368],
      ['Night Cave', 'Dark Continent/Kevin MacLeod - 14 - Night Cave', 110, 4618240],
    ],
  },
  {
    id: 'reggae',
    label: 'Reggae',
    songs: [
      ['Firmament', 'Reggae & Ska/Kevin MacLeod - 05 - Firmament', 225, 9112834],
      ['Reggae (Sketch)', 'Reggae & Ska/Kevin MacLeod - 06 - Reggae (Sketch)', 202, 8163456],
      ['Tea Roots', 'Reggae & Ska/Kevin MacLeod - 08 - Tea Roots', 280, 11281021],
      ['Beach Party', 'Reggae & Ska/Kevin MacLeod - 03 - Beach Party', 50, 2093056],
      ['Easy Jam', 'Reggae & Ska/Kevin MacLeod - 04 - Easy Jam', 296, 11945583],
    ],
  },
]

export function collectionTracks(collection: SongCollection, keepSeconds: number): MusicTrack[] {
  return collection.songs.map(([title, file, seconds, bytes]) =>
    archiveTrack(
      { release: ALBUM, file: `${FOLDER}/${file}.mp3`, size: bytes, seconds, keepSeconds },
      { title: title.slice(0, LIMITS.nameLength), artist: COLLECTION_ARTIST, license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },
    ),
  )
}
