import { describe, expect, it } from 'vitest'
import { upsertKeyframe } from '../../src/engine/animation'
import { createLayer, createProject } from '../../src/engine/project-factory'
import type { Layer, Project } from '../../src/engine/types'
import { matchRoute } from '../../src/app/routes'
import { outputFrameCount, timelineFrameAt } from '../../src/export/export-types'
import { projectToLottie } from '../../src/export/lottie-export'
import { effectiveScale } from '../../src/export/video-export'

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

function withLayers(layers: Layer[], extra: Partial<Project> = {}): Project {
  const project = createProject({ name: 'Lottie test' })
  return { ...project, ...extra, scenes: [{ ...project.scenes[0], layers: layers.map((layer, zIndex) => ({ ...layer, zIndex })) }] }
}

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any -- inspecting free-form Lottie JSON

describe('routes', () => {
  it('matches the editor, share viewer and unknown paths', () => {
    expect(matchRoute('/')).toEqual({ id: 'editor' })
    expect(matchRoute('/editor/')).toEqual({ id: 'editor' })
    expect(matchRoute('/share/AbCdEfGhIjKlMnOpQrStUv')).toEqual({ id: 'share', shareId: 'AbCdEfGhIjKlMnOpQrStUv' })
    expect(matchRoute('/share/short')).toEqual({ id: 'not-found' })
    expect(matchRoute('/share/../../x')).toEqual({ id: 'not-found' })
  })
})

describe('video export timing', () => {
  it('samples the timeline at the output frame rate', () => {
    expect(outputFrameCount(150, 30, 30)).toBe(150)
    expect(outputFrameCount(150, 30, 15)).toBe(75)
    expect(outputFrameCount(150, 30, 20)).toBe(100)
    expect(timelineFrameAt(10, 30, 15)).toBe(20)
    expect(timelineFrameAt(1, 30, 20)).toBe(1.5)
  })

  it('caps GIF size but not MP4', () => {
    const big = { width: 3840, height: 2160 }
    expect(effectiveScale(big, { format: 'gif', fps: 15, scale: 1 })).toBeCloseTo(1280 / 3840)
    expect(effectiveScale(big, { format: 'mp4', fps: 30, scale: 1 })).toBe(1)
    expect(effectiveScale({ width: 1280, height: 720 }, { format: 'gif', fps: 15, scale: 0.5 })).toBe(0.5)
  })
})

describe('lottie export', () => {
  it('writes the document header, a background and layers top-first', () => {
    const bottom = createLayer('rectangle', { name: 'Bottom', x: 0, y: 0 })
    const top = createLayer('circle', { name: 'Top', x: 0, y: 0 })
    const { json } = projectToLottie(withLayers([bottom, top]))
    const doc = json as Json
    expect(doc).toMatchObject({ v: '5.7.4', fr: 30, ip: 0, op: 150, w: 1280, h: 720, nm: 'Lottie test' })
    expect(doc.layers.map((layer: Json) => layer.nm)).toEqual(['Top', 'Bottom', 'Background'])
    expect(doc.layers.at(-1)).toMatchObject({ ty: 1, sc: '#ffffff', sw: 1280, sh: 720 })
    expect(doc.layers.map((layer: Json) => layer.ind)).toEqual([1, 2, 3])
  })

  it('maps shapes, colours and static transforms', () => {
    const rect = { ...createLayer('rectangle', { name: 'L', x: 0, y: 0 }), x: 100, y: 50, width: 200, height: 80, rotation: 15, opacity: 0.5, fill: '#ff8000', cornerRadius: 12 } as Layer
    const layer = (projectToLottie(withLayers([rect])).json as Json).layers[0]
    expect(layer.ty).toBe(4)
    expect(layer.ks.p).toEqual({ s: true, x: { a: 0, k: 200 }, y: { a: 0, k: 90 } }) // centre of the box
    expect(layer.ks.r).toEqual({ a: 0, k: 15 })
    expect(layer.ks.o).toEqual({ a: 0, k: 50 })
    const [shape, fill] = layer.shapes[0].it
    expect(shape).toMatchObject({ ty: 'rc', s: { a: 0, k: [200, 80] }, p: { a: 0, k: [100, 40] }, r: { a: 0, k: 12 } })
    expect(fill.c.k).toEqual([1, 0.502, 0, 1])
  })

  it('converts keyframes with easing, hold keys and opacity scaling', () => {
    let rect = { ...createLayer('rectangle', { name: 'L', x: 0, y: 0 }), x: 0 } as Layer
    rect = upsertKeyframe(rect, 'x', 0, 0, 'easeOut')
    rect = upsertKeyframe(rect, 'x', 30, 300, 'hold')
    rect = upsertKeyframe(rect, 'x', 60, 100)
    rect = upsertKeyframe(rect, 'opacity', 10, 0.25)
    rect = upsertKeyframe(rect, 'opacity', 20, 1)
    const layer = (projectToLottie(withLayers([rect])).json as Json).layers[0]
    expect(layer.ks.p.x).toEqual({
      a: 1,
      k: [
        { t: 0, s: [0], o: { x: [0.33], y: [1] }, i: { x: [0.68], y: [1] } },
        { t: 30, s: [300], h: 1 },
        { t: 60, s: [100] },
      ],
    })
    expect(layer.ks.o.k.map((key: Json) => key.s[0])).toEqual([25, 100])
  })

  it('animates size and keeps the shape anchored at its top-left', () => {
    let ellipse = { ...createLayer('circle', { name: 'L', x: 0, y: 0 }), width: 100, height: 100 } as Layer
    ellipse = upsertKeyframe(ellipse, 'width', 0, 100)
    ellipse = upsertKeyframe(ellipse, 'width', 20, 300)
    const shape = (projectToLottie(withLayers([ellipse])).json as Json).layers[0].shapes[0].it[0]
    expect(shape.s.k.map((key: Json) => key.s)).toEqual([[100, 100], [300, 100]])
    expect(shape.p.k.map((key: Json) => key.s)).toEqual([[50, 50], [150, 50]])
  })

  it('bakes width and height when their keyframes do not line up', () => {
    let rect = createLayer('rectangle', { name: 'L', x: 0, y: 0 }) as Layer
    rect = upsertKeyframe(rect, 'width', 0, 100)
    rect = upsertKeyframe(rect, 'width', 4, 140)
    rect = upsertKeyframe(rect, 'height', 2, 50)
    rect = upsertKeyframe(rect, 'height', 4, 90, 'easeIn')
    const size = (projectToLottie(withLayers([rect])).json as Json).layers[0].shapes[0].it[0].s
    expect(size.k.map((key: Json) => key.t)).toEqual([0, 1, 2, 3, 4])
    expect(size.k.map((key: Json) => key.s)).toEqual([[100, 50], [110, 50], [120, 50], [130, 70], [140, 90]])
  })

  it('embeds images and converts their size to scale', () => {
    const asset = { id: 'img1', name: 'Logo', mimeType: 'image/png' as const, width: 200, height: 100, dataUrl: PNG }
    const image = { ...createLayer('rectangle', { name: 'L', x: 0, y: 0 }), type: 'image', assetId: 'img1', width: 100, height: 100 } as unknown as Layer
    const doc = projectToLottie(withLayers([image], { assets: [asset] })).json as Json
    expect(doc.assets).toEqual([{ id: 'img1', w: 200, h: 100, u: '', p: PNG, e: 1 }])
    expect(doc.layers[0]).toMatchObject({ ty: 2, refId: 'img1' })
    expect(doc.layers[0].ks.s).toEqual({ a: 0, k: [50, 100, 100] })
  })

  it('exports text with its font and warns about player fonts', () => {
    const text = { ...createLayer('text', { name: 'L', x: 0, y: 0 }), text: 'Hello\nworld', fontSize: 40, align: 'center', fontStyle: 'bold' } as Layer
    const { json, warnings } = projectToLottie(withLayers([text]))
    const doc = json as Json
    expect(doc.fonts.list[0]).toMatchObject({ fStyle: 'Bold' })
    const style = doc.layers[0].t.d.k[0].s
    expect(style).toMatchObject({ s: 40, t: 'Hello\rworld', j: 2, lh: 48 })
    expect(warnings.join(' ')).toMatch(/fonts/)
  })
})
