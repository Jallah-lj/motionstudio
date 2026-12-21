import { describe, expect, it } from 'vitest'
import { applyEasing, removeKeyframe, resolveLayerAtFrame, sampleTrack, upsertKeyframe } from '../../src/engine/animation'
import { createLayer } from '../../src/engine/project-factory'
import type { Keyframe } from '../../src/engine/types'

const key = (frame: number, value: number, easing: Keyframe['easing'] = 'linear'): Keyframe => ({ id: `k${frame}`, frame, value, easing })

describe('animation engine', () => {
  it('samples linear tracks with clamping outside the key range', () => {
    const track = [key(10, 0), key(20, 100)]
    expect(sampleTrack(track, 0)).toBe(0)
    expect(sampleTrack(track, 15)).toBe(50)
    expect(sampleTrack(track, 30)).toBe(100)
    expect(sampleTrack([], 5)).toBeUndefined()
  })

  it('supports hold and eased segments, and unsorted input', () => {
    expect(sampleTrack([key(0, 0, 'hold'), key(10, 100)], 9)).toBe(0)
    expect(sampleTrack([key(10, 100), key(0, 0)], 5)).toBe(50)
    expect(applyEasing('easeIn', 0.5)).toBeLessThan(0.5)
    expect(applyEasing('easeOut', 0.5)).toBeGreaterThan(0.5)
    expect(applyEasing('easeInOut', 0.5)).toBeCloseTo(0.5)
  })

  it('returns unanimated layers unchanged (same reference)', () => {
    const layer = createLayer('circle', { name: 'C', x: 0, y: 0 })
    expect(resolveLayerAtFrame(layer, 12)).toBe(layer)
  })

  it('resolves keyframed properties without mutating the source layer', () => {
    let layer = createLayer('rectangle', { name: 'R', x: 0, y: 0 })
    layer = upsertKeyframe(layer, 'x', 0, 0)
    layer = upsertKeyframe(layer, 'x', 30, 300)
    layer = upsertKeyframe(layer, 'opacity', 0, 2)
    const resolved = resolveLayerAtFrame(layer, 15)
    expect(resolved.x).toBe(150)
    expect(resolved.opacity).toBe(1)
    expect(layer.x).toBe(0)
  })

  it('upserts and removes keyframes', () => {
    let layer = createLayer('rectangle', { name: 'R', x: 0, y: 0 })
    layer = upsertKeyframe(layer, 'y', 10, 5)
    layer = upsertKeyframe(layer, 'y', 10, 7)
    expect(layer.animation.tracks.y).toHaveLength(1)
    expect(layer.animation.tracks.y?.[0].value).toBe(7)
    layer = removeKeyframe(layer, 'y', layer.animation.tracks.y![0].id)
    expect(layer.animation.tracks.y).toBeUndefined()
  })
})
