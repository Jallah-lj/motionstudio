import { beforeEach, describe, expect, it } from 'vitest'
import { checkExport } from '../../src/engine/export-check'
import { mediaForShare } from '../../src/engine/project-media'
import { layerBounds } from '../../src/engine/geometry'
import { selectActiveScene, useProjectStore } from '../../src/stores/project-store'
import { resetStores } from './helpers'

const store = () => useProjectStore.getState()
const clip = { id: 'video1', name: 'Interview', mimeType: 'video/mp4' as const, width: 1280, height: 720, durationSeconds: 2, hasSound: false, size: 320 }
const review = () => checkExport(store().project, selectActiveScene(store()), () => false)

describe('workspace', () => {
  beforeEach(() => resetStores())

  it('reuses a pinned video without duplicating references and supports undo', () => {
    store().keepMedia(clip)
    expect(review().blocked).toBe(false)
    expect(mediaForShare(store().project).videoAssets).toHaveLength(0)
    const a = store().addVideoLayer(clip, 0)
    const b = store().addVideoLayer(clip, 60)
    expect(store().project.videoAssets).toHaveLength(1)
    expect(review().blocked).toBe(true)
    expect(mediaForShare(store().project).videoAssets).toHaveLength(1)
    expect(review().notes.join(' ')).toContain('Interview')
    store().removeLayers([a.id, b.id])
    expect(store().project.videoAssets).toHaveLength(1)
    store().unpinMedia(clip.id)
    expect(store().project.videoAssets).toHaveLength(0)
    store().undo()
    expect(store().project.videoAssets).toHaveLength(1)
  })

  it('keeps in-use assets when unpinned and ignores hidden clips at export', () => {
    store().keepMedia(clip)
    const video = store().addVideoLayer(clip, 0)
    store().unpinMedia(clip.id)
    expect(store().project.videoAssets).toHaveLength(1)
    store().updateLayer(video.id, { visible: false })
    expect(review().blocked).toBe(false)
    store().removeLayers([video.id])
    expect(store().project.videoAssets).toHaveLength(0)
  })

  it('uses the rotated visible crop and skips animated entrances in the off-canvas warning', () => {
    const layer = store().addLayer('rectangle', { x: -600, y: 20, width: 100, height: 80 })
    const box = layerBounds({ ...layer, rotation: 90, pivot: 'center', crop: { left: 0.2, top: 0, right: 0, bottom: 0, radius: 0 } })
    expect(box.width).toBeCloseTo(80)
    expect(box.height).toBeCloseTo(80)
    expect(box.cx).toBeCloseTo(-550)
    expect(box.cy).toBeCloseTo(70)
    expect(review().notes.join(' ')).toContain('Outside')
    store().toggleKeyframe(layer.id, 'x', 0)
    store().editLayers(new Map([[layer.id, { x: 150 }]]), 30)
    expect(review().notes).toEqual([])
  })
})
