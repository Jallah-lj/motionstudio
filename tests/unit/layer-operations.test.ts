import { describe, expect, it } from 'vitest'
import {
  addLayer,
  applyLayerPatch,
  moveLayer,
  moveLayerToIndex,
  nextLayerName,
  normalizeRotation,
  removeLayers,
  updateLayer,
} from '../../src/engine/layer-operations'
import { createLayer } from '../../src/engine/project-factory'
import type { Layer } from '../../src/engine/types'

function buildLayers(count: number): Layer[] {
  let layers: Layer[] = []
  for (let i = 0; i < count; i += 1) layers = addLayer(layers, createLayer('rectangle', { name: `L${i}`, x: 0, y: 0 }))
  return layers
}

const names = (layers: Layer[]) => [...layers].sort((a, b) => a.zIndex - b.zIndex).map((layer) => layer.name)

describe('layer operations', () => {
  it('adds layers on top with dense z-indices', () => {
    const layers = buildLayers(3)
    expect(layers.map((layer) => layer.zIndex)).toEqual([0, 1, 2])
    expect(names(layers)).toEqual(['L0', 'L1', 'L2'])
  })

  it('removes layers immutably and re-normalizes z-order', () => {
    const layers = buildLayers(3)
    const result = removeLayers(layers, [layers[1].id])
    expect(result).toHaveLength(2)
    expect(names(result)).toEqual(['L0', 'L2'])
    expect(result.map((layer) => layer.zIndex)).toEqual([0, 1])
    expect(layers).toHaveLength(3)
  })

  it('updates only the target layer and keeps references of the others', () => {
    const layers = buildLayers(2)
    const result = updateLayer(layers, layers[0].id, { x: 50, fill: '#FF0000' })
    expect(result[0]).toMatchObject({ x: 50, fill: '#ff0000' })
    expect(result[1]).toBe(layers[1])
    expect(layers[0].x).toBe(0)
  })

  it('returns the same array when an update changes nothing', () => {
    const layers = buildLayers(1)
    expect(updateLayer(layers, layers[0].id, { x: 0 })).toBe(layers)
    expect(updateLayer(layers, 'missing', { x: 10 })).toBe(layers)
  })

  it('clamps and validates patch values', () => {
    const layer = createLayer('rectangle', { name: 'R', x: 0, y: 0 })
    const patched = applyLayerPatch(layer, {
      width: -5,
      opacity: 3,
      fill: 'red; background:url(x)',
      name: '   ',
      x: Number.NaN,
      rotation: 270,
    })
    expect(patched.width).toBe(1)
    expect(patched.opacity).toBe(1)
    expect(patched.fill).toBe(layer.fill)
    expect(patched.name).toBe('R')
    expect(patched.x).toBe(0)
    expect(patched.rotation).toBe(-90)
  })

  it('ignores text-only fields on non-text layers', () => {
    const rect = createLayer('rectangle', { name: 'R', x: 0, y: 0 })
    expect(applyLayerPatch(rect, { text: 'hi', fontSize: 99 })).toBe(rect)
    const text = createLayer('text', { name: 'T', x: 0, y: 0 })
    expect(applyLayerPatch(text, { text: 'hi', fontSize: 5000 })).toMatchObject({ text: 'hi', fontSize: 1000 })
  })

  it('reorders layers forward, backward, to front and to back', () => {
    const layers = buildLayers(4)
    const [l0, , , l3] = layers
    expect(names(moveLayer(layers, l0.id, 'forward'))).toEqual(['L1', 'L0', 'L2', 'L3'])
    expect(names(moveLayer(layers, l3.id, 'backward'))).toEqual(['L0', 'L1', 'L3', 'L2'])
    expect(names(moveLayer(layers, l0.id, 'front'))).toEqual(['L1', 'L2', 'L3', 'L0'])
    expect(names(moveLayer(layers, l3.id, 'back'))).toEqual(['L3', 'L0', 'L1', 'L2'])
    expect(moveLayer(layers, l3.id, 'forward')).toBe(layers)
    expect(names(moveLayerToIndex(layers, l3.id, 1))).toEqual(['L0', 'L3', 'L1', 'L2'])
  })

  it('generates sequential default names', () => {
    const layers = buildLayers(0)
    expect(nextLayerName(layers, 'rectangle')).toBe('Rectangle 1')
    const withSome = [createLayer('rectangle', { name: 'Rectangle 4', x: 0, y: 0 }), createLayer('circle', { name: 'Circle 1', x: 0, y: 0 })]
    expect(nextLayerName(withSome, 'rectangle')).toBe('Rectangle 5')
    expect(nextLayerName(withSome, 'text')).toBe('Text 1')
  })

  it('normalizes rotation into (-180, 180]', () => {
    expect(normalizeRotation(0)).toBe(0)
    expect(normalizeRotation(180)).toBe(180)
    expect(normalizeRotation(190)).toBe(-170)
    expect(normalizeRotation(-190)).toBe(170)
    expect(normalizeRotation(720)).toBe(0)
  })
})
