import { describe, expect, it } from 'vitest'
import { findEdges, followLine, insideOf, LineColors, matchOrder, nearestOnLine, pullLine, readPicture, resample, resampleEvery, snapToEdges, untangle } from '../../src/services/cutout/outline'
import type { Point } from '../../src/utils/viewport'

const SIZE = 240
/** A patterned disc on a patterned ground, so there is something to recognise. */
function disc(cx: number, cy: number, radius: number) {
  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const inside = Math.hypot(x - cx, y - cy) < radius
      const value = inside ? 170 + 40 * Math.sin((x - cx) / 5) * Math.cos((y - cy) / 6) : 70 + 15 * Math.sin(x / 9 + y / 7)
      pixels.set([value, value, value, 255], (y * SIZE + x) * 4)
    }
  }
  return pixels
}
const circle = (cx: number, cy: number, radius: (angle: number) => number, count = 200): Point[] =>
  Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2
    return { x: cx + Math.cos(angle) * radius(angle), y: cy + Math.sin(angle) * radius(angle) }
  })
const offBy = (line: Point[], cx: number, cy: number, radius: number) => line.map(({ x, y }) => Math.abs(Math.hypot(x - cx, y - cy) - radius))
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

describe('the cutting pencil', () => {
  it('settles a shaky line on the real edge', () => {
    const edges = findEdges(disc(120, 120, 60), SIZE, SIZE)
    const drawn = circle(120, 120, (angle) => 60 + 5 * Math.sin(angle * 3))
    const settled = snapToEdges(drawn, edges, 9, true)
    expect(mean(offBy(drawn, 120, 120, 60))).toBeGreaterThan(3)
    expect(mean(offBy(settled, 120, 120, 60))).toBeLessThan(0.8)
    expect(Math.max(...offBy(settled, 120, 120, 60))).toBeLessThan(2)
  })

  it('leaves a line alone where there is no edge', () => {
    const plain = findEdges(new Uint8ClampedArray(SIZE * SIZE * 4).fill(128), SIZE, SIZE)
    const settled = snapToEdges(circle(120, 120, () => 50), plain, 9, true)
    expect(Math.max(...offBy(settled, 120, 120, 50))).toBeLessThan(0.2)
  })

  it('follows something that moves', () => {
    let line = circle(80, 100, () => 40)
    const colors = new LineColors()
    let before = readPicture(disc(80, 100, 40), SIZE, SIZE)
    colors.learn(line, before.pixels, SIZE, SIZE, { own: 0, other: 0 })
    for (let i = 1; i <= 20; i += 1) {
      const next = readPicture(disc(80 + i * 4, 100 + i * 1.5, 40), SIZE, SIZE)
      line = followLine(line, before, next, colors, circle(80, 100, () => 40))
      before = next
    }
    expect(mean(offBy(line, 160, 130, 40))).toBeLessThan(1.5)
    expect(Math.max(...offBy(line, 160, 130, 40))).toBeLessThan(4)
  })

  it('cuts off loops and knows the inside', () => {
    const eight = [...circle(100, 100, () => 50, 100), { x: 170, y: 90 }, { x: 170, y: 110 }, { x: 140, y: 80 }]
    const clean = untangle(eight)
    expect(clean).toHaveLength(103)
    expect(Math.max(...clean.map(({ x }) => x))).toBeLessThan(171)
    const inside = insideOf(circle(120, 120, () => 50), SIZE, SIZE)
    expect(inside.reduce((sum, value) => sum + value, 0) / (Math.PI * 2500)).toBeCloseTo(1, 1)
    expect(inside[120 * SIZE + 120]).toBe(1)
    expect(inside[120 * SIZE + 175]).toBe(0)
  })

  it('pulls only the part near the finger', () => {
    const line = circle(100, 100, () => 50)
    const { index } = nearestOnLine(line, { x: 151, y: 100 })
    const pulled = pullLine(line, index, { x: 10, y: 0 }, 30)
    expect(pulled[index].x).toBeCloseTo(160)
    expect(pulled[100]).toEqual(line[100])
    expect(pulled).toHaveLength(line.length)
  })

  it('spaces points evenly and finds the matching ones again', () => {
    const square = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }, { x: 0, y: 40 }]
    const even = resample(square, 16, true)
    expect(even).toHaveLength(16)
    expect(even[4]).toEqual({ x: 40, y: 0 })
    expect(resampleEvery([{ x: 0, y: 0 }, { x: 10, y: 0 }], 2, false)).toHaveLength(6)
    const line = circle(50, 50, (angle) => 30 + 8 * Math.cos(angle))
    const other = [...line.slice(70), ...line.slice(0, 70)].reverse().map(({ x, y }) => ({ x: x + 12, y }))
    matchOrder(other, line).forEach((point, i) => expect(Math.hypot(point.x - 12 - line[i].x, point.y - line[i].y)).toBeLessThan(1.5))
  })
})
