import { beforeEach, describe, expect, it, vi } from 'vitest'
import { selectCanRedo, selectCanUndo, selectLayers, useProjectStore } from '../../src/stores/project-store'
import { useSelectionStore } from '../../src/stores/selection-store'
import { resetStores } from './helpers'

const store = () => useProjectStore.getState()
const layers = () => selectLayers(store())

describe('project store', () => {
  beforeEach(() => resetStores())

  it('creates a new project and resets history', () => {
    store().addLayer('rectangle', { x: 0, y: 0 })
    const previousId = store().project.id
    const project = store().newProject({ name: 'Second' })
    expect(project.id).not.toBe(previousId)
    expect(store().project.name).toBe('Second')
    expect(layers()).toHaveLength(0)
    expect(selectCanUndo(store())).toBe(false)
  })

  it('creates objects of every type with default names', () => {
    store().addLayer('rectangle', { x: 10, y: 20, width: 100, height: 50 })
    store().addLayer('circle', { x: 0, y: 0 })
    const text = store().addLayer('text', { x: 0, y: 0 })
    expect(layers().map((layer) => [layer.name, layer.type, layer.zIndex])).toEqual([
      ['Rectangle 1', 'rectangle', 0],
      ['Circle 1', 'circle', 1],
      ['Text 1', 'text', 2],
    ])
    expect(layers()[0]).toMatchObject({ x: 10, y: 20, width: 100, height: 50 })
    expect(text.type).toBe('text')
    expect(store().saveStatus).toBe('unsaved')
  })

  it('deletes objects', () => {
    const a = store().addLayer('rectangle', { x: 0, y: 0 })
    const b = store().addLayer('circle', { x: 0, y: 0 })
    store().removeLayers([a.id])
    expect(layers().map((layer) => layer.id)).toEqual([b.id])
    expect(layers()[0].zIndex).toBe(0)
  })

  it('updates properties immutably and bumps updatedAt/revision', () => {
    const layer = store().addLayer('rectangle', { x: 0, y: 0 })
    const before = store().project
    const revision = store().revision
    store().updateLayer(layer.id, { x: 42, y: 7, width: 300, rotation: 45, opacity: 0.5, fill: '#00ff00' })
    expect(layers()[0]).toMatchObject({ x: 42, y: 7, width: 300, rotation: 45, opacity: 0.5, fill: '#00ff00' })
    expect(store().project).not.toBe(before)
    expect(before.scenes[0].layers[0].x).toBe(0)
    expect(store().revision).toBe(revision + 1)
  })

  it('toggles layer visibility and locking', () => {
    const layer = store().addLayer('circle', { x: 0, y: 0 })
    store().updateLayer(layer.id, { visible: false })
    expect(layers()[0].visible).toBe(false)
    store().updateLayer(layer.id, { locked: true })
    expect(layers()[0].locked).toBe(true)
    store().updateLayer(layer.id, { visible: true, locked: false })
    expect(layers()[0]).toMatchObject({ visible: true, locked: false })
  })

  it('renames and reorders layers', () => {
    const a = store().addLayer('rectangle', { x: 0, y: 0 })
    const b = store().addLayer('circle', { x: 0, y: 0 })
    store().updateLayer(a.id, { name: 'Background' })
    store().moveLayer(a.id, 'front')
    const byId = new Map(layers().map((layer) => [layer.id, layer]))
    expect(byId.get(a.id)).toMatchObject({ name: 'Background', zIndex: 1 })
    expect(byId.get(b.id)?.zIndex).toBe(0)
  })

  it('ignores no-op updates (no history entry, no revision bump)', () => {
    const layer = store().addLayer('rectangle', { x: 5, y: 5 })
    const revision = store().revision
    const pastLength = store().past.length
    store().updateLayer(layer.id, { x: 5 })
    expect(store().revision).toBe(revision)
    expect(store().past).toHaveLength(pastLength)
  })

  it('supports undo and redo', () => {
    const layer = store().addLayer('rectangle', { x: 0, y: 0 })
    store().updateLayer(layer.id, { x: 100 })
    store().undo()
    expect(layers()[0].x).toBe(0)
    expect(selectCanRedo(store())).toBe(true)
    store().redo()
    expect(layers()[0].x).toBe(100)
    store().undo()
    store().undo()
    expect(layers()).toHaveLength(0)
    store().addLayer('circle', { x: 0, y: 0 })
    expect(selectCanRedo(store())).toBe(false)
  })

  it('coalesces rapid edits with the same key into one undo step', () => {
    vi.useFakeTimers()
    try {
      const layer = store().addLayer('text', { x: 0, y: 0 })
      const pastLength = store().past.length
      store().updateLayer(layer.id, { text: 'H' }, { coalesceKey: 'text' })
      vi.advanceTimersByTime(100)
      store().updateLayer(layer.id, { text: 'He' }, { coalesceKey: 'text' })
      store().updateLayer(layer.id, { text: 'Hey' }, { coalesceKey: 'text' })
      expect(store().past).toHaveLength(pastLength + 1)
      store().undo()
      expect(layers()[0].type === 'text' && layers()[0]).toMatchObject({ text: 'Your text here' })
    } finally {
      vi.useRealTimers()
    }
  })

  it('folds derived updates into the previous undo step', () => {
    const layer = store().addLayer('text', { x: 0, y: 0 })
    const pastLength = store().past.length
    store().updateLayer(layer.id, { height: 99 }, { mergeWithPrevious: true })
    expect(store().past).toHaveLength(pastLength)
    store().undo()
    expect(layers()).toHaveLength(0)
  })

  it('updates project settings and scene within limits', () => {
    store().updateProjectSettings({ width: 1920, height: 1080, fps: 500 })
    expect(store().project).toMatchObject({ width: 1920, height: 1080, fps: 120 })
    store().updateActiveScene({ background: '#123456', durationFrames: 300 })
    expect(store().project.scenes[0]).toMatchObject({ background: '#123456', durationFrames: 300 })
    store().renameProject('   ')
    expect(store().project.name).toBe('Untitled Project')
  })

  it('tracks save status relative to the saved revision', () => {
    store().addLayer('rectangle', { x: 0, y: 0 })
    const savedRevision = store().revision
    store().markSaving()
    expect(store().saveStatus).toBe('saving')
    store().markSaved(new Date().toISOString(), savedRevision)
    expect(store().saveStatus).toBe('saved')
    store().markSaved(new Date().toISOString(), savedRevision - 1)
    expect(store().saveStatus).toBe('unsaved')
    store().markSaveError('disk full')
    expect(store()).toMatchObject({ saveStatus: 'error', saveError: 'disk full' })
  })
})

describe('selection store', () => {
  beforeEach(() => resetStores())
  const selection = () => useSelectionStore.getState()

  it('selects, multi-selects and clears', () => {
    selection().select('a')
    expect(selection().selectedIds).toEqual(['a'])
    selection().select('b')
    expect(selection().selectedIds).toEqual(['b'])
    selection().select('a', { additive: true })
    expect(selection().selectedIds).toEqual(['b', 'a'])
    selection().select('b', { additive: true })
    expect(selection().selectedIds).toEqual(['a'])
    selection().clearSelection()
    expect(selection().selectedIds).toEqual([])
  })

  it('prunes ids of deleted layers', () => {
    const a = store().addLayer('rectangle', { x: 0, y: 0 })
    const b = store().addLayer('rectangle', { x: 0, y: 0 })
    selection().setSelection([a.id, b.id, a.id])
    expect(selection().selectedIds).toEqual([a.id, b.id])
    store().removeLayers([a.id])
    selection().pruneSelection(new Set(layers().map((layer) => layer.id)))
    expect(selection().selectedIds).toEqual([b.id])
  })
})
