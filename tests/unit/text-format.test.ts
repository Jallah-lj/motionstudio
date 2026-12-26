import { describe, expect, it } from 'vitest'
import { createLayer } from '../../src/engine/project-factory'
import { createTextBox, formatRange, inCase, lookAt, moveSpans, needsRichText, sanitizeSpans, wordAt } from '../../src/engine/text-format'
import type { TextLayer } from '../../src/engine/types'
import { layOutText } from '../../src/render/text-layout'
import type { Measure } from '../../src/render/text-layout'

/** Every letter is half as wide as its size, so places can be worked out by hand. */
const measure: Measure = (text, font) => {
  const size = Number(/([\d.]+)px/.exec(font)![1])
  return { width: text.length * size * 0.5, ascent: size * 0.8, descent: size * 0.2 }
}
const text = (words: string, change: Partial<TextLayer> = {}): TextLayer => ({ ...(createLayer('text', { name: 'Text', x: 0, y: 0, width: 1000, height: 100 }) as TextLayer), text: words, fontSize: 20, align: 'left', ...change })

describe('formatted words', () => {
  it('formats a part, joins equal neighbours and takes formatting away again', () => {
    const red = formatRange(undefined, 0, 5, { color: '#ff0000' }, 11)
    expect(red).toEqual([{ start: 0, end: 5, color: '#ff0000' }])
    expect(formatRange(red, 5, 11, { color: '#ff0000' }, 11)).toEqual([{ start: 0, end: 11, color: '#ff0000' }])
    expect(formatRange(red, 0, 5, { color: undefined }, 11)).toBeUndefined()
  })

  it('keeps other settings of a part that is formatted again', () => {
    const spans = formatRange(formatRange(undefined, 0, 6, { color: '#ff0000' }, 11), 3, 8, { size: 2 }, 11)
    expect(lookAt(spans, 1)).toMatchObject({ color: '#ff0000' })
    expect(lookAt(spans, 4)).toMatchObject({ color: '#ff0000', size: 2 })
    expect(lookAt(spans, 7)).toEqual({ start: 6, end: 8, size: 2 })
    expect(lookAt(spans, 9)).toBeUndefined()
  })

  it('stays on the same word while text before, inside and after it changes', () => {
    const spans = [{ start: 6, end: 11, color: '#ff0000' }]
    const word = (after: string) => (moveSpans(spans, 'Hello world', after) ?? []).map(({ start, end }) => after.slice(start, end))
    expect(word('Oh Hello world')).toEqual(['world'])
    expect(word('Hello wonderful world')).toHaveLength(1)
    expect(word('Hello woorld')).toEqual(['woorld'])
    expect(word('Hello world!')).toEqual(['world!'])
    expect(word('Hello ')).toEqual([])
  })

  it('drops broken spans from a file', () => {
    expect(sanitizeSpans([{ start: 4, end: 2, color: '#ff0000' }, { start: 0, end: 3 }, { start: 1, end: 99, color: '#00ff00' }], 5)).toEqual([{ start: 1, end: 5, color: '#00ff00' }])
  })

  it('finds the word at the cursor and never changes the length with the case', () => {
    expect(wordAt('Hello big world', 7)).toEqual({ start: 6, end: 9 })
    expect(inCase('hello big world', 'title')).toBe('Hello Big World')
    expect(inCase('straße', 'upper')).toHaveLength(6)
  })

  it('starts with a background the text can be read on', () => {
    expect(createTextBox('#1f2330').color).toBe('#ffd54a')
    expect(createTextBox('#ffffff').color).toBe('#14161c')
  })

  it('leaves plain text to Konva', () => {
    expect(needsRichText(text('Hello', { letterSpacing: 4, lineHeight: 2 }))).toBe(false)
    expect(needsRichText(text('Hello', { bend: 90 }))).toBe(true)
  })
})

describe('laying out text', () => {
  it('places letters one after another, with the spacing between them', () => {
    const { pieces } = layOutText(text('abc', { letterSpacing: 50 }), measure)
    expect(pieces.map(({ x }) => x)).toEqual([5, 25, 45])
  })

  it('wraps at words and aligns each line', () => {
    const { lines, pieces } = layOutText(text('aaaa bb', { width: 50, align: 'right' }), measure)
    expect(lines).toHaveLength(2)
    expect(lines.map(({ x, width }) => x + width)).toEqual([50, 50])
    expect(pieces.map(({ word }) => word)).toEqual([0, 0, 0, 0, 1, 1])
  })

  it('makes a line as tall as its largest word', () => {
    const { lines } = layOutText(text('big small', { spans: [{ start: 0, end: 3, size: 2 }] }), measure)
    expect(lines[0].height).toBeCloseTo(2 * 20 * 1.2)
  })

  it('bends text evenly around its middle', () => {
    const { pieces, circle } = layOutText(text('abcde', { bend: 180, align: 'center' }), measure)
    expect(circle).not.toBeNull()
    expect(pieces[0].turn).toBeCloseTo(-pieces[4].turn)
    expect(pieces[2].turn).toBeCloseTo(0)
    expect(pieces[0].y).toBeCloseTo(pieces[4].y)
    expect(pieces[0].y).toBeGreaterThan(pieces[2].y)
  })
})
