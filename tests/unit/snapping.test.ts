import { describe, expect, it } from 'vitest'
import { computeSnap } from '../../src/utils/snapping'

const canvas = { x: 0, y: 0, width: 1000, height: 600 }

describe('snapping', () => {
  it('snaps centres to the canvas centre', () => {
    const result = computeSnap({ x: 397, y: 252, width: 200, height: 100 }, [canvas], 6)
    expect(result.dx).toBe(3)
    expect(result.dy).toBe(-2)
    expect(result.guides.map((guide) => [guide.orientation, guide.position])).toEqual([
      ['vertical', 500],
      ['horizontal', 300],
    ])
  })

  it('snaps edges to other objects and picks the closest match', () => {
    const other = { x: 600, y: 100, width: 100, height: 100 }
    const result = computeSnap({ x: 702, y: 400, width: 50, height: 50 }, [canvas, other], 6)
    expect(result.dx).toBe(-2)
    expect(result.dy).toBe(0)
  })

  it('does nothing outside the threshold', () => {
    expect(computeSnap({ x: 100, y: 100, width: 10, height: 10 }, [canvas], 6)).toEqual({ dx: 0, dy: 0, guides: [] })
  })
})
