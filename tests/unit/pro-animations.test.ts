import { describe, expect, it } from 'vitest'
import { resolveLayerAtFrame } from '../../src/engine/animation'
import { applyProAnimation, ANIMATION_CATEGORIES, animationSupports, PRO_ANIMATIONS, proAnimation } from '../../src/engine/pro-animations'
import { createLayer, createProject } from '../../src/engine/project-factory'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import type { Layer } from '../../src/engine/types'

const timing = { frame: 60, fps: 60, durationFrames: 300, canvasWidth: 1080, canvasHeight: 1920 }
const layer = (type: 'rectangle' | 'text' = 'rectangle', more = {}): Layer => ({ ...createLayer(type, { name: 'L', x: 200, y: 300, width: 400, height: 200 }), rotation: 12, opacity: 0.8, scale: 1.1, ...more }) as Layer
const look = (item: Layer, frame: number) => {
  const { x, y, rotation, opacity, scale, tiltX = 0, tiltY = 0 } = resolveLayerAtFrame(item, frame)
  return { x, y, rotation, opacity, scale, tiltX, tiltY }
}
const same = (a: ReturnType<typeof look>, b: ReturnType<typeof look>) => {
  for (const key of Object.keys(a) as (keyof typeof a)[]) expect(((a[key] - b[key]) % 360) + 0, key).toBeCloseTo(0, 4)
}

describe('pro animations', () => {
  it('has more than sixty, with their own ids and names, in every category', () => {
    expect(PRO_ANIMATIONS.length).toBeGreaterThanOrEqual(60)
    expect(new Set(PRO_ANIMATIONS.map(({ id }) => id)).size).toBe(PRO_ANIMATIONS.length)
    expect(new Set(PRO_ANIMATIONS.map(({ label }) => label)).size).toBe(PRO_ANIMATIONS.length)
    for (const { id } of ANIMATION_CATEGORIES) expect(PRO_ANIMATIONS.filter(({ category }) => category === id).length).toBeGreaterThanOrEqual(8)
  })

  it.each(PRO_ANIMATIONS.map((item) => [item.id, item] as const))('%s can be saved, stays in the scene and keeps the look', (_, item) => {
    for (const change of [{}, { inFrame: 40, outFrame: 220 }, { inFrame: 100, outFrame: 104 }, { inFrame: 299 }]) {
      const source = layer(item.words ? 'text' : 'rectangle', change)
      const result = applyProAnimation(source, item, timing)
      const project = createProject()
      project.scenes[0] = { ...project.scenes[0], durationFrames: 300, layers: [result] }
      expect(deserializeProject(serializeProject(project)).ok).toBe(true)
      const keys = Object.values(result.animation.tracks).flat()
      for (const key of keys) {
        expect(key.frame).toBeGreaterThanOrEqual(source.inFrame)
        expect(key.frame).toBeLessThan(source.outFrame ?? 300)
      }
      if (Object.keys(change).length > 1 && source.outFrame! - source.inFrame < 10) continue
      if (item.place === 'start') same(look(result, 210), look(source, 210))
      if (item.place === 'end') same(look(result, source.inFrame), look(source, 0))
      if (item.place === 'playhead' && change.inFrame !== 299) same(look(result, 200), look(source, 200))
    }
  })

  it('replaces an entrance by the next one, and keeps the exit', () => {
    let item = applyProAnimation(layer(), proAnimation('card-throw')!, timing)
    item = applyProAnimation(item, proAnimation('spin-out')!, timing)
    item = applyProAnimation(item, proAnimation('whip-in')!, timing)
    expect(look(item, 10).tiltY).toBe(0)
    expect(look(item, 10).rotation).toBeCloseTo(12)
    expect(look(item, 0).x).toBeLessThan(-800)
    same(look(item, 150), look(layer(), 0))
    expect(look(item, 299).scale).toBeLessThan(0.02)
  })

  it('goes on between the entrance and the exit', () => {
    let item = applyProAnimation(layer(), proAnimation('soft-rise')!, timing)
    item = applyProAnimation(item, proAnimation('fly-up')!, timing)
    item = applyProAnimation(item, proAnimation('hover')!, timing)
    expect(look(item, 0).opacity).toBe(0)
    expect(look(item, 0).y).toBeGreaterThan(400)
    expect(look(item, 299).y).toBeLessThan(-1500)
    expect(look(item, 160).y).not.toBeCloseTo(300, 0)
  })

  it('keeps turning the same way', () => {
    const wheel = applyProAnimation(layer('rectangle', { outFrame: null }), { ...proAnimation('wheel')!, seconds: 1 }, timing)
    const turns = [30, 90, 150, 210, 290].map((frame) => look(wheel, frame).rotation)
    expect(turns).toEqual([...turns].sort((a, b) => a - b))
    expect(turns.at(-1)! - turns[0]).toBeGreaterThan(1000)
  })

  it('leaves a mask that somebody made, and captions, as they are', () => {
    const masked = layer('rectangle', { mask: { shape: 'star', x: 0.5, y: 0.5, width: 1, height: 1, rotation: 0, feather: 0, round: 0, invert: false } })
    expect(applyProAnimation(masked, proAnimation('wipe-in')!, timing)).toBe(masked)
    expect(animationSupports(layer(), proAnimation('words-rise')!)).toBe(false)
    expect(animationSupports(layer('text', { captions: [] }), proAnimation('words-rise')!)).toBe(false)
  })
})
