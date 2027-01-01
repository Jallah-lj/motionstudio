import { create } from 'zustand'
import { decodeAsset, waveformPeaks } from '../audio/audio-buffers'
import { beginMusicPreview } from '../audio/audio-player'
import { songFromKept, songToKeep, openSong } from '../services/music/song'
import type { Song } from '../services/music/song'
import { useEditorStore } from './editor-store'

const KEY = 'motionstudio:songs'
const MOST_SAVED = 200
const MOST_RECENT = 30

interface SongState {
  /** The song in the player at the foot of the list. */
  song: Song | null
  status: 'loading' | 'playing' | 'paused' | 'failed'
  time: number
  duration: number
  /** Second of the song where it will begin in the video. */
  from: number
  /** Null where the whole song is not at hand yet. */
  peaks: Float32Array | null
  saved: Song[]
  recent: Song[]
  /** Plays a song, or stops and goes on with the one that is playing. */
  toggle: (song: Song, videoSeconds: number) => void
  seek: (seconds: number) => void
  /** Chooses where the song begins, and plays from there. */
  beginAt: (seconds: number) => void
  close: () => void
  toggleSaved: (song: Song) => void
  used: (song: Song) => void
}

function remembered(): { saved: Song[]; recent: Song[] } {
  const read = (value: unknown) => (Array.isArray(value) ? value.map(songFromKept).filter((song): song is Song => song !== null) : [])
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { saved?: unknown; recent?: unknown }
    return { saved: read(stored.saved), recent: read(stored.recent) }
  } catch {
    return { saved: [], recent: [] }
  }
}

let audio: HTMLAudioElement | null = null
let release = () => {}
/** Only the song asked for last may still begin. */
let request = 0

export const useSongStore = create<SongState>()((set, get) => {
  const remember = (change: Partial<Pick<SongState, 'saved' | 'recent'>>) => {
    set(change)
    const { saved, recent } = get()
    try {
      localStorage.setItem(KEY, JSON.stringify({ saved: saved.map(songToKeep), recent: recent.map(songToKeep) }))
    } catch {
      // Without room it lasts until the app closes.
    }
  }
  const player = () => {
    if (audio) return audio
    audio = new Audio()
    audio.preload = 'auto'
    audio.addEventListener('timeupdate', () => set({ time: audio!.currentTime }))
    audio.addEventListener('durationchange', () => Number.isFinite(audio!.duration) && set({ duration: audio!.duration }))
    audio.addEventListener('playing', () => set({ status: 'playing' }))
    audio.addEventListener('waiting', () => set({ status: 'loading' }))
    // Also when the video or another sound begins.
    audio.addEventListener('pause', () => get().status !== 'failed' && set({ status: 'paused' }))
    audio.addEventListener('ended', () => {
      audio!.currentTime = get().from
      set({ status: 'paused' })
    })
    return audio
  }
  const play = async (mine: number) => {
    const element = player()
    useEditorStore.getState().setPlaying(false)
    beginMusicPreview(element)
    try {
      await element.play()
    } catch (error) {
      if (mine !== request || (error instanceof DOMException && error.name === 'AbortError')) return
      set({ status: 'failed' })
    }
  }

  return {
    song: null,
    status: 'paused',
    time: 0,
    duration: 0,
    from: 0,
    peaks: null,
    ...remembered(),

    toggle: (song, videoSeconds) => {
      const now = get()
      if (now.song?.key === song.key && now.status !== 'failed') {
        if (now.status === 'playing') audio?.pause()
        // Still being made: it begins by itself.
        else if (now.status === 'paused') void play(request)
        return
      }
      const mine = ++request
      audio?.pause()
      release()
      release = () => {}
      set({ song, status: 'loading', time: 0, duration: song.seconds ?? 0, from: 0, peaks: null })
      void openSong(song, videoSeconds).then(
        async (opened) => {
          if (mine !== request) return opened.release()
          release = opened.release
          player().src = opened.url
          void play(mine)
          if (!opened.asset) return
          const peaks = waveformPeaks(await decodeAsset(opened.asset))
          if (mine === request) set({ peaks })
        },
      ).catch((error: unknown) => {
        console.warn('The song could not be opened', error)
        if (mine === request) set({ status: 'failed' })
      })
    },
    seek: (seconds) => {
      if (!audio?.src) return
      audio.currentTime = seconds
      set({ time: seconds })
    },
    beginAt: (seconds) => {
      const { duration } = get()
      const from = Math.round(Math.max(0, Math.min(seconds, duration - 1)) * 10) / 10
      set({ from })
      get().seek(from)
      if (get().status === 'paused') void play(request)
    },
    close: () => {
      request += 1
      if (audio) {
        audio.pause()
        audio.removeAttribute('src')
        audio.load()
      }
      release()
      release = () => {}
      set({ song: null, status: 'paused', time: 0, duration: 0, from: 0, peaks: null })
    },
    toggleSaved: (song) => {
      if (songToKeep(song) === null) return
      const { saved } = get()
      remember({ saved: saved.some(({ key }) => key === song.key) ? saved.filter(({ key }) => key !== song.key) : [song, ...saved].slice(0, MOST_SAVED) })
    },
    used: (song) => {
      if (songToKeep(song) === null) return
      remember({ recent: [song, ...get().recent.filter(({ key }) => key !== song.key)].slice(0, MOST_RECENT) })
    },
  }
})

// The video and a song are never heard at the same time.
useEditorStore.subscribe((state, before) => {
  if (state.isPlaying && !before.isPlaying) audio?.pause()
})
