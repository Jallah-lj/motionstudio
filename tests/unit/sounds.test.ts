import { beforeEach, describe, expect, it } from 'vitest'
import { bytesToBase64, dataUrlToBytes, encodeWav, sniffAudioType } from '../../src/audio/audio-data'
import { builtInSound, SOUND_LIBRARY } from '../../src/audio/sound-library'
import { applyClipPatch, createAudioClip, planClip, splitClip, trimClipStart } from '../../src/engine/audio-operations'
import { createProject } from '../../src/engine/project-factory'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import type { AudioClip } from '../../src/engine/types'
import { duplicateSelection, splitSelection } from '../../src/services/clipboard'
import { useEditorStore } from '../../src/stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../src/stores/project-store'
import { useSelectionStore } from '../../src/stores/selection-store'
import { resetStores } from './helpers'

const store = () => useProjectStore.getState()
const clips = () => selectActiveScene(store()).audio
const clip = (patch: Partial<AudioClip> = {}): AudioClip => ({
  id: 'c', name: 'Clip', assetId: 'a', startFrame: 30, offset: 1, duration: 4, volume: 1, fadeIn: 0, fadeOut: 0, muted: false, ...patch,
})

beforeEach(resetStores)

describe('sound timing', () => {
  it('plans what to play from any point in the scene', () => {
    expect(planClip(clip(), 30, 0, 10)).toMatchObject({ delay: 1, offset: 1, length: 4 })
    expect(planClip(clip(), 30, 3, 10)).toMatchObject({ delay: 0, offset: 3, length: 2 })
    expect(planClip(clip(), 30, 0, 2.5)).toMatchObject({ delay: 1, length: 1.5 })
    for (const plan of [planClip(clip(), 30, 5, 10), planClip(clip(), 30, 0, 1), planClip(clip({ muted: true }), 30, 0, 10), planClip(clip({ volume: 0 }), 30, 0, 10)]) {
      expect(plan).toBeNull()
    }
  })

  it('shapes fades, also when starting in the middle of one', () => {
    const faded = clip({ volume: 0.5, fadeIn: 1, fadeOut: 2 })
    expect(planClip(faded, 30, 0, 10)?.gain).toEqual([{ at: 1, value: 0 }, { at: 2, value: 0.5 }, { at: 3, value: 0.5 }, { at: 5, value: 0 }])
    expect(planClip(faded, 30, 1.5, 10)?.gain[0]).toEqual({ at: 0, value: 0.25 })
    expect(planClip(faded, 30, 4, 10)?.gain).toEqual([{ at: 0, value: 0.25 }, { at: 1, value: 0 }])
  })

  it('keeps edits inside the sound', () => {
    expect(applyClipPatch(clip(), { duration: 99 }, 6).duration).toBe(5)
    expect(applyClipPatch(clip(), { fadeIn: 3, fadeOut: 3 }, 6)).toMatchObject({ fadeIn: 3, fadeOut: 1 })
    expect(applyClipPatch(clip(), { volume: 9, startFrame: -5 }, 6)).toMatchObject({ volume: 2, startFrame: 0 })
    const same = clip()
    expect(applyClipPatch(same, { volume: Number.NaN, name: ' ' }, 6)).toBe(same)
  })

  it('trims the start without moving the rest', () => {
    expect(trimClipStart(clip(), 15, 30)).toEqual({ startFrame: 45, offset: 1.5, duration: 3.5 })
    expect(trimClipStart(clip(), -90, 30)).toEqual({ startFrame: 0, offset: 0, duration: 5 })
  })

  it('splits into two parts that play as one', () => {
    const [first, second] = splitClip(clip({ fadeIn: 1, fadeOut: 1 }), 90, 30)!
    expect(first).toMatchObject({ startFrame: 30, offset: 1, duration: 2, fadeIn: 1, fadeOut: 0 })
    expect(second).toMatchObject({ startFrame: 90, offset: 3, duration: 2, fadeIn: 0, fadeOut: 1 })
    expect(second.id).not.toBe(first.id)
    expect(splitClip(clip(), 30, 30)).toBeNull()
    expect(splitClip(clip(), 400, 30)).toBeNull()
  })
})

describe('sound data', () => {
  it('round-trips bytes and recognises formats by content', () => {
    const bytes = Uint8Array.from({ length: 70_000 }, (_, i) => i % 256)
    expect(dataUrlToBytes(`data:audio/wav;base64,${bytesToBase64(bytes)}`)).toEqual(bytes)
    expect(sniffAudioType(encodeWav(new Float32Array(10), 8000))).toBe('audio/wav')
    expect(sniffAudioType(new TextEncoder().encode('ID3\u0004rest of the file'))).toBe('audio/mpeg')
    expect(sniffAudioType(new TextEncoder().encode('<script>alert(1)</script>'))).toBeNull()
  })

  it.each(SOUND_LIBRARY.map((sound) => sound.id))('built-in sound "%s" is audible, clean and valid', (id) => {
    const asset = builtInSound(id)
    const view = new DataView(dataUrlToBytes(asset.dataUrl).buffer)
    let peak = 0
    let sum = 0
    for (let i = 44; i < view.byteLength; i += 2) {
      const sample = view.getInt16(i, true) / 32767
      peak = Math.max(peak, Math.abs(sample))
      sum += sample
    }
    expect(peak).toBeCloseTo(0.8, 1)
    expect(Math.abs(sum / (view.byteLength / 2))).toBeLessThan(0.05)
    const project = createProject()
    project.audioAssets = [asset]
    project.scenes[0].audio = [createAudioClip(asset, 0)]
    expect(deserializeProject(serializeProject(project)).ok).toBe(true)
  })

  it('rejects unsafe or broken sounds in project files', () => {
    const asset = builtInSound('pop')
    const project = createProject()
    const bad = [
      { audioAssets: [{ ...asset, dataUrl: 'https://example.com/a.mp3' }] },
      { audioAssets: [{ ...asset, dataUrl: asset.dataUrl.replace('audio/wav', 'text/html') }] },
      { audioAssets: [{ ...asset, dataUrl: `${asset.dataUrl}<b>` }] },
      { audioAssets: [asset, asset] },
      { scenes: [{ ...project.scenes[0], audio: [createAudioClip(asset, 0)] }] },
      { audioAssets: [asset], scenes: [{ ...project.scenes[0], audio: [{ ...createAudioClip(asset, 0), volume: 50 }] }] },
    ]
    for (const patch of bad) expect(deserializeProject(JSON.stringify({ ...project, ...patch })).ok).toBe(false)
  })
})

describe('sounds in the project', () => {
  it('shares one copy of a sound and drops it with its last clip', () => {
    const first = store().addAudioClip(builtInSound('pop'), 0)
    const second = store().addAudioClip(builtInSound('pop'), 40)
    expect(store().project.audioAssets).toHaveLength(1)
    store().removeAudioClip(first.id)
    expect(store().project.audioAssets).toHaveLength(1)
    store().removeAudioClip(second.id)
    expect(store().project.audioAssets).toHaveLength(0)
    store().undo()
    expect(store().project.audioAssets).toHaveLength(1)
    expect(clips()).toHaveLength(1)
  })

  it('splits and repeats the selected sound', () => {
    const { id } = store().addAudioClip(builtInSound('chill'), 0)
    useSelectionStore.getState().selectAudio(id)
    useEditorStore.setState({ currentFrame: 60 })
    expect(splitSelection()).toBe(true)
    expect(clips().map((part) => part.startFrame)).toEqual([0, 60])
    useSelectionStore.getState().selectAudio(id)
    duplicateSelection()
    expect(clips().map((part) => part.startFrame)).toEqual([0, 60, 60])
  })

  it('selects either a sound or layers, never both', () => {
    const layer = store().addLayer('circle', { x: 0, y: 0 })
    useSelectionStore.getState().selectAudio('x')
    useSelectionStore.getState().select(layer.id)
    expect(useSelectionStore.getState().selectedAudioId).toBeNull()
    useSelectionStore.getState().selectAudio('x')
    expect(useSelectionStore.getState().selectedIds).toEqual([])
  })
})
