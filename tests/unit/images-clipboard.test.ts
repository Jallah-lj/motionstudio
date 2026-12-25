import { beforeEach, describe, expect, it } from 'vitest'
import { upsertKeyframe } from '../../src/engine/animation'
import { createProject } from '../../src/engine/project-factory'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import type { ImageAsset, Layer, Project } from '../../src/engine/types'
import { copySelection, cutSelection, duplicateSelection, pasteClipboard, resetClipboard } from '../../src/services/clipboard'
import { fitWithin, imageNameFromFile, validateImageFile } from '../../src/services/image-import'
import { selectLayers, useProjectStore } from '../../src/stores/project-store'
import { useSelectionStore } from '../../src/stores/selection-store'
import { resetStores } from './helpers'

// 1x1 transparent PNG
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
const asset = (id = 'asset-1'): ImageAsset => ({ id, name: 'Logo', mimeType: 'image/png', width: 1, height: 1, dataUrl: PNG })

const store = () => useProjectStore.getState()
const layers = () => selectLayers(store())

describe('image layers and assets', () => {
  beforeEach(() => resetStores())

  it('adds an image layer together with its asset', () => {
    const layer = store().addImageLayer(asset(), { x: 10, y: 20, width: 100, height: 80 })
    expect(layer).toMatchObject({ type: 'image', assetId: 'asset-1', name: 'Logo', width: 100, height: 80 })
    expect(store().project.assets).toHaveLength(1)
    store().addImageLayer(asset(), { x: 0, y: 0 })
    expect(store().project.assets).toHaveLength(1)
  })

  it('drops unreferenced assets when image layers are deleted, and undo restores them', () => {
    const a = store().addImageLayer(asset(), { x: 0, y: 0 })
    const b = store().addImageLayer(asset(), { x: 0, y: 0 })
    store().removeLayers([a.id])
    expect(store().project.assets).toHaveLength(1)
    store().removeLayers([b.id])
    expect(store().project.assets).toHaveLength(0)
    store().undo()
    expect(store().project.assets).toHaveLength(1)
  })

  it('round-trips image projects through serialization', () => {
    store().addImageLayer(asset(), { x: 0, y: 0 })
    const result = deserializeProject(serializeProject(store().project))
    expect(result.ok && result.project.assets[0].dataUrl).toBe(PNG)
  })

  it('rejects unsafe or inconsistent image data', () => {
    store().addImageLayer(asset(), { x: 0, y: 0 })
    const base = JSON.parse(serializeProject(store().project)) as Project
    const variants: ((data: Project) => void)[] = [
      (data) => (data.assets[0].dataUrl = 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Lz48L3N2Zz4='),
      (data) => (data.assets[0].dataUrl = 'https://evil.example/x.png'),
      (data) => (data.assets[0].dataUrl = 'javascript:alert(1)'),
      (data) => (data.assets[0].mimeType = 'image/jpeg'),
      (data) => (data.assets = []),
      (data) => (data.assets = [data.assets[0], data.assets[0]]),
    ]
    for (const mutate of variants) {
      const data = structuredClone(base)
      mutate(data)
      expect(deserializeProject(JSON.stringify(data)).ok).toBe(false)
    }
  })

  it('migrates schema v1 projects to the current version', () => {
    const v1 = { ...createProject(), schemaVersion: 1 } as Record<string, unknown>
    delete v1.assets
    const result = deserializeProject(JSON.stringify(v1))
    expect(result.ok && result.project).toMatchObject({ schemaVersion: 7, assets: [], audioAssets: [], videoAssets: [] })
  })
})

describe('image import validation', () => {
  it('accepts bitmap types and rejects others', () => {
    expect(validateImageFile({ type: 'image/png', size: 100, name: 'a.png' })).toBeNull()
    expect(validateImageFile({ type: 'image/svg+xml', size: 100, name: 'a.svg' })).toMatch(/Unsupported/)
    expect(validateImageFile({ type: 'text/html', size: 100, name: 'a.html' })).toMatch(/Unsupported/)
    expect(validateImageFile({ type: 'image/png', size: 0, name: 'a.png' })).toMatch(/empty/)
    expect(validateImageFile({ type: 'image/jpeg', size: 16 * 1024 * 1024, name: 'a.jpg' })).toMatch(/too large/)
  })

  it('fits dimensions within a maximum', () => {
    expect(fitWithin(4000, 2000, 2048)).toEqual({ width: 2048, height: 1024 })
    expect(fitWithin(100, 50, 2048)).toEqual({ width: 100, height: 50 })
  })

  it('derives a clean name from the filename', () => {
    expect(imageNameFromFile('Brand Logo.final.png')).toBe('Brand Logo.final')
    expect(imageNameFromFile('\u0007.png')).toBe('Image')
  })
})

describe('clipboard', () => {
  beforeEach(() => {
    resetStores()
    resetClipboard()
  })
  const select = (ids: string[]) => useSelectionStore.getState().setSelection(ids)

  it('duplicates layers with new ids, an offset and their animation', () => {
    const original = store().addLayer('rectangle', { x: 100, y: 100 })
    useProjectStore.setState((state) => ({
      project: {
        ...state.project,
        scenes: [{ ...state.project.scenes[0], layers: [upsertKeyframe(state.project.scenes[0].layers[0], 'x', 0, 100)] }],
      },
    }))
    select([original.id])
    const [copyId] = duplicateSelection()
    const copy = layers().find((layer) => layer.id === copyId) as Layer
    expect(copy.id).not.toBe(original.id)
    expect(copy).toMatchObject({ x: 120, y: 120, zIndex: 1 })
    expect(copy.animation.tracks.x?.[0].id).not.toBe(layers()[0].animation.tracks.x?.[0].id)
    expect(useSelectionStore.getState().selectedIds).toEqual([copyId])
  })

  it('copies, cuts and pastes with increasing offsets, including image assets', () => {
    const image = store().addImageLayer(asset(), { x: 0, y: 0 })
    select([image.id])
    expect(cutSelection()).toBe(1)
    expect(layers()).toHaveLength(0)
    expect(store().project.assets).toHaveLength(0)
    pasteClipboard()
    pasteClipboard()
    expect(layers().map((layer) => layer.x)).toEqual([20, 40])
    expect(store().project.assets).toHaveLength(1)
    select([])
    expect(copySelection()).toBe(0)
  })
})
