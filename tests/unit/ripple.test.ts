import { beforeEach, describe, expect, it } from 'vitest'
import { frameAtSource, RAMP_PRESETS, rampClip, rampProgress, rampSpeedAt, reverseClip, sourceSeconds, videoTimeAt } from '../../src/engine/clip-timing'
import { createProject, createVideoLayer, createLayer } from '../../src/engine/project-factory'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import { closeGaps, cutOut, freezeFrame, gapsBetweenClips, rippleDelete, rippleMove, rippleTrim } from '../../src/engine/ripple-operations'
import type { Scene, VideoAsset, VideoLayer } from '../../src/engine/types'
import { soundClips } from '../../src/engine/video-operations'
import { deleteSelection } from '../../src/services/delete-selection'
import { freezeAtPlayhead, setSpeedCurve } from '../../src/services/clip-editing'
import { useEditorStore } from '../../src/stores/editor-store'
import { selectActiveScene, selectLayers, useProjectStore } from '../../src/stores/project-store'
import { useSelectionStore } from '../../src/stores/selection-store'
import { useTimelineStore } from '../../src/stores/timeline-store'
import { resetStores } from './helpers'

const FPS = 30
const asset: VideoAsset = { id: 'film', name: 'film', mimeType: 'video/mp4', width: 1280, height: 720, durationSeconds: 10, hasSound: true, size: 100 }
const project = { ...createProject({ width: 1280, height: 720, fps: FPS }), videoAssets: [asset] }

/** Clips one after another: name and length in frames. */
function film(...clips: [string, number][]): Scene {
  let at = 0
  const layers = clips.map(([id, length], zIndex) => {
    const layer: VideoLayer = { ...createVideoLayer(asset, id, at, project), id, zIndex, outFrame: at + length }
    at += length
    return layer
  })
  return { ...project.scenes[0], durationFrames: at, layers, audio: [], markers: [] }
}
const times = (scene: Scene) => Object.fromEntries(scene.layers.map((layer) => [layer.id, [layer.inFrame, layer.outFrame]]))

describe('ripple editing', () => {
  it('closes the gap a deleted clip leaves, with everything after it', () => {
    const scene = film(['a', 60], ['b', 30], ['c', 90])
    const title = { ...createLayer('text', { name: 'title', x: 0, y: 0 }), id: 'title', inFrame: 100, outFrame: 120 }
    const logo = { ...createLayer('circle', { name: 'logo', x: 0, y: 0 }), id: 'logo' }
    const next = rippleDelete({ ...scene, layers: [...scene.layers, title, logo], markers: [10, 70, 100] }, ['b'], project)
    expect(times(next)).toEqual({ a: [0, 60], c: [60, 150], title: [70, 90], logo: [0, null] })
    expect(next.durationFrames).toBe(150)
    expect(next.markers).toEqual([10, 70])
  })

  it('closes several gaps at once', () => {
    expect(times(rippleDelete(film(['a', 10], ['b', 20], ['c', 30], ['d', 40]), ['a', 'c'], project))).toEqual({ b: [0, 20], d: [20, 60] })
  })

  it('leaves the scene alone when no other clip remains', () => {
    const next = rippleDelete(film(['a', 60]), ['a'], project)
    expect(next.layers).toEqual([])
    expect(next.durationFrames).toBe(60)
  })

  it('trims both ends without leaving a gap', () => {
    const scene = film(['a', 60], ['b', 60], ['c', 60])
    expect(times(rippleTrim(scene, 'b', 'end', -20, project))).toEqual({ a: [0, 60], b: [60, 100], c: [100, 160] })
    const start = rippleTrim(scene, 'b', 'start', 20, project)
    expect(times(start)).toEqual({ a: [0, 60], b: [60, 100], c: [100, 160] })
    // What was cut off is the beginning.
    expect(videoTimeAt(start.layers[1] as VideoLayer, 60, FPS)).toBeCloseTo(20 / FPS)
    // And it can be pulled out again.
    const back = rippleTrim(start, 'b', 'start', -20, project)
    expect(times(back)).toEqual(times(scene))
    expect(videoTimeAt(back.layers[1] as VideoLayer, 60, FPS)).toBeCloseTo(0)
  })

  it('never trims past the end of the file', () => {
    expect(times(rippleTrim(film(['a', 290], ['b', 30]), 'a', 'end', 100, project))).toEqual({ a: [0, 300], b: [300, 330] })
  })

  it('changes the order of clips', () => {
    const scene = film(['a', 60], ['b', 30], ['c', 90])
    expect(times(rippleMove(scene, 'a', 70, project))).toEqual({ b: [0, 30], a: [30, 90], c: [90, 180] })
    expect(times(rippleMove(scene, 'c', -200, project))).toEqual({ c: [0, 90], a: [90, 150], b: [150, 180] })
    expect(times(rippleMove(scene, 'b', 3, project))).toEqual(times(scene))
    expect(rippleMove(scene, 'a', 70, project).durationFrames).toBe(180)
  })

  it('takes a title along with the clip it sits on', () => {
    const scene = film(['a', 60], ['b', 30])
    const title = { ...createLayer('text', { name: 'title', x: 0, y: 0 }), id: 'title', inFrame: 10, outFrame: 20 }
    expect(times(rippleMove({ ...scene, layers: [...scene.layers, title] }, 'a', 90, project))).toEqual({ b: [0, 30], a: [30, 90], title: [40, 50] })
  })

  it('finds and closes gaps', () => {
    const scene = film(['a', 60], ['b', 30])
    const apart = { ...scene, durationFrames: 200, layers: scene.layers.map((layer) => (layer.id === 'b' ? { ...layer, inFrame: 100, outFrame: 130, startFrame: 100 } : layer)) as VideoLayer[] }
    expect(gapsBetweenClips(apart, project)).toEqual([{ from: 60, to: 100 }])
    expect(times(closeGaps(apart, project))).toEqual(times(scene))
  })

  it('cuts pauses out of a clip', () => {
    const next = cutOut(film(['a', 100], ['b', 30]), 'a', [{ from: 20, to: 40 }, { from: 90, to: 100 }], project)
    expect(next.layers.map((layer) => [layer.inFrame, layer.outFrame])).toEqual([[0, 20], [20, 70], [70, 100]])
    expect(videoTimeAt(next.layers[1] as VideoLayer, 20, FPS)).toBeCloseTo(40 / FPS)
    expect(next.layers[0].id).toBe('a')
  })
})

describe('clip timing', () => {
  const clip = film(['a', 90]).layers[0] as VideoLayer

  it('plays the same part backwards, and forwards again', () => {
    const trimmed = { ...clip, inFrame: 30, startFrame: 0 }
    const back = reverseClip(trimmed, FPS, 90)
    expect(videoTimeAt(back, 30, FPS)).toBeCloseTo(89 / FPS)
    expect(videoTimeAt(back, 89, FPS)).toBeCloseTo(30 / FPS)
    expect(reverseClip(back, FPS, 90)).toEqual(trimmed)
  })

  it('adds up the speed curve', () => {
    const { points } = RAMP_PRESETS[0]
    let sum = 0
    for (let i = 0; i < 10_000; i += 1) sum += rampSpeedAt({ points }, (i + 0.5) / 10_000) / 10_000
    expect(rampProgress({ points }, 1)).toBeCloseTo(sum, 4)
    expect(rampProgress({ points }, 1.5)).toBeCloseTo(sum + 0.5 * points[points.length - 1].speed, 4)
  })

  it('shows the same part of the video with every curve, and without', () => {
    for (const { points } of RAMP_PRESETS) {
      const ramped = rampClip(clip, points, FPS, 90)
      // A clip ends on a whole frame, which at five times the speed is a twelfth of a second at most.
      expect(Math.abs(sourceSeconds(ramped, ramped.outFrame!, FPS) - 3)).toBeLessThan((0.5 * 5) / FPS + 0.001)
      expect(frameAtSource(ramped, sourceSeconds(ramped, 20, FPS), FPS)).toBeCloseTo(20, 3)
      expect(rampClip(ramped, null, FPS, ramped.outFrame!)).toEqual(clip)
      const back = reverseClip(ramped, FPS, ramped.outFrame!)
      expect(sourceSeconds(back, 0, FPS)).toBeCloseTo(sourceSeconds(ramped, ramped.outFrame!, FPS), 2)
    }
  })

  it('holds a picture and moves the rest along', () => {
    const { scene, still } = freezeFrame(film(['a', 90], ['b', 30]), 'a', 45, 60, FPS)!
    expect(scene.layers.map((layer) => [layer.inFrame, layer.outFrame])).toEqual([[0, 45], [45, 105], [105, 150], [150, 180]])
    expect(videoTimeAt(still, 45, FPS)).toBe(1.5)
    expect(videoTimeAt(still, 100, FPS)).toBe(1.5)
    expect(videoTimeAt(scene.layers[2] as VideoLayer, 105, FPS)).toBeCloseTo(1.5)
    expect(scene.durationFrames).toBe(180)
  })

  it('works out the sound of retimed clips in scene time, and gives stills none', () => {
    const scene = film(['a', 90])
    const ramped = { ...scene, layers: [reverseClip(clip, FPS, 90)] }
    expect(soundClips(project, ramped)[0]).toMatchObject({ offset: 0, duration: 3, speed: 1, timing: { reversed: true, begins: 0 } })
    expect(soundClips(project, { ...scene, layers: [{ ...clip, still: true }] })).toEqual([])
  })

  it('is saved with the project', () => {
    const layer = reverseClip(rampClip(clip, RAMP_PRESETS[1].points, FPS, 90), FPS, 90)
    const saved = { ...project, scenes: [{ ...project.scenes[0], layers: [layer] }] }
    expect(deserializeProject(serializeProject(saved))).toMatchObject({ ok: true, project: { scenes: [{ layers: [JSON.parse(JSON.stringify(layer))] }] } })
  })
})

describe('on the timeline', () => {
  beforeEach(() => {
    resetStores()
    useTimelineStore.setState({ magnetic: false })
    useProjectStore.getState().loadProject({ ...project, scenes: [film(['a', 60], ['b', 30], ['c', 90])] })
  })

  it('closes up after Delete only with the magnet on, and undoes in one step', () => {
    useSelectionStore.getState().setSelection(['b'])
    deleteSelection()
    expect(selectLayers(useProjectStore.getState()).find(({ id }) => id === 'c')?.inFrame).toBe(90)
    useProjectStore.getState().undo()
    useTimelineStore.setState({ magnetic: true })
    useSelectionStore.getState().setSelection(['b'])
    deleteSelection()
    expect(selectLayers(useProjectStore.getState()).find(({ id }) => id === 'c')?.inFrame).toBe(60)
    useProjectStore.getState().undo()
    expect(selectLayers(useProjectStore.getState())).toHaveLength(3)
    expect(selectActiveScene(useProjectStore.getState()).durationFrames).toBe(180)
  })

  it('moves later clips when a curve makes one shorter', () => {
    useTimelineStore.setState({ magnetic: true })
    setSpeedCurve('a', [{ at: 0, speed: 2 }, { at: 1, speed: 2 }])
    expect(times(selectActiveScene(useProjectStore.getState()))).toEqual({ a: [0, 30], b: [30, 60], c: [60, 150] })
  })

  it('freezes at the playhead and selects the still', () => {
    useEditorStore.getState().setFrame(20, 180)
    expect(freezeAtPlayhead('a')).toBe(true)
    const [selected] = useSelectionStore.getState().selectedIds
    expect(selectLayers(useProjectStore.getState()).find(({ id }) => id === selected)).toMatchObject({ still: true, inFrame: 20, outFrame: 80 })
  })
})
