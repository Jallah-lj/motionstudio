import { beforeEach, describe, expect, it } from 'vitest'
import { resolveLayerAtFrame, upsertKeyframe } from '../../src/engine/animation'
import { withPivot } from '../../src/engine/geometry'
import { applyPreset } from '../../src/engine/presets'
import { createLayer, createProject } from '../../src/engine/project-factory'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import { createSticker, createStyledText, STICKERS, TEXT_STYLES } from '../../src/engine/text-styles'
import { createTransition, TRANSITIONS } from '../../src/engine/transitions'
import type { Layer, TextLayer } from '../../src/engine/types'
import { outputSize } from '../../src/export/video-export'
import { projectToLottie } from '../../src/export/lottie-export'
import { revealedText } from '../../src/render/layer-shapes'
import { selectLayers, useProjectStore } from '../../src/stores/project-store'
import { resetStores } from './helpers'

const store = () => useProjectStore.getState()
const layers = () => selectLayers(store())
const canvas = { width: 1280, height: 720 }

beforeEach(resetStores)

describe('format v4', () => {
  it('opens v3 projects unchanged in appearance', () => {
    const project = createProject()
    project.scenes[0].layers = [createLayer('circle', { name: 'C', x: 1, y: 2 })]
    const v3 = JSON.parse(serializeProject(project))
    v3.schemaVersion = 3
    delete v3.audioAssets
    delete v3.scenes[0].audio
    for (const key of ['scale', 'reveal', 'strokeColor', 'strokeWidth', 'shadow', 'inFrame', 'outFrame']) delete v3.scenes[0].layers[0][key]
    const result = deserializeProject(JSON.stringify(v3))
    expect(result.ok && result.project).toEqual(project)
  })
})

describe('time on screen', () => {
  it('hides a layer outside its range', () => {
    const layer = { ...createLayer('circle', { name: 'C', x: 0, y: 0 }), inFrame: 10, outFrame: 20 }
    expect([9, 10, 19, 20].map((frame) => resolveLayerAtFrame(layer, frame).visible)).toEqual([false, true, true, false])
    expect(resolveLayerAtFrame({ ...layer, visible: false }, 15).visible).toBe(false)
  })

  it('splits a layer so exactly one half shows at every frame', () => {
    const a = store().addLayer('rectangle', { x: 0, y: 0 })
    store().addLayer('circle', { x: 0, y: 0 })
    const [half] = store().splitLayers([a.id], 50)
    expect(layers().map((layer) => [layer.type, layer.zIndex])).toEqual([['rectangle', 0], ['rectangle', 1], ['circle', 2]])
    for (const frame of [0, 49, 50, 149]) {
      const shown = layers().filter((layer) => layer.type === 'rectangle' && resolveLayerAtFrame(layer, frame).visible)
      expect(shown.map((layer) => layer.id)).toEqual([frame < 50 ? a.id : half])
    }
    expect(store().splitLayers([a.id], 80)).toEqual([])
    store().undo()
    expect(layers()).toHaveLength(2)
  })

  it('always leaves at least one frame', () => {
    const { id } = store().addLayer('circle', { x: 0, y: 0 })
    store().updateLayer(id, { inFrame: 30 })
    store().updateLayer(id, { outFrame: 5 })
    expect(layers()[0]).toMatchObject({ inFrame: 30, outFrame: 31 })
  })
})

describe('transitions', () => {
  /** Whether the visible shapes cover every probed canvas point at `frame`. */
  function covered(shapes: Layer[], frame: number): boolean {
    const shown = shapes.map((layer) => resolveLayerAtFrame(layer, frame)).filter((layer) => layer.visible && layer.opacity === 1)
    for (let px = 0; px <= 20; px += 1) {
      for (let py = 0; py <= 20; py += 1) {
        const [x, y] = [(px / 20) * 1280, (py / 20) * 720]
        const hit = shown.some((layer) =>
          layer.type === 'circle'
            ? Math.hypot(x - layer.x - layer.width / 2, y - layer.y - layer.height / 2) <= (layer.width / 2) * layer.scale
            : x >= layer.x && x <= layer.x + layer.width && y >= layer.y && y <= layer.y + layer.height,
        )
        if (!hit) return false
      }
    }
    return true
  }

  it.each(TRANSITIONS.map((transition) => transition.id))('%s covers the canvas at the playhead only', (id) => {
    for (const frame of [0, 60, 149]) {
      const shapes = createTransition(id, { frame, fps: 30, durationFrames: 150, ...canvas })
      expect(covered(shapes, frame)).toBe(true)
      for (const far of [frame - 20, frame + 20].filter((other) => other >= 0 && other < 150)) {
        expect(shapes.every((shape) => !resolveLayerAtFrame(shape, far).visible)).toBe(true)
      }
      const project = createProject()
      project.scenes[0].layers = shapes
      expect(deserializeProject(serializeProject(project)).ok).toBe(true)
    }
  })
})

describe('text', () => {
  const text = (patch: Partial<TextLayer> = {}) => ({ ...createLayer('text', { name: 'T', x: 0, y: 0 }), ...patch }) as TextLayer

  it('types whole characters', () => {
    const layer = text({ text: 'Hi 👍🎉' })
    expect([0, 0.2, 0.8, 1].map((reveal) => revealedText({ ...layer, reveal }))).toEqual(['', 'H', 'Hi 👍', 'Hi 👍🎉'])
    const typed = applyPreset(layer, 'typewriter', { frame: 0, fps: 30, durationFrames: 150, canvasWidth: 1280, canvasHeight: 720 })
    expect(revealedText(resolveLayerAtFrame(typed, 0))).toBe('')
    expect(revealedText(resolveLayerAtFrame(typed, 149))).toBe(layer.text)
  })

  it('styles and stickers are valid layers', () => {
    const project = createProject()
    project.scenes[0].layers = [...TEXT_STYLES.map((style) => createStyledText(style, canvas)), ...STICKERS.map((emoji) => createSticker(emoji, canvas))]
    const result = deserializeProject(serializeProject(project))
    expect(result.ok || result.error).toBe(true)
  })
})

describe('scale', () => {
  it('stays put when the rotation point changes', () => {
    const corner = { ...createLayer('rectangle', { name: 'R', x: 100, y: 50, width: 200, height: 80 }), pivot: 'topLeft' as const, rotation: 30, scale: 2 }
    const centre = (layer: Layer) => {
      if (layer.pivot === 'center') return [layer.x + layer.width / 2, layer.y + layer.height / 2]
      const r = (layer.rotation * Math.PI) / 180
      const [w, h] = [(layer.width / 2) * layer.scale, (layer.height / 2) * layer.scale]
      return [layer.x + w * Math.cos(r) - h * Math.sin(r), layer.y + w * Math.sin(r) + h * Math.cos(r)]
    }
    const [x, y] = centre(withPivot(corner, 'center', 0))
    expect(x).toBeCloseTo(centre(corner)[0])
    expect(y).toBeCloseTo(centre(corner)[1])
  })
})

describe('export', () => {
  it('offers exact standard sizes', () => {
    expect(outputSize({ width: 1280, height: 720 }, 7680 / 1280)).toEqual({ width: 7680, height: 4320 })
    expect(outputSize({ width: 1080, height: 1920 }, 7680 / 1920)).toEqual({ width: 4320, height: 7680 })
  })

  it('writes scale, timing, outlines and typing to Lottie', () => {
    const project = createProject()
    let box = { ...createLayer('rectangle', { name: 'R', x: 0, y: 0 }), strokeWidth: 3, inFrame: 5, outFrame: 60 } as Layer
    box = upsertKeyframe(upsertKeyframe(box, 'scale', 0, 0.5), 'scale', 30, 1)
    let words = { ...createLayer('text', { name: 'T', x: 0, y: 0 }), text: 'abc', zIndex: 1 } as Layer
    words = upsertKeyframe(upsertKeyframe(words, 'reveal', 0, 0), 'reveal', 30, 1)
    project.scenes[0].layers = [box, words]
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- walking arbitrary Lottie JSON
    const [typed, shape] = (projectToLottie(project).json as any).layers
    expect(typed.t.d.k.map((key: { s: { t: string } }) => key.s.t)).toEqual(['', 'a', 'ab', 'abc'])
    expect(shape).toMatchObject({ ip: 5, op: 60 })
    expect(shape.ks.s.k.map((key: { s: number[] }) => key.s)).toEqual([[50, 50, 100], [100, 100, 100]])
    expect(shape.shapes[0].it.find((item: { ty: string }) => item.ty === 'st').w.k).toBe(3)
  })
})
