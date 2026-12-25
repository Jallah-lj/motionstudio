import { describe, expect, it } from 'vitest'
import { NO_BLEND, sanitizeBlend } from '../../src/engine/layer-looks'
import { matchColors, measureColors } from '../../src/engine/match-colors'
import { createImageLayer, createProject } from '../../src/engine/project-factory'
import { parseProjectData, serializeProject } from '../../src/engine/project-serializer'
import type { ImageAsset } from '../../src/engine/types'
import { lineAt, markLine } from '../../src/services/cutout/cut-lines'
import type { CutLine } from '../../src/services/cutout/cut-lines'
import type { Point } from '../../src/utils/viewport'

/** Light and dark stripes of one colour. */
const stripes = (r: number, g: number, b: number, contrast = 0.5) =>
  Uint8ClampedArray.from({ length: 4 * 400 }, (_, i) => (i % 4 === 3 ? 255 : [r, g, b][i % 4] * ((i >> 2) % 2 ? 1 : 1 - contrast)))

describe('matching colours', () => {
  const day = stripes(150, 190, 200)

  it('goes toward the light behind, but not all the way', () => {
    const evening = matchColors(day, stripes(150, 70, 40), null)!
    expect(evening.brightness).toBeLessThan(-10)
    expect(evening.warmth).toBeGreaterThan(15)
    expect(evening.warmth).toBeLessThanOrEqual(40)
    expect(matchColors(stripes(150, 70, 40), day, null)!.warmth).toBeLessThan(-15)
  })

  it('leaves a picture alone that matches already', () => {
    expect(matchColors(day, day, null)).toMatchObject({ brightness: 0, contrast: 0, saturation: 0, warmth: 0, tint: 0 })
  })

  it('takes no contrast from a plain colour, and nothing from nothing', () => {
    expect(matchColors(day, stripes(250, 250, 250, 0), null)).toMatchObject({ contrast: 0, saturation: 0 })
    expect(measureColors(new Uint8ClampedArray(400))).toBeNull()
    expect(matchColors(day, new Uint8ClampedArray(400), null)).toBeNull()
  })
})

describe('blending in projects', () => {
  const asset: ImageAsset = { id: 'a', name: 'a', mimeType: 'image/png', width: 10, height: 10, dataUrl: 'data:image/png;base64,iVBORw0KGgo=' }
  const withLayer = (blend: unknown) => {
    const project = createProject()
    const layer = { ...createImageLayer(asset, { name: 'a', x: 0, y: 0 }), blend }
    return { ...project, assets: [asset], scenes: [{ ...project.scenes[0], layers: [layer] }] }
  }
  const open = (project: unknown) => parseProjectData(JSON.parse(serializeProject(project as never)))

  it('is saved, is missing in older projects, and is checked', () => {
    const blend = { side: 'left', amount: 40, color: '#102030', mode: 'screen' }
    const saved = open(withLayer(blend))
    expect(saved.ok && saved.project.scenes[0].layers[0].blend).toEqual(blend)
    const old = open(withLayer(undefined))
    expect(old.ok && old.project.scenes[0].layers[0].blend).toBeNull()
    expect(open(withLayer({ ...blend, mode: 'url(evil)' })).ok).toBe(false)
  })

  it('is nothing when it changes nothing', () => {
    expect(sanitizeBlend(NO_BLEND)).toBeNull()
    expect(sanitizeBlend({ ...NO_BLEND, amount: 400 })?.amount).toBe(100)
    expect(sanitizeBlend({ ...NO_BLEND, mode: 'overlay' })?.mode).toBe('overlay')
  })
})

describe('pencil lines on a video', () => {
  const circle = (x: number, count = 90): Point[] => Array.from({ length: count }, (_, i) => ({ x: x + Math.cos((i / count) * Math.PI * 2) * 50, y: 100 + Math.sin((i / count) * Math.PI * 2) * 50 }))
  const middle = (points: readonly Point[]) => points.reduce((sum, { x }) => sum + x, 0) / points.length
  const drawn: CutLine = markLine(markLine({ id: 'l', action: 'keep', marks: [] }, 1, circle(100)), 3, circle(200).reverse())

  it('moves evenly between two drawings, whichever way round they were drawn', () => {
    expect(drawn.marks.map(({ time }) => time)).toEqual([1, 3])
    const between = lineAt(drawn, null, 2)!
    expect(middle(between)).toBeCloseTo(150, 0)
    // Still a circle, not a knot.
    for (const { x, y } of between) expect(Math.hypot(x - 150, y - 100)).toBeGreaterThan(44)
  })

  it('replaces a drawing at the same moment', () => {
    const again = markLine(drawn, 3.001, circle(300))
    expect(again.marks).toHaveLength(2)
    expect(middle(lineAt(again, null, 3)!)).toBeCloseTo(300, 0)
  })

  it('uses the picture nearest in time once it was followed', () => {
    const followed = new Map([['l', [{ time: 1.5, points: circle(10) }, { time: 1.6, points: circle(20) }]]])
    expect(middle(lineAt(drawn, followed, 1.58)!)).toBeCloseTo(20, 0)
    expect(middle(lineAt(drawn, followed, 1)!)).toBeCloseTo(100, 0)
  })
})
