import { afterEach, expect, it, vi } from 'vitest'
import { matchSong } from '../../src/services/music/local-songs'
import type { LocalSong } from '../../src/services/music/local-songs'
import { beginMusicPreview, stopSoundPreview } from '../../src/audio/audio-player'
import { checkTikTokAudio } from '../../src/export/tiktok-audio'

const song = { name: 'First light', artistName: 'Sample Artist', id: '42', url: 'https://music.apple.com/lr/album/42' }
function local(name: string): LocalSong {
  return { key: name, source: new File(['test'], name) }
}

afterEach(() => stopSoundPreview())

it('matches both artist and title across punctuation, case and languages', () => {
  const source = local('SAMPLE artist - First_Light.mp3')
  expect(matchSong([source], song)).toBe(source)
  expect(matchSong([local('First Light - Sample Artist.M4A')], song)).toBeDefined()
  expect(matchSong([local('아침 — 하루.flac')], { ...song, artistName: '하루', name: '아침' })).toBeDefined()
  expect(matchSong([local('First light.mp3')], song)).toBeUndefined()
  expect(matchSong([local('Other artist - First light.mp3')], song)).toBeUndefined()
})

it('requires a choice when multiple files match and remembers explicit picks by track', () => {
  const files = [local('Sample Artist First light.wav'), local('First light Sample Artist.ogg')]
  expect(matchSong(files, song)).toBeUndefined()
  const chosen = { ...local('my recording.wav'), listingId: '42' }
  expect(matchSong([...files, chosen], song)).toBe(chosen)
  expect(matchSong([chosen], { ...song, id: '43' })).toBeUndefined()
})

it('stops the previous recording on playback changes', () => {
  const first = document.createElement('audio')
  const second = document.createElement('audio')
  const pause = vi.spyOn(first, 'pause').mockImplementation(() => {})
  const end = vi.spyOn(second, 'pause').mockImplementation(() => {})
  beginMusicPreview(first)
  beginMusicPreview(second)
  expect(pause).toHaveBeenCalledOnce()
  expect(end).not.toHaveBeenCalled()
  stopSoundPreview()
  expect(end).toHaveBeenCalledOnce()
})

it('allows intentionally silent videos but rejects an incomplete mix or encoding failure', async () => {
  const file = new Blob()
  await expect(checkTikTokAudio(file, { duration: 0 })).resolves.toBeUndefined()
  await expect(checkTikTokAudio(file, { duration: 1, problem: 'Missing song' })).rejects.toThrow('Missing song')
  await expect(checkTikTokAudio(file, { duration: 1, problem: 'No encoder' })).rejects.toThrow('No encoder')
})
