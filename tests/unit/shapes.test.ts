import { describe, expect, it } from 'vitest'
import { createProject } from '../../src/engine/project-factory'
import { layerSchema } from '../../src/engine/project-schema'
import { SHAPES, shapePath, shapeVertices } from '../../src/engine/shapes'
import { SHAPE_IDS } from '../../src/engine/types'
import type { OutlineLayer } from '../../src/engine/types'
import { projectToLottie } from '../../src/export/lottie-export'

const canvas = { width: 1080, height: 1920 }

describe('shapes', () => {
  it('offers every outline once', () => {
    const ids = SHAPES.map(({ id }) => id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of SHAPE_IDS) expect(ids).toContain(id)
  })

  it.each(SHAPE_IDS)('%s fills its box exactly', (id) => {
    const points = shapeVertices(id, 200, 100)
    const xs: number[] = []
    const ys: number[] = []
    points.forEach((from, index) => {
      const to = points[(index + 1) % points.length]
      for (let t = 0; t <= 1; t += 1 / 64) {
        const at = (axis: 0 | 1) => (1 - t) ** 3 * from.v[axis] + 3 * (1 - t) ** 2 * t * (from.v[axis] + from.o[axis]) + 3 * (1 - t) * t * t * (to.v[axis] + to.i[axis]) + t ** 3 * to.v[axis]
        xs.push(at(0))
        ys.push(at(1))
      }
    })
    expect(Math.min(...xs)).toBeCloseTo(0, 0)
    expect(Math.max(...xs)).toBeCloseTo(200, 0)
    expect(Math.min(...ys)).toBeCloseTo(0, 0)
    expect(Math.max(...ys)).toBeCloseTo(100, 0)
    expect(shapePath(id, 200, 100)).toMatch(/^M[-\d. LC]+Z$/)
  })

  it('adds valid layers in the middle of the canvas', () => {
    for (const { create, label } of SHAPES) {
      const layer = create(canvas)
      expect(layerSchema.safeParse(layer).success, label).toBe(true)
      expect(Math.abs(layer.x + layer.width / 2 - 540), label).toBeLessThanOrEqual(1)
      expect(Math.abs(layer.y + layer.height / 2 - 960), label).toBeLessThanOrEqual(1)
      expect(layer.width, label).toBeLessThanOrEqual(1080)
    }
  })

  it('refuses a shape it does not know', () => {
    const layer = SHAPES.find(({ id }) => id === 'heart')!.create(canvas)
    expect(layerSchema.safeParse({ ...layer, shape: 'M0 0L10 10Z' }).success).toBe(false)
  })

  it('exports outlines to Lottie, also while the size changes', () => {
    const heart = SHAPES.find(({ id }) => id === 'heart')!.create(canvas) as OutlineLayer
    const key = (frame: number, value: number) => ({ id: `k${frame}`, frame, value, easing: 'easeInOut' as const })
    const project = createProject({ name: 'Shapes' })
    const withLayer = (layer: OutlineLayer) => ({ ...project, scenes: [{ ...project.scenes[0], layers: [layer] }] })
    const outline = (layer: OutlineLayer) => {
      const { json, warnings } = projectToLottie(withLayer(layer))
      expect(warnings).toEqual([])
      return (json as { layers: { shapes: { it: { ty: string; ks: { a: number; k: unknown } }[] }[] }[] }).layers[0].shapes[0].it[0]
    }
    expect(outline(heart)).toMatchObject({ ty: 'sh', ks: { a: 0, k: { c: true, v: shapeVertices('heart', heart.width, heart.height).map(({ v }) => v) } } })
    const growing = outline({ ...heart, animation: { tracks: { width: [key(0, 100), key(30, 200)] } } })
    expect(growing.ks.a).toBe(1)
    expect(growing.ks.k).toMatchObject([{ t: 0, s: [{ c: true }], o: { x: expect.any(Number), y: expect.any(Number) } }, { t: 30, s: [{ c: true }] }])
  })
})
