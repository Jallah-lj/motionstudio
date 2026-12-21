import { describe, expect, it } from 'vitest'
import { resolveRoute } from '../../src/app/routes'
import { formatTimecode, toSafeFilename } from '../../src/utils/format'
import { computeCanvasOrigin, computeFitScale, panForZoomAtPoint, screenToLogical } from '../../src/utils/viewport'

describe('viewport math', () => {
  it('fits the canvas inside the viewport with padding', () => {
    expect(computeFitScale({ width: 1376, height: 816 }, { width: 1280, height: 720 }, 48)).toBeCloseTo(1)
    expect(computeFitScale({ width: 736, height: 2000 }, { width: 1280, height: 720 }, 48)).toBeCloseTo(0.5)
  })

  it('converts screen points to logical canvas coordinates', () => {
    const origin = computeCanvasOrigin({ width: 1000, height: 800 }, { width: 800, height: 600 }, 1, { x: 0, y: 0 })
    expect(origin).toEqual({ x: 100, y: 100 })
    expect(screenToLogical({ x: 500, y: 400 }, origin, 1)).toEqual({ x: 400, y: 300 })
  })

  it('keeps the anchor point stable while zooming', () => {
    const viewport = { width: 1000, height: 800 }
    const canvas = { width: 800, height: 600 }
    const anchor = { x: 300, y: 250 }
    const before = screenToLogical(anchor, computeCanvasOrigin(viewport, canvas, 1, { x: 0, y: 0 }), 1)
    const pan = panForZoomAtPoint(viewport, canvas, { x: 0, y: 0 }, 1, 2, anchor)
    const after = screenToLogical(anchor, computeCanvasOrigin(viewport, canvas, 2, pan), 2)
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
  })
})

describe('formatting and routing', () => {
  it('formats timecodes', () => {
    expect(formatTimecode(0, 30)).toBe('00:00.00')
    expect(formatTimecode(95, 30)).toBe('00:03.05')
  })

  it('produces safe filenames', () => {
    expect(toSafeFilename('../My <Cool> Project!', 'json')).toBe('my-cool-project.json')
    expect(toSafeFilename('///', 'json')).toBe('project.json')
  })

  it('resolves SPA routes', () => {
    expect(resolveRoute('/')).toBe('editor')
    expect(resolveRoute('/editor/')).toBe('editor')
    expect(resolveRoute('/nope')).toBe('not-found')
  })
})
