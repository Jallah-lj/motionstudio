import { describe, expect, it } from 'vitest'
import { applyLayerPatch } from '../../src/engine/layer-operations'
import { createLayer, createProject } from '../../src/engine/project-factory'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import { solid, words } from '../../src/engine/pro/parts'
import { resizeProject } from '../../src/engine/resize'
import type { Layer, LayerSolid } from '../../src/engine/types'
import { LIMITS } from '../../src/engine/types'
import { projectToLottie } from '../../src/export/lottie-export'
import { effectsAt } from '../../src/render/layer-effects'

const GOLD: LayerSolid = { depth: 60, edge: 8, material: 'gold', light: 30, floor: 40 }
const withLayer = (layer: Layer) => {
  const project = createProject({ width: 1080, height: 1920 })
  project.scenes[0].layers = [layer]
  return project
}

describe('solid objects', () => {
  it('are saved with the project', () => {
    const project = withLayer({ ...createLayer('text', { name: 'Title', x: 0, y: 0 }), solid: GOLD } as Layer)
    const result = deserializeProject(serializeProject(project))
    expect(result.ok && result.project.scenes[0].layers[0].solid).toEqual(GOLD)
  })

  it('leave projects without them as they were', () => {
    const layer = createLayer('rectangle', { name: 'Box', x: 0, y: 0 })
    const result = deserializeProject(serializeProject(withLayer(layer)))
    expect(result.ok && 'solid' in result.project.scenes[0].layers[0]).toBe(false)
    expect(effectsAt(layer, layer, 0, 100, { width: 100, height: 100 })).toBeNull()
  })

  it('keep to sensible values, and can be taken away', () => {
    const layer = createLayer('rectangle', { name: 'Box', x: 0, y: 0 })
    const changed = applyLayerPatch(layer, { solid: { depth: 99_999, edge: -4, material: 'jelly' as never, light: 999, floor: Number.NaN } })
    expect(changed.solid).toEqual({ depth: LIMITS.maxSolidDepth, edge: 0, material: 'matte', light: 180, floor: 0 })
    expect(applyLayerPatch(changed, { solid: undefined }).solid).toBeUndefined()
  })

  it('are drawn as solid even when they face the viewer', () => {
    const layer = words('Title', 0, 0, 500, 100, 'Hi', solid('chrome', 40))
    expect(effectsAt(layer, layer, 0, 100, { width: 1000, height: 1000 })).toMatchObject({ solid: { material: 'chrome', depth: 40 }, tilt: { x: 0, y: 0 } })
  })

  it('stay in proportion in another size', () => {
    const project = withLayer(words('Title', 0, 0, 1080, 200, 'Hi', solid('gold', 60, 8)))
    const [layer] = resizeProject(project, { id: 'small', name: 'Small', width: 540, height: 960 } as never, 'fill' as never).scenes[0].layers
    const share = layer.solid!.depth / 60
    expect(share).toBeLessThan(0.6)
    expect(layer.solid!.edge).toBeCloseTo(8 * share)
  })

  it('are announced as flat in Lottie files', () => {
    const { warnings } = projectToLottie(withLayer(words('Title', 0, 0, 500, 100, 'Hi', solid('gold', 40))))
    expect(warnings.join()).toContain('3D objects are flat')
  })
})
