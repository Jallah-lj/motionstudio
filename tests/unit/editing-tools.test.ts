import { beforeEach, describe, expect, it } from 'vitest'
import { resolveLayerAtFrame, sampleTrack, upsertKeyframe } from '../../src/engine/animation'
import { pivotOffset, withPivot } from '../../src/engine/geometry'
import { expandToGroups, groupLayers, ungroupLayers } from '../../src/engine/group-operations'
import { applyPreset, PRESETS } from '../../src/engine/presets'
import { createLayer, createProject } from '../../src/engine/project-factory'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import type { Layer } from '../../src/engine/types'
import { projectToLottie } from '../../src/export/lottie-export'
import { boxAttrs } from '../../src/render/layer-shapes'
import { copySelection, pasteClipboard } from '../../src/services/clipboard'
import { groupSelection, selectWithGroup, ungroupSelection } from '../../src/services/grouping'
import { selectLayers, useProjectStore } from '../../src/stores/project-store'
import { useSelectionStore } from '../../src/stores/selection-store'
import { cubicBezier } from '../../src/utils/bezier'
import { colorToNumber, mixColors, numberToColor } from '../../src/utils/color'
import { resetStores } from './helpers'

const rect = (patch: Partial<Layer> = {}) =>
  ({ ...createLayer('rectangle', { name: 'R', x: 100, y: 50, width: 200, height: 80 }), ...patch }) as Layer
const store = () => useProjectStore.getState()
const layers = () => selectLayers(store())
const context = { frame: 10, fps: 30, durationFrames: 150, canvasWidth: 1280, canvasHeight: 720 }

/** Canvas position of a layer's box centre, computed the way Konva draws it. */
function drawnCentre(layer: Layer) {
  const box = boxAttrs(layer)
  const angle = (box.rotation * Math.PI) / 180
  const dx = box.width / 2 - box.offsetX
  const dy = box.height / 2 - box.offsetY
  return { x: box.x + dx * Math.cos(angle) - dy * Math.sin(angle), y: box.y + dx * Math.sin(angle) + dy * Math.cos(angle) }
}

beforeEach(resetStores)

describe('rotation point', () => {
  it('rotates new layers around their centre', () => {
    expect(rect().pivot).toBe('center')
    expect(drawnCentre(rect({ rotation: 0 }))).toEqual({ x: 200, y: 90 })
    const turned = drawnCentre(rect({ rotation: 70 }))
    expect(turned.x).toBeCloseTo(200)
    expect(turned.y).toBeCloseTo(90)
  })

  it('changes the pivot without moving the object, both ways', () => {
    const corner = rect({ rotation: 35, pivot: 'topLeft' })
    const before = drawnCentre(corner)
    const centred = withPivot(corner, 'center', 0)
    expect(drawnCentre(centred).x).toBeCloseTo(before.x)
    expect(drawnCentre(centred).y).toBeCloseTo(before.y)
    const back = withPivot(centred, 'topLeft', 0)
    expect(back.x).toBeCloseTo(100)
    expect(back.y).toBeCloseTo(50)
    expect(pivotOffset(back)).toEqual({ x: 0, y: 0 })
  })

  it('shifts position keyframes with the pivot', () => {
    let layer = rect({ rotation: 90, pivot: 'topLeft' })
    layer = upsertKeyframe(upsertKeyframe(layer, 'x', 0, 100), 'x', 20, 300)
    const before = drawnCentre(resolveLayerAtFrame(layer, 20))
    const after = drawnCentre(resolveLayerAtFrame(withPivot(layer, 'center', 0), 20))
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
  })

  it('migrates v2 projects so rotated layers look the same', () => {
    const project = createProject()
    const spinning = upsertKeyframe(rect(), 'rotation', 0, 0)
    project.scenes[0].layers = [rect(), rect({ rotation: 30, zIndex: 1 }), { ...spinning, zIndex: 2 }]
    const v2 = JSON.parse(serializeProject(project)) as { schemaVersion: number; scenes: { layers: Record<string, unknown>[] }[] }
    v2.schemaVersion = 2
    for (const layer of v2.scenes[0].layers) {
      delete layer.pivot
      delete layer.groupId
    }
    const result = deserializeProject(JSON.stringify(v2))
    if (!result.ok) throw new Error('migration failed')
    expect(result.project.scenes[0].layers.map((layer) => layer.pivot)).toEqual(['center', 'topLeft', 'topLeft'])
    expect(result.project.scenes[0].layers.every((layer) => layer.groupId === null)).toBe(true)
  })

  it('rejects malformed v2 scenes instead of crashing', () => {
    for (const scenes of [null, 'x', [null], [{ layers: [null, 3] }], [{ layers: [{ animation: 5 }] }]]) {
      expect(deserializeProject(JSON.stringify({ ...createProject(), schemaVersion: 2, scenes })).ok).toBe(false)
    }
  })
})

describe('groups', () => {
  it('selects, extends and toggles whole groups', () => {
    const [a, b, c] = [0, 1, 2].map((x) => store().addLayer('rectangle', { x, y: 0 }))
    useSelectionStore.getState().setSelection([a.id, b.id])
    groupSelection()
    selectWithGroup(a.id)
    expect([...useSelectionStore.getState().selectedIds].sort()).toEqual([a.id, b.id].sort())
    selectWithGroup(c.id, true)
    expect(useSelectionStore.getState().selectedIds).toHaveLength(3)
    selectWithGroup(b.id, true)
    expect(useSelectionStore.getState().selectedIds).toEqual([c.id])
  })

  it('undoes grouping, ungroups, and dissolves a group left with one layer', () => {
    const [a, b] = [0, 1].map((x) => store().addLayer('circle', { x, y: 0 }))
    useSelectionStore.getState().setSelection([a.id, b.id])
    groupSelection()
    expect(layers()[0].groupId).toBe(layers()[1].groupId)
    store().undo()
    expect(layers()[0].groupId).toBeNull()
    store().redo()
    ungroupSelection()
    expect(layers().every((layer) => layer.groupId === null)).toBe(true)
    groupSelection()
    store().removeLayers([a.id])
    expect(layers()[0].groupId).toBeNull()
  })

  it('regrouping part of a group dissolves a leftover single', () => {
    const items = [rect(), rect(), rect()]
    const grouped = groupLayers(items, items.map((layer) => layer.id))
    const regrouped = groupLayers(grouped, [items[0].id, items[1].id])
    expect(regrouped[2].groupId).toBeNull()
    expect(expandToGroups(regrouped, [items[0].id])).toHaveLength(2)
    expect(ungroupLayers(regrouped, [items[2].id])).toBe(regrouped)
  })

  it('pastes a group as a new, separate group', () => {
    const [a, b] = [0, 1].map((x) => store().addLayer('rectangle', { x, y: 0 }))
    useSelectionStore.getState().setSelection([a.id, b.id])
    groupSelection()
    copySelection()
    pasteClipboard()
    const [original, , copyA, copyB] = layers()
    expect(copyA.groupId).toBe(copyB.groupId)
    expect(copyA.groupId).not.toBe(original.groupId)
  })

  it('offsets the keyframes of pasted animated layers', () => {
    const layer = store().addLayer('rectangle', { x: 10, y: 10 })
    store().toggleKeyframe(layer.id, 'x', 0)
    useSelectionStore.getState().setSelection([layer.id])
    copySelection()
    pasteClipboard()
    expect(resolveLayerAtFrame(layers()[1], 0).x).toBe(resolveLayerAtFrame(layers()[0], 0).x + 20)
  })
})

describe('colour keyframes', () => {
  it('round-trips colours and mixes each channel', () => {
    for (const color of ['#000000', '#ffffff', '#4c8dff', '#ff7a5980']) expect(numberToColor(colorToNumber(color))).toBe(color)
    expect(numberToColor(mixColors(colorToNumber('#000000'), colorToNumber('#ff8040'), 0.5))).toBe('#804020')
    expect(numberToColor(mixColors(colorToNumber('#101010'), colorToNumber('#f0f0f0'), 1.5))).toBe('#ffffff')
  })

  it('keyframes a fill edit at the playhead and survives saving', () => {
    const layer = store().addLayer('rectangle', { x: 0, y: 0 })
    store().updateLayer(layer.id, { fill: '#000000' })
    store().toggleKeyframe(layer.id, 'fill', 0)
    store().editLayers(new Map([[layer.id, { fill: '#ffffff' }]]), 10)
    expect(resolveLayerAtFrame(layers()[0], 5).fill).toBe('#808080')
    const restored = deserializeProject(serializeProject(store().project))
    expect(restored.ok && resolveLayerAtFrame(restored.project.scenes[0].layers[0], 10).fill).toBe('#ffffff')
  })
})

describe('custom easing', () => {
  it('matches known cubic-bezier values', () => {
    expect(cubicBezier([0, 0, 1, 1], 0.3)).toBeCloseTo(0.3, 5)
    expect(cubicBezier([0.42, 0, 0.58, 1], 0.5)).toBeCloseTo(0.5, 5)
    expect(cubicBezier([0.25, 0.1, 0.25, 1], 0.5)).toBeCloseTo(0.8024, 3) // CSS "ease"
    expect(Math.max(...[0.5, 0.6, 0.7].map((x) => cubicBezier([0.34, 1.56, 0.64, 1], x)))).toBeGreaterThan(1)
  })

  it('stores, applies and removes a curve', () => {
    const layer = store().addLayer('rectangle', { x: 0, y: 0 })
    store().toggleKeyframe(layer.id, 'x', 0)
    store().editLayers(new Map([[layer.id, { x: 100 }]]), 10)
    const key = () => layers()[0].animation.tracks.x![0]
    const ref = [{ layerId: layer.id, property: 'x' as const, keyframeId: key().id }]
    store().setKeyframesEasing(ref, 'custom', [0.25, 0.1, 0.25, 1])
    expect(sampleTrack(layers()[0].animation.tracks.x, 5)).toBeCloseTo(80.24, 1)
    expect(deserializeProject(serializeProject(store().project)).ok).toBe(true)
    store().setKeyframesEasing(ref, 'linear')
    expect(key().bezier).toBeUndefined()
  })
})

describe('presets', () => {
  it.each(PRESETS.map((preset) => [preset.id, preset.group] as const))('%s ends or starts on the current look and stays in the scene', (id, group) => {
    const layer = id === 'typewriter' ? createLayer('text', { name: 'T', x: 5, y: 5 }) : rect()
    const result = applyPreset(layer, id, context)
    const frames = Object.values(result.animation.tracks).flatMap((track) => track.map((key) => key.frame))
    expect(frames.length).toBeGreaterThan(1)
    expect(Math.min(...frames)).toBe(10)
    const settled = { ...resolveLayerAtFrame(result, group === 'out' ? 10 : Math.max(...frames)), animation: layer.animation }
    expect(settled).toEqual(id === 'spin' ? { ...layer, rotation: 360 } : layer)
  })

  it('fits near the end of the scene and in very short scenes', () => {
    for (const [frame, durationFrames] of [[149, 150], [0, 2], [0, 1]]) {
      for (const { id } of PRESETS) {
        const tracks = applyPreset(rect(), id, { ...context, frame, durationFrames }).animation.tracks
        for (const key of Object.values(tracks).flat()) {
          expect(key.frame).toBeGreaterThanOrEqual(0)
          expect(key.frame).toBeLessThan(durationFrames)
        }
      }
    }
  })

  it('is one undo step', () => {
    const layer = store().addLayer('circle', { x: 0, y: 0 })
    store().applyPreset([layer.id], 'pop', 0)
    store().undo()
    expect(layers()[0].animation.tracks).toEqual({})
  })
})

describe('Lottie export of the new features', () => {
  it('keeps the centre anchor, colour keys and custom curves', () => {
    const project = createProject()
    let layer = upsertKeyframe(upsertKeyframe(rect(), 'rotation', 0, 0, 'custom', [0.1, 0.2, 0.3, 1.4]), 'rotation', 20, 90)
    layer = upsertKeyframe(upsertKeyframe(layer, 'fill', 0, colorToNumber('#ff0000')), 'fill', 20, colorToNumber('#0000ff'))
    project.scenes[0].layers = [layer]
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- walking arbitrary Lottie JSON
    const exported = (projectToLottie(project).json as any).layers[0]
    expect(exported.ks.a).toEqual({ a: 0, k: [100, 40, 0] })
    expect(exported.ks.r.k[0].o).toEqual({ x: [0.1], y: [0.2] })
    expect(exported.ks.r.k[0].i).toEqual({ x: [0.3], y: [1.4] })
    const fill = exported.shapes[0].it.find((item: { ty: string }) => item.ty === 'fl')
    expect(fill.c.k.map((key: { s: number[] }) => key.s)).toEqual([[1, 0, 0, 1], [0, 0, 1, 1]])
  })
})
