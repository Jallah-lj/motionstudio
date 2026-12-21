import { beforeEach, describe, expect, it } from 'vitest'
import { resolveLayerAtFrame, upsertKeyframe } from '../../src/engine/animation'
import {
  applyAnimatedPatch,
  listKeyframes,
  moveKeyframesInLayer,
  removeKeyframesFromLayer,
  setKeyframesEasingInLayer,
  toggleKeyframe,
} from '../../src/engine/keyframe-operations'
import { createLayer } from '../../src/engine/project-factory'
import type { Layer } from '../../src/engine/types'
import { selectLayers, useProjectStore } from '../../src/stores/project-store'
import { useSelectionStore } from '../../src/stores/selection-store'
import { resetStores } from './helpers'

const rect = (): Layer => createLayer('rectangle', { name: 'R', x: 0, y: 0 })

describe('keyframe operations', () => {
  it('edits static values when a property is not animated', () => {
    const layer = applyAnimatedPatch(rect(), { x: 50 }, 10)
    expect(layer.x).toBe(50)
    expect(layer.animation.tracks.x).toBeUndefined()
  })

  it('auto-keys animated properties at the given frame and leaves others static', () => {
    let layer = upsertKeyframe(rect(), 'x', 0, 0)
    layer = applyAnimatedPatch(layer, { x: 300, fill: '#112233' }, 30)
    expect(layer.animation.tracks.x?.map((key) => [key.frame, key.value])).toEqual([
      [0, 0],
      [30, 300],
    ])
    expect(layer.fill).toBe('#112233')
    expect(resolveLayerAtFrame(layer, 15).x).toBe(150)
  })

  it('keeps unwrapped rotation in keyframes so full spins interpolate', () => {
    let layer = upsertKeyframe(rect(), 'rotation', 0, 0)
    layer = applyAnimatedPatch(layer, { rotation: 360 }, 20)
    expect(resolveLayerAtFrame(layer, 10).rotation).toBe(180)
  })

  it('toggles a keyframe on and off at a frame', () => {
    const base = { ...rect(), opacity: 0.5 }
    const keyed = toggleKeyframe(base, 'opacity', 12)
    expect(keyed.animation.tracks.opacity).toEqual([expect.objectContaining({ frame: 12, value: 0.5 })])
    const unkeyed = toggleKeyframe(keyed, 'opacity', 12)
    expect(unkeyed.animation.tracks.opacity).toBeUndefined()
    expect(unkeyed.opacity).toBe(0.5)
  })

  it('preserves the visible value when the last keyframe is removed', () => {
    let layer = upsertKeyframe(rect(), 'x', 0, 100)
    layer = upsertKeyframe(layer, 'x', 10, 200)
    const refs = listKeyframes(layer).map(({ property, keyframeId }) => ({ property, keyframeId }))
    const cleared = removeKeyframesFromLayer(layer, refs, 5)
    expect(cleared.animation.tracks.x).toBeUndefined()
    expect(cleared.x).toBe(150)
  })

  it('moves keyframes in time, clamping and replacing collisions', () => {
    let layer = upsertKeyframe(rect(), 'x', 0, 0)
    layer = upsertKeyframe(layer, 'x', 10, 10)
    layer = upsertKeyframe(layer, 'x', 20, 20)
    const first = layer.animation.tracks.x![0]
    const moved = moveKeyframesInLayer(layer, [{ property: 'x', keyframeId: first.id }], 10, 100)
    expect(moved.animation.tracks.x?.map((key) => [key.frame, key.value])).toEqual([
      [10, 0],
      [20, 20],
    ])
    const clamped = moveKeyframesInLayer(layer, [{ property: 'x', keyframeId: first.id }], -50, 100)
    expect(clamped).not.toBe(layer)
    expect(clamped.animation.tracks.x?.[0].frame).toBe(0)
    expect(moveKeyframesInLayer(layer, [], 5, 100)).toBe(layer)
  })

  it('sets easing on selected keyframes only', () => {
    let layer = upsertKeyframe(rect(), 'y', 0, 0)
    layer = upsertKeyframe(layer, 'y', 10, 10)
    const target = layer.animation.tracks.y![0]
    const eased = setKeyframesEasingInLayer(layer, [{ property: 'y', keyframeId: target.id }], 'easeOut')
    expect(eased.animation.tracks.y?.map((key) => key.easing)).toEqual(['easeOut', 'linear'])
    expect(setKeyframesEasingInLayer(eased, [{ property: 'y', keyframeId: target.id }], 'easeOut')).toBe(eased)
  })
})

describe('keyframe store actions', () => {
  beforeEach(() => resetStores())
  const store = () => useProjectStore.getState()
  const first = () => selectLayers(store())[0]

  it('animates a layer end-to-end through the store with undo', () => {
    const layer = store().addLayer('circle', { x: 0, y: 0 })
    store().toggleKeyframe(layer.id, 'x', 0)
    store().editLayers(new Map([[layer.id, { x: 500 }]]), 60)
    expect(resolveLayerAtFrame(first(), 30).x).toBe(250)
    const refs = listKeyframes(first())
    store().setKeyframesEasing(refs, 'hold')
    expect(resolveLayerAtFrame(first(), 30).x).toBe(0)
    store().moveKeyframes(refs.filter((ref) => ref.frame === 60), 30)
    expect(listKeyframes(first()).map((ref) => ref.frame)).toEqual([0, 90])
    store().removeKeyframes(listKeyframes(first()), 0)
    expect(listKeyframes(first())).toHaveLength(0)
    store().undo()
    expect(listKeyframes(first())).toHaveLength(2)
  })

  it('clamps moved keyframes to the scene duration', () => {
    const layer = store().addLayer('circle', { x: 0, y: 0 })
    store().toggleKeyframe(layer.id, 'opacity', 140)
    store().moveKeyframes(listKeyframes(first()), 500)
    expect(listKeyframes(first())[0].frame).toBe(149)
  })

  it('selects keyframes and toggles them additively', () => {
    const a = { layerId: 'l', property: 'x' as const, keyframeId: 'a' }
    const b = { layerId: 'l', property: 'x' as const, keyframeId: 'b' }
    const selection = () => useSelectionStore.getState()
    selection().selectKeyframes([a])
    selection().selectKeyframes([b], { additive: true })
    expect(selection().selectedKeyframes).toEqual([a, b])
    selection().selectKeyframes([a], { additive: true })
    expect(selection().selectedKeyframes).toEqual([b])
    selection().pruneKeyframes(() => false)
    expect(selection().selectedKeyframes).toEqual([])
  })
})
