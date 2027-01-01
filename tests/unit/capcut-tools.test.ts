import { describe, expect, it } from 'vitest'
import { enhanceSamples } from '../../src/audio/sound-processing'
import { resolveLayerAtFrame } from '../../src/engine/animation'
import { createAudioClip } from '../../src/engine/audio-operations'
import { buildScriptVideo, quietBetween, sentenceGroups, sentencesOf, spokenGroups, spokenWords, spreadOver, transcriptOf } from '../../src/engine/narration'
import { createProject, createVideoLayer } from '../../src/engine/project-factory'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import { createCaptionLayer } from '../../src/engine/captions'
import { photoSlots } from '../../src/engine/picture-frames'
import { cutTime } from '../../src/engine/ripple-operations'
import { NO_ENHANCE } from '../../src/engine/sound-settings'
import { cameraMove, retimeSteer, steadyPath, steerAtFrame, subjectPath } from '../../src/engine/steer'
import type { AudioAsset, Scene, VideoLayer } from '../../src/engine/types'
import { trimmed } from '../../src/services/voices/speak'

const asset = { id: 'v', name: 'Talk', mimeType: 'video/mp4' as const, width: 1920, height: 1080, durationSeconds: 10, hasSound: true, size: 1 }
const project = createProject({ width: 1920, height: 1080, fps: 30, durationFrames: 300 })
const video = (): VideoLayer => ({ ...createVideoLayer(asset, 'Talk', 0, project), outFrame: 300 })

describe('sentences', () => {
  it('keeps numbers, names and short greetings together', () => {
    expect(sentencesOf('Hi. It costs 3.5 dollars at motionstudioapp.com today. “Really?” she asked him twice.')).toEqual(['Hi. It costs 3.5 dollars at motionstudioapp.com today.', '“Really?” she asked him twice.'])
  })
  it('starts anew after an empty line and reads other scripts', () => {
    expect(sentencesOf('Title without a point\n\nThe first real sentence of it')).toEqual(['Title without a point', 'The first real sentence of it'])
    expect(sentencesOf('  \n ')).toEqual([])
  })
  it('never loses a word and never makes pieces that are too long', () => {
    const text = Array.from({ length: 90 }, (_, index) => `word${index}${index % 11 === 5 ? ',' : ''}`).join(' ')
    const pieces = sentencesOf(text)
    expect(pieces.every((piece) => piece.length <= 180)).toBe(true)
    expect(pieces.join(' ')).toBe(text)
    expect(sentencesOf('x'.repeat(400)).join('')).toBe('x'.repeat(400))
  })
  it('spreads the words over the time they are spoken in', () => {
    const words = spokenWords('One, two three.', 2, 3)
    expect(words).toHaveLength(3)
    expect(words[0].start).toBe(2)
    expect(words[2].end).toBeCloseTo(5)
  })
})

describe('a video from a script', () => {
  it('has a picture for every sentence, without gaps, and passes the file check', () => {
    const shots = [{ text: 'The first thing happens here.', seconds: 2 }, { text: 'Then the second one.', seconds: 3 }, { text: 'And it ends.', seconds: 1.5 }]
    const { project: made, starts } = buildScriptVideo({ title: 'T', shots, width: 1080, height: 1920, fps: 30, captions: true, style: null })
    const [scene] = made.scenes
    const slots = photoSlots(scene.layers)
    expect(slots).toHaveLength(3)
    expect(starts[1]).toBeCloseTo(0.3 + 2 + 0.35)
    const ordered = [...slots].sort((a, b) => a.inFrame - b.inFrame)
    expect(ordered[0].inFrame).toBe(0)
    expect(ordered[2].outFrame).toBeGreaterThanOrEqual(scene.durationFrames)
    ordered.slice(1).forEach((slot, index) => expect(slot.inFrame).toBeLessThanOrEqual(ordered[index].outFrame!))
    expect(scene.layers.some((layer) => layer.type === 'text' && layer.captions !== null)).toBe(true)
    expect(deserializeProject(serializeProject(made)).ok).toBe(true)
  })
})

describe('editing by words', () => {
  const cues = [
    { start: 0, end: 60, text: 'Um hello there', words: [0, 20, 40] },
    { start: 120, end: 180, text: 'second line', words: [120, 150] },
  ]
  it('knows the words, the fillers and the pauses', () => {
    const words = transcriptOf(cues)
    expect(words.map(({ text, filler }) => [text, filler])).toEqual([['Um', true], ['hello', false], ['there', false], ['second', false], ['line', false]])
    expect(quietBetween(words, 21, 8)).toEqual([{ from: 64, to: 116, before: 3 }])
    for (const word of ['umbrella', 'her', 'ham', 'ah-ha', 'home', 'era']) expect(transcriptOf([{ start: 0, end: 9, text: word }])[0].filler, word).toBe(false)
  })
  it('joins caption lines into sentences for a voice', () => {
    expect(spokenGroups([{ start: 0, end: 30, text: 'This goes' }, { start: 30, end: 60, text: 'together.' }, { start: 61, end: 90, text: 'This not' }], 30)).toEqual([{ text: 'This goes together.', start: 0, end: 60 }, { text: 'This not', start: 61, end: 90 }])
  })
  it('translates whole sentences and spreads them over the lines again', () => {
    const lines = [{ start: 0, end: 30, text: 'Good morning.' }, { start: 31, end: 60, text: 'Today we bake fresh' }, { start: 60, end: 90, text: 'bread for you.' }]
    const groups = sentenceGroups(lines, 15)
    expect(groups.map((group) => group.length)).toEqual([1, 2])
    expect(spreadOver('Aujourd’hui, nous cuisons du pain frais pour vous.', groups[1])).toEqual([{ start: 31, end: 60, text: 'Aujourd’hui, nous cuisons du' }, { start: 60, end: 90, text: 'pain frais pour vous.' }])
    expect(spreadOver('今天我们为你烤新鲜面包', groups[1]).map(({ text }) => text).join('')).toBe('今天我们为你烤新鲜面包')
    expect(spreadOver('Oui', groups[1])).toHaveLength(1)
  })
  it('cuts picture, voice and captions, and lets the music play on', () => {
    const sound = (id: string, seconds: number): AudioAsset => ({ id, name: id, mimeType: 'audio/wav', durationSeconds: seconds, dataUrl: 'data:' })
    const scene: Scene = { ...project.scenes[0], durationFrames: 300, layers: [video(), { ...createCaptionLayer(project, cues), zIndex: 1 }], audio: [{ ...createAudioClip(sound('voice', 10), 0), id: 'voice' }, { ...createAudioClip(sound('music', 10), 0), id: 'music' }] }
    const next = cutTime(scene, [{ from: 0, to: 20 }, { from: 64, to: 116 }], project, ({ assetId }) => assetId === 'voice')
    expect(next.durationFrames).toBe(300 - 72)
    const clips = next.layers.filter((layer): layer is VideoLayer => layer.type === 'video').sort((a, b) => a.inFrame - b.inFrame)
    expect(clips.map(({ inFrame, outFrame, startFrame }) => [inFrame, outFrame, startFrame])).toEqual([[0, 44, -20], [44, 228, -72]])
    const captions = next.layers.find((layer) => layer.type === 'text')
    expect(captions?.type === 'text' && captions.captions).toEqual([{ start: 0, end: 40, text: 'hello there', words: [0, 20] }, { start: 48, end: 108, text: 'second line', words: [48, 78] }])
    const voices = next.audio.filter(({ assetId }) => assetId === 'voice').sort((a, b) => a.startFrame - b.startFrame)
    expect(voices.map(({ startFrame }) => startFrame)).toEqual([0, 44])
    expect(voices[1].offset).toBeCloseTo(116 / 30)
    const music = next.audio.filter(({ assetId }) => assetId === 'music')
    expect(music).toHaveLength(1)
    expect(music[0].startFrame).toBe(0)
  })
  it('never cuts everything', () => {
    const scene: Scene = { ...project.scenes[0], layers: [video()] }
    expect(cutTime(scene, [{ from: 0, to: 300 }], project, () => false)).toBe(scene)
  })
})

describe('a steady camera', () => {
  /** A busy picture, moved. */
  const picture = (dx: number, dy: number) => {
    const [width, height] = [200, 112]
    const data = new Float32Array(width * height)
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data[y * width + x] = 128 + 60 * Math.sin((x - dx) / 5) * Math.cos((y - dy) / 4) + 40 * Math.sin((x - dx) * 0.13 + (y - dy) * 0.21)
    return { data, width, height }
  }
  it('sees how far the picture moved', () => {
    const move = cameraMove(picture(0, 0) as never, picture(3.4, -2) as never)
    expect(move.x).toBeCloseTo(3.4, 0)
    expect(move.y).toBeCloseTo(-2, 0)
    expect(cameraMove({ data: new Float32Array(200 * 112), width: 200, height: 112 } as never, picture(0, 0) as never)).toEqual({ x: 0, y: 0 })
  })
  it('takes the shake out, keeps a pan, and never shows an edge', () => {
    const moves = Array.from({ length: 90 }, (_, index) => ({ x: 0.004 + (index % 2 ? 0.012 : -0.012), y: index % 2 ? 0.006 : -0.006 }))
    const { path, zoom } = steadyPath(moves, Array.from({ length: 91 }, (_, index) => index), 15)
    let at = 0
    const seen = path.map(({ x }, index) => (at += index === 0 ? 0 : moves[index - 1].x) + x)
    const steps = seen.slice(20, 70).map((value, index) => seen[index + 21] - value)
    expect(Math.max(...steps) - Math.min(...steps)).toBeLessThan(0.003)
    expect(steps[10]).toBeCloseTo(0.004, 2)
    expect(path.every(({ x, y }) => Math.abs(x) <= (zoom - 1) / 2 + 1e-5 && Math.abs(y) <= (zoom - 1) / 2 + 1e-5)).toBe(true)
  })
  it('is read between its points and stretches with the speed', () => {
    const steer = { kind: 'steady' as const, zoom: 1.1, path: [{ at: 0, x: 0, y: 0 }, { at: 10, x: 0.04, y: -0.02 }] }
    expect(steerAtFrame(steer, 5)).toEqual({ kind: 'steady', zoom: 1.1, x: 0.02, y: -0.01 })
    expect(steerAtFrame(steer, 99)).toMatchObject({ x: 0.04 })
    expect(retimeSteer(steer, 2).path![1].at).toBe(20)
    const shown = resolveLayerAtFrame({ ...video(), startFrame: 5, inFrame: 5, steer }, 10)
    expect(shown.steer).toEqual({ kind: 'steady', zoom: 1.1, x: 0.02, y: -0.01 })
  })
  it('follows a subject no further than the picture reaches', () => {
    const crop = { left: 0.35, right: 0.35, top: 0, bottom: 0, radius: 0 }
    const path = subjectPath([{ at: 0, x: 0.05, y: 0.5 }, { at: 90, x: 0.5, y: 0.5 }, { at: 180, x: 0.95, y: 0.2 }], crop, 0)
    expect(path.map(({ x }) => x)).toEqual([0.35, 0, -0.35])
    expect(path.every(({ y }) => Math.abs(y) < 1e-9)).toBe(true)
  })
})

describe('sounds', () => {
  const tone = (hertz: number, length = 22_050) => Float32Array.from({ length }, (_, index) => 0.3 * Math.sin((2 * Math.PI * hertz * index) / 44_100))
  const loud = (samples: Float32Array) => Math.sqrt(samples.slice(8000).reduce((sum, value) => sum + value * value, 0) / (samples.length - 8000))
  it('takes out a voice in the middle and keeps what is at the sides and the bass', () => {
    const [voice, guitar, bass] = [tone(900), tone(1500), tone(60)]
    const enhance = { ...NO_ENHANCE, effect: 'karaoke' as const, effectAmount: 100 }
    const both = (left: Float32Array, right: Float32Array) => enhanceSamples([left, right], 44_100, enhance)
    expect(loud(both(voice, voice)[0])).toBeLessThan(loud(voice) * 0.15)
    expect(loud(both(bass, bass)[0])).toBeGreaterThan(loud(bass) * 0.7)
    expect(loud(both(guitar, guitar.map((value) => -value))[0])).toBeCloseTo(loud(guitar), 2)
    expect(enhanceSamples([voice], 44_100, enhance)[0]).toHaveLength(voice.length)
  })
  it('cuts the silence around speech and makes it loud enough', () => {
    const samples = new Float32Array(44_100)
    samples.set(tone(300, 10_000), 20_000)
    const speech = trimmed({ samples, rate: 44_100 })
    expect(speech.samples.length).toBeLessThan(14_000)
    expect(Math.max(...speech.samples)).toBeCloseTo(0.89, 1)
  })
})
