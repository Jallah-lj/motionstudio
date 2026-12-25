import { beforeEach, describe, expect, it } from 'vitest'
import { planClip } from '../../src/engine/audio-operations'
import { resolveLayerAtFrame } from '../../src/engine/animation'
import { detectBeats } from '../../src/engine/beats'
import { createCaptionLayer, wordsToCaptions } from '../../src/engine/captions'
import { cropBox, cropToAspect, sanitizeAdjust, sanitizeCaptions, sanitizeCrop } from '../../src/engine/layer-looks'
import { createLayer, createProject } from '../../src/engine/project-factory'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import type { TextLayer, VideoAsset, VideoLayer } from '../../src/engine/types'
import { shiftLayerInTime, videoSoundClips, videoTimeAt } from '../../src/engine/video-operations'
import { clampScale, labelStep, snapToMarkers } from '../../src/components/layout/timeline-scale'
import { selectActiveScene, useProjectStore } from '../../src/stores/project-store'

const asset: VideoAsset = { id: 'v1', name: 'Clip', mimeType: 'video/mp4', width: 576, height: 1024, durationSeconds: 4, hasSound: true, size: 3 }
const store = () => useProjectStore.getState()
const scene = () => selectActiveScene(store())
const video = () => scene().layers[0] as VideoLayer

beforeEach(() => store().loadProject(createProject({ width: 1080, height: 1920, fps: 30, durationFrames: 60 })))

describe('speed', () => {
  it('shows the same part of the video for longer in slow motion, with its sound', () => {
    store().addVideoLayer(asset, 0)
    store().updateLayer(video().id, { inFrame: 30 })
    store().setVideoSpeed(video().id, 0.5)
    expect(video()).toMatchObject({ speed: 0.5, inFrame: 30, outFrame: 210 })
    expect(scene().durationFrames).toBe(210)
    expect(videoTimeAt(video(), 30, 30)).toBeCloseTo(1)
    expect(videoTimeAt(video(), 210, 30)).toBeCloseTo(4)
    const [clip] = videoSoundClips(store().project, scene())
    expect(planClip(clip, 30, 3, 7)).toMatchObject({ speed: 0.5, offset: 2, length: 4 })
  })

  it('goes back to where it was, and stays within limits', () => {
    store().addVideoLayer(asset, 10)
    const before = video()
    store().setVideoSpeed(before.id, 2)
    expect(video().outFrame).toBe(70)
    store().setVideoSpeed(before.id, 1)
    expect(video()).toMatchObject({ startFrame: 10, inFrame: 10, outFrame: 130 })
    store().setVideoSpeed(before.id, 99)
    expect(video().speed).toBe(4)
  })
})

describe('colour, crop and gradient', () => {
  it('drops settings that change nothing and keeps the rest in range', () => {
    expect(sanitizeAdjust({ brightness: 0, contrast: 0, saturation: 0, warmth: 0, vignette: 0, blur: 0 })).toBeNull()
    expect(sanitizeAdjust({ brightness: 500, contrast: NaN, saturation: -500, warmth: 1.4, vignette: -5, blur: 0 })).toEqual({ brightness: 100, contrast: 0, saturation: -100, warmth: 1, vignette: 0, blur: 0 })
    expect(sanitizeCrop({ left: 0, top: 0, right: 0, bottom: 0, radius: 0 })).toBeNull()
    const crop = sanitizeCrop({ left: 0.9, top: 0, right: 0.9, bottom: 0, radius: 0 })!
    expect(crop.left + crop.right).toBeCloseTo(0.95)
  })

  it('crops to a shape around the middle', () => {
    expect(cropBox(cropToAspect(1600, 900, 1), 1600, 900)).toMatchObject({ x: 350, y: 0, width: 900, height: 900 })
    expect(cropToAspect(100, 100, 1)).toBeNull()
  })

  it('only gives layers the settings they can show, and saves them', () => {
    const shape = store().addLayer('rectangle', { x: 0, y: 0 })
    store().addVideoLayer(asset, 0)
    const gradient = { type: 'linear' as const, angle: 90, color: '#FF0000', startOpacity: 1, endOpacity: 0 }
    const adjust = { brightness: 10, contrast: 0, saturation: 0, warmth: 0, vignette: 0, blur: 0 }
    const clip = scene().layers.find((layer) => layer.type === 'video')!
    store().updateLayers(new Map([[shape.id, { gradient, adjust }], [clip.id, { gradient, adjust }]]))
    const find = (id: string) => scene().layers.find((layer) => layer.id === id)
    expect(find(shape.id)).toMatchObject({ adjust: null, gradient: { color: '#ff0000' } })
    expect(find(clip.id)).toMatchObject({ adjust, gradient: null })
    expect(deserializeProject(serializeProject(store().project))).toMatchObject({ ok: true, project: store().project })
  })

  it('opens projects from before these settings existed', () => {
    store().addVideoLayer(asset, 0)
    store().addLayer('text', { x: 0, y: 0 })
    const old = JSON.parse(serializeProject(store().project))
    old.schemaVersion = 5
    delete old.scenes[0].markers
    for (const layer of old.scenes[0].layers) for (const key of ['adjust', 'crop', 'gradient', 'captions', 'speed']) delete layer[key]
    old.videoAssets = [{ ...asset, size: undefined, dataUrl: 'data:video/mp4;base64,AAAA' }]
    const result = deserializeProject(JSON.stringify(old))
    expect(result).toMatchObject({ ok: true, project: { videoAssets: [{ size: 3 }], scenes: [{ markers: [], layers: [{ speed: 1, adjust: null }, { captions: null, gradient: null }] }] } })
    expect(result.ok && result.media).toEqual({ v1: 'data:video/mp4;base64,AAAA' })
  })
})

describe('captions', () => {
  const words = (text: string, gap = 0.3) => text.split(' ').map((word, index) => ({ text: ` ${word}`, start: index * gap, end: index * gap + 0.25 }))

  it('breaks at the end of sentences, at pauses and when a line is full', () => {
    expect(wordsToCaptions(words('Hello there. How are you'), 30, 40).map((cue) => cue.text)).toEqual(['Hello there.', 'How are you'])
    expect(wordsToCaptions(words('one two', 1.5), 30, 40)).toHaveLength(2)
    expect(wordsToCaptions(words('aaaa bbbb cccc dddd'), 30, 10).map((cue) => cue.text)).toEqual(['aaaa bbbb', 'cccc dddd'])
    expect(wordsToCaptions([{ text: ' [Music]', start: 0, end: 2 }, { text: ' ♪', start: 2, end: 3 }], 30, 40)).toEqual([])
  })

  it('never overlap and show one at a time', () => {
    expect(sanitizeCaptions([{ start: 20, end: 40, text: 'b' }, { start: 0, end: 30, text: 'a' }, { start: 50, end: 50, text: 'x' }, { start: 60, end: 70, text: ' ' }])).toEqual([
      { start: 0, end: 20, text: 'a' },
      { start: 20, end: 40, text: 'b' },
    ])
    const layer = createCaptionLayer({ width: 1920, height: 1080 }, [{ start: 10, end: 20, text: 'Hi' }])
    expect([9, 10, 19, 20].map((frame) => (resolveLayerAtFrame(layer, frame) as TextLayer).text)).toEqual(['', 'Hi', 'Hi', ''])
    expect((shiftLayerInTime(layer, 5, 100) as TextLayer).captions).toEqual([{ start: 15, end: 25, text: 'Hi' }])
  })

  it('leave ordinary text alone', () => {
    const layer = { ...createLayer('text', { name: 'Text', x: 0, y: 0 }), text: 'Same' } as TextLayer
    expect((resolveLayerAtFrame(layer, 5) as TextLayer).text).toBe('Same')
  })
})

describe('beats and markers', () => {
  it.each([90, 120, 128])('finds the beat of music at %i bpm', (bpm) => {
    const rate = 22_050
    const samples = new Float32Array(rate * 20)
    const first = 0.35
    for (let beat = first; beat < 20; beat += 60 / bpm) {
      const start = Math.round(beat * rate)
      for (let i = 0; i < 2500 && start + i < samples.length; i += 1) samples[start + i] = Math.sin((i * 2 * Math.PI * 70) / rate) * Math.exp(-i / 700)
    }
    const beats = detectBeats(samples, rate)
    expect(beats.length).toBeGreaterThan((bpm / 60) * 18)
    for (const beat of beats) {
      const position = (beat - first) / (60 / bpm)
      expect(Math.abs(position - Math.round(position)) * (60 / bpm)).toBeLessThan(0.05)
    }
  })

  it('finds nothing in silence', () => expect(detectBeats(new Float32Array(200_000), 22_050)).toEqual([]))

  it('toggle, stay in order and attract drags', () => {
    for (const frame of [40, 10, 25, 25]) store().toggleMarker(frame)
    expect(scene().markers).toEqual([10, 40])
    expect(snapToMarkers(7, [2, 20], 8)).toBe(8)
    expect(snapToMarkers(3, [2, 20], 8)).toBe(3)
  })
})

describe('timeline zoom', () => {
  it('keeps labels apart and the track within what browsers can show', () => {
    for (const scale of [0.01, 0.3, 2, 8, 40]) expect(labelStep(scale, 30) * scale).toBeGreaterThanOrEqual(64)
    expect(labelStep(8, 30)).toBe(10)
    expect(clampScale(48, 1_000_000) * 1_000_000).toBeLessThanOrEqual(10_000_000)
  })
})
