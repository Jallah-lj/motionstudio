import { beforeEach, describe, expect, it } from 'vitest'
import { upsertKeyframe } from '../../src/engine/animation'
import { createLayer, createProject, createVideoLayer } from '../../src/engine/project-factory'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import type { VideoAsset, VideoLayer } from '../../src/engine/types'
import { shiftLayerInTime, soundClips, videoTimeAt } from '../../src/engine/video-operations'
import { copySelection, pasteClipboard, resetClipboard } from '../../src/services/clipboard'
import { selectActiveScene, useProjectStore } from '../../src/stores/project-store'
import { useSelectionStore } from '../../src/stores/selection-store'

const asset: VideoAsset = { id: 'v1', name: 'Clip', mimeType: 'video/mp4', width: 576, height: 1024, durationSeconds: 4, hasSound: true, size: 3 }
const store = () => useProjectStore.getState()
const scene = () => selectActiveScene(store())
const video = (index = 0) => scene().layers[index] as VideoLayer

beforeEach(() => {
  resetClipboard()
  store().loadProject(createProject({ width: 1080, height: 1920, fps: 30, durationFrames: 60 }))
})

describe('video layers', () => {
  it('fill the canvas and make the scene long enough', () => {
    store().addVideoLayer(asset, 30)
    expect(video()).toMatchObject({ x: 0, y: 0, width: 1080, height: 1920, inFrame: 30, outFrame: 150, startFrame: 30 })
    expect(scene().durationFrames).toBe(150)
  })

  it('keep the same picture at every frame after trimming and splitting', () => {
    store().addVideoLayer(asset, 0)
    store().updateLayer(video().id, { inFrame: 15 })
    expect(videoTimeAt(video(), 45, 30)).toBeCloseTo(1.5)
    expect(videoTimeAt(video(), 0, 30)).toBeCloseTo(0.5)
    store().splitLayers([video().id], 60)
    expect(video(1)).toMatchObject({ inFrame: 60, outFrame: 120 })
    expect(videoTimeAt(video(1), 90, 30)).toBeCloseTo(3)
  })

  it('move in time with their keyframes and content', () => {
    store().addVideoLayer(asset, 30)
    store().editLayers(new Map([[video().id, { opacity: 0.5 }]]), 30)
    const moved = shiftLayerInTime(upsertKeyframe(video(), 'opacity', 40, 1), -20, 150) as VideoLayer
    expect(moved).toMatchObject({ inFrame: 10, outFrame: 130, startFrame: 10 })
    expect(moved.animation.tracks.opacity?.[0].frame).toBe(20)
    expect(videoTimeAt(moved, 10, 30)).toBe(0)
  })

  it('stay inside the scene when moved, and keep "until the end" when moved later', () => {
    const layer = createLayer('rectangle', { name: 'Box', x: 0, y: 0 })
    expect(shiftLayerInTime(layer, 10, 60)).toMatchObject({ inFrame: 10, outFrame: null })
    expect(shiftLayerInTime(layer, -10, 60)).toBe(layer)
    expect(shiftLayerInTime({ ...layer, inFrame: 10 }, -10, 60)).toMatchObject({ inFrame: 0, outFrame: 50 })
    expect(shiftLayerInTime(layer, 500, 60).inFrame).toBe(59)
  })

  it('add their sound to the scene unless muted, hidden or silent', () => {
    store().addVideoLayer(asset, 0)
    store().updateLayer(video().id, { inFrame: 30, outFrame: 90 })
    expect(soundClips(store().project, scene())).toMatchObject([{ assetId: 'v1', startFrame: 30, offset: 1, duration: 2, volume: 1 }])
    store().updateLayer(video().id, { muted: true })
    expect(soundClips(store().project, scene())).toEqual([])
    store().updateLayer(video().id, { muted: false, visible: false })
    expect(soundClips(store().project, scene())).toEqual([])
  })

  it('copy with their file, which is dropped once nothing uses it', () => {
    store().addVideoLayer(asset, 0)
    useSelectionStore.getState().setSelection([video().id])
    copySelection()
    store().removeLayers([video().id])
    expect(store().project.videoAssets).toEqual([])
    pasteClipboard()
    expect(store().project.videoAssets).toEqual([asset])
  })

  it('survive saving; unsafe or missing files are rejected', () => {
    store().addVideoLayer(asset, 0)
    const { project } = store()
    expect(deserializeProject(serializeProject(project))).toEqual({ ok: true, project })
    for (const change of [{ size: -1 }, { width: 0 }, { mimeType: 'text/html' }]) {
      expect(deserializeProject(JSON.stringify({ ...project, videoAssets: [{ ...asset, ...change }] })).ok).toBe(false)
    }
    expect(deserializeProject(JSON.stringify({ ...project, videoAssets: [] })).ok).toBe(false)
  })

  it('opens version 4 projects', () => {
    const { videoAssets, ...old } = createProject()
    expect(videoAssets).toEqual([])
    const result = deserializeProject(JSON.stringify({ ...old, schemaVersion: 4 }))
    expect(result.ok && result.project).toMatchObject({ schemaVersion: 7, videoAssets: [] })
  })

  it('comes into an empty project exactly as it was shot', () => {
    for (const [width, height, canvas] of [
      [3840, 2160, [1920, 1080]],
      [1920, 1440, [1440, 1080]],
      [2160, 3840, [1080, 1920]],
      [886, 1920, [1080, 2340]],
    ] as const) {
      store().newProject()
      store().addVideoLayer({ ...asset, width, height }, 0)
      const { project } = store()
      expect([project.width, project.height]).toEqual(canvas)
      expect(video().width / video().height).toBeCloseTo(width / height, 2)
      // All of it is seen, and nothing of the background.
      for (const [at, size, room] of [[video().x, video().width, project.width], [video().y, video().height, project.height]]) {
        expect(Math.abs(at)).toBeLessThanOrEqual(2)
        expect(Math.abs(size - room)).toBeLessThanOrEqual(3)
      }
    }
    store().undo()
    expect(store().project.videoAssets).toEqual([])
  })

  it('is shown whole in a project that already has something in it', () => {
    store().addVideoLayer({ ...asset, width: 1080, height: 1920 }, 0)
    store().addVideoLayer({ ...asset, id: 'wide', width: 1920, height: 1080 }, 120)
    expect(store().project).toMatchObject({ width: 1080, height: 1920 })
    expect(video(1)).toMatchObject({ x: 0, width: 1080, height: 608, y: 656 })
  })

  it('covers a canvas of another shape', () => {
    expect(createVideoLayer(asset, 'Clip', 0, { width: 1920, height: 1080, fps: 30 })).toMatchObject({ width: 1920, height: 3413, x: 0, y: -1166 })
  })
})
