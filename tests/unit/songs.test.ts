import { beforeEach, describe, expect, it } from 'vitest'
import { fitSong, placeSong, trackFor } from '../../src/services/music/add-song'
import { SONG_LIBRARY } from '../../src/services/music/made-songs'
import { madeLength, madeSong, songFromKept, songToKeep, trackSong } from '../../src/services/music/song'
import { collectionTracks, SONG_COLLECTIONS } from '../../src/services/music/song-collections'
import { createLayer, createProject } from '../../src/engine/project-factory'
import type { AudioAsset } from '../../src/engine/types'
import { useEditorStore } from '../../src/stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../src/stores/project-store'

const asset = (id: string, durationSeconds: number): AudioAsset => ({ id: `song-${id}`, name: id, mimeType: 'audio/wav', durationSeconds, dataUrl: 'data:audio/wav;base64,AA==' })
const clips = () => selectActiveScene(useProjectStore.getState()).audio

describe('where a song goes', () => {
  const video = { durationFrames: 300, fps: 30, empty: false, first: false, playhead: 90 }
  it('begins at the playhead, ends with the video and fades out', () => {
    expect(fitSong(video, 60, 20)).toEqual({ startFrame: 90, duration: 7, fadeOut: 1.5 })
  })
  it('plays the first song under the whole video', () => {
    expect(fitSong({ ...video, first: true }, 60, 0)).toMatchObject({ startFrame: 0, duration: 10 })
  })
  it('begins at the start when the playhead is at the end', () => {
    expect(fitSong({ ...video, playhead: 299 }, 60, 0).startFrame).toBe(0)
  })
  it('leaves a short song whole, and any song while there is no video', () => {
    expect(fitSong(video, 5, 0)).toEqual({ startFrame: 90, duration: 5, fadeOut: 0 })
    expect(fitSong({ ...video, empty: true, first: true }, 60, 10)).toEqual({ startFrame: 0, duration: 50, fadeOut: 0 })
  })
})

describe('placing songs', () => {
  beforeEach(() => {
    const project = createProject({ durationFrames: 300, fps: 30 })
    project.scenes[0].layers = [createLayer('rectangle', { name: 'Box', x: 0, y: 0, width: 10, height: 10 })]
    useProjectStore.getState().loadProject(project)
    useEditorStore.setState({ currentFrame: 120, changingSoundId: null })
  })
  it('adds the chosen part as one step', () => {
    expect(placeSong(asset('one', 40), 12)).toBe(true)
    expect(clips()).toMatchObject([{ startFrame: 0, offset: 12, duration: 10, fadeOut: 1.5 }])
    placeSong(asset('two', 40))
    expect(clips()[1]).toMatchObject({ startFrame: 120, duration: 6 })
    useProjectStore.getState().undo()
    useProjectStore.getState().undo()
    expect(clips()).toHaveLength(0)
  })
  it('changes a song and keeps its place, volume and fades', () => {
    placeSong(asset('one', 40), 5)
    const [clip] = clips()
    useProjectStore.getState().updateAudioClip(clip.id, { volume: 0.4, fadeIn: 2, startFrame: 30, duration: 8, levels: [{ at: 6, volume: 0.1 }] })
    useEditorStore.getState().changeSound(clip.id)
    placeSong(asset('two', 20), 3)
    expect(clips()).toHaveLength(1)
    expect(clips()[0]).toMatchObject({ id: clip.id, name: 'two', assetId: 'song-two', volume: 0.4, fadeIn: 2, startFrame: 30, duration: 8, offset: 3 })
    expect(clips()[0].levels).toBeUndefined()
    expect(useEditorStore.getState().changingSoundId).toBeNull()
    expect(useProjectStore.getState().project.audioAssets.map(({ id }) => id)).toEqual(['song-two'])
  })
})

describe('songs that are kept', () => {
  it('come back as they were', () => {
    const made = madeSong(SONG_LIBRARY.get('piano')![0])
    const track = trackSong(collectionTracks(SONG_COLLECTIONS[0], 90)[0])
    for (const song of [made, track]) expect(songFromKept(JSON.parse(JSON.stringify(songToKeep(song))))).toEqual(song)
  })
  it('are refused when they point somewhere else', () => {
    const kept = songToKeep(trackSong(collectionTracks(SONG_COLLECTIONS[0], 90)[0])) as { track: { url: string } }
    expect(songFromKept({ track: { ...kept.track, url: 'https://example.com/a.mp3' } })).toBeNull()
    expect(songFromKept({ made: { genre: 'noise', seed: 1, name: 'x', tempo: 90 } })).toBeNull()
  })
  it('are long enough to choose a part from', () => {
    expect(madeLength(6)).toBe(30)
    expect(madeLength(60)).toBe(75)
  })
  it('fetch more of the file for a later part', () => {
    const track = { ...collectionTracks(SONG_COLLECTIONS[0], 90)[2] }
    expect(trackFor(track, 0, 30)).toBe(track)
    expect(trackFor(track, 120, 60).bytes).toBeGreaterThan(track.bytes * 1.5)
  })
})
