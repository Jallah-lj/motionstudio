import { beforeEach, describe, expect, it } from 'vitest'
import { cubeBytes, curveValue, gatherTables, gradeColour, LARGEST_CUBE, parseCube, sanitizeGrade } from '../../src/engine/colour-grade'
import type { ColourGrade, CurvePoint } from '../../src/engine/colour-grade'
import { attachAssets, detachAssets } from '../../src/engine/detached-assets'
import { NEUTRAL_ADJUST, sanitizeAdjust } from '../../src/engine/layer-looks'
import { createLayer, createProject } from '../../src/engine/project-factory'
import { deserializeProject, parseProjectData, serializeProject } from '../../src/engine/project-serializer'
import type { Project } from '../../src/engine/types'
import { parsePresets, useColourPresetStore } from '../../src/stores/colour-preset-store'

function cube(size: number, colour: (r: number, g: number, b: number) => number[], head = ''): string {
  const rows: string[] = []
  const at = (step: number) => step / (size - 1)
  for (let b = 0; b < size; b += 1) for (let g = 0; g < size; g += 1) for (let r = 0; r < size; r += 1) rows.push(colour(at(r), at(g), at(b)).map((value) => value.toFixed(6)).join(' '))
  return `# made by a test\r\n${head}LUT_3D_SIZE ${size}\r\n\r\n${rows.join('\r\n')}\r\n`
}
const near = (colour: number[], expected: number[], within = 0.012) => colour.forEach((value, index) => expect(Math.abs(value - expected[index])).toBeLessThanOrEqual(within))

describe('curves', () => {
  it('goes through its points and never past them', () => {
    const points: CurvePoint[] = [[0, 0], [0.3, 0.7], [0.4, 0.72], [1, 1]]
    for (const [x, y] of points) expect(curveValue(points, x)).toBeCloseTo(y, 6)
    let before = 0
    for (let x = 0; x <= 1; x += 0.01) {
      const value = curveValue(points, x)
      expect(value).toBeGreaterThanOrEqual(before - 1e-9)
      before = value
    }
  })
  it('changes one channel alone', () => near(gradeColour({ curves: { red: [[0, 0.5], [1, 1]] } }, [0, 0.4, 0.8]), [0.5, 0.4, 0.8]))
})

describe('single colours and wheels', () => {
  it('turns only the chosen colour and leaves grey alone', () => {
    const grade: ColourGrade = { mix: { blue: { hue: 0, saturation: -100, lightness: 0 } } }
    const blue = gradeColour(grade, [0.2, 0.35, 0.8])
    expect(Math.max(...blue) - Math.min(...blue)).toBeLessThan(0.05)
    near(gradeColour(grade, [0.9, 0.2, 0.2]), [0.9, 0.2, 0.2])
    near(gradeColour({ mix: { red: { hue: 100, saturation: 100, lightness: 100 } } }, [0.5, 0.5, 0.5]), [0.5, 0.5, 0.5])
  })
  it('colours the shadows more than the highlights', () => {
    const grade: ColourGrade = { wheels: { shadows: { x: 1, y: 0, light: 0 } } }
    const [dark, bright] = [gradeColour(grade, [0.1, 0.1, 0.1]), gradeColour(grade, [0.95, 0.95, 0.95])]
    expect(dark[0] - dark[2]).toBeGreaterThan(0.2)
    expect(bright[0] - bright[2]).toBeLessThan(0.05)
  })
})

describe('LUT files', () => {
  it('reads a cube with red changing fastest', () => {
    const lut = parseCube(cube(9, (r, g, b) => [g, b, r], 'TITLE "Swapped"\r\n'), 'x.cube')
    expect(lut).toMatchObject({ name: 'Swapped', size: 9, strength: 100 })
    near(gradeColour({ lut }, [0.2, 0.5, 0.9]), [0.5, 0.9, 0.2])
    near(gradeColour({ lut: { ...lut, strength: 50 } }, [0.2, 0.5, 0.9]), [0.35, 0.7, 0.55])
  })
  it('makes fine cubes smaller without changing colours', () => {
    const lut = parseCube(cube(40, (r, g, b) => [1 - r, g, b]), 'negative.CUBE')
    expect(lut.name).toBe('negative')
    expect(cubeBytes(lut)).toHaveLength(LARGEST_CUBE ** 3 * 3)
    near(gradeColour({ lut }, [0.3, 0.6, 0.1]), [0.7, 0.6, 0.1])
  })
  it('reads one-dimensional tables', () => near(gradeColour({ lut: parseCube('LUT_1D_SIZE 2\n1 0 0\n0 1 1\n', 'a.cube') }, [0.25, 0.5, 0.75]), [0.75, 0.5, 0.75]))
  it('explains what is wrong with a file', () => {
    expect(() => parseCube('hello', 'a.cube')).toThrow('not a .cube')
    expect(() => parseCube('LUT_3D_SIZE 2\n0 0 0\n', 'a.cube')).toThrow('incomplete')
    expect(() => parseCube('LUT_3D_SIZE 2\n0 x 0\n', 'a.cube')).toThrow('damaged')
  })
})

describe('keeping it', () => {
  const lut = parseCube(cube(5, (r, g, b) => [b, g, r]), 'swap.cube')
  function projectWith(count: number, data = lut.data): Project {
    const project = createProject()
    const layers = Array.from({ length: count }, (_, index) => ({ ...createLayer('rectangle', { x: 0, y: 0, name: 'Adjustment' }), zIndex: index, adjustment: true, adjust: sanitizeAdjust({ ...NEUTRAL_ADJUST, grade: { lut: { ...lut, data }, curves: { all: [[0, 0.1], [1, 1]] } } }) }))
    return { ...project, scenes: [{ ...project.scenes[0], layers: layers as Project['scenes'][0]['layers'] }] }
  }
  it('drops what changes nothing and limits the rest', () => {
    expect(sanitizeGrade({ curves: { all: [[0, 0], [0.5, 0.5], [1, 1]] }, mix: { red: { hue: 0, saturation: 0, lightness: 0 } }, wheels: { shadows: { x: 0, y: 0, light: 0 } } })).toBeUndefined()
    expect(sanitizeAdjust({ ...NEUTRAL_ADJUST, grade: {} })).toBeNull()
    expect(sanitizeGrade({ wheels: { shadows: { x: 3, y: 4, light: 900 } }, lut: { ...lut, size: 7 } })).toEqual({ wheels: { shadows: { x: 0.6, y: 0.8, light: 100 } } })
  })
  it('writes a LUT once, however many layers use it', () => {
    const project = projectWith(6)
    const text = serializeProject(project)
    expect(text.split(lut.data)).toHaveLength(2)
    const result = deserializeProject(text)
    if (!result.ok) throw new Error(result.error)
    expect(result.project).toEqual(project)
    const { json, parts } = detachAssets(project)
    const stored = parseProjectData(attachAssets(JSON.parse(json), parts))
    expect(stored.ok && stored.project).toEqual(project)
    const plain = createProject()
    expect(gatherTables(plain)).toBe(plain)
  })
  it('rejects a damaged LUT', () => {
    expect(deserializeProject(serializeProject(projectWith(1)).replace('"luts"', '"lost"')).ok).toBe(false)
    expect(deserializeProject(serializeProject(projectWith(1)).replace(lut.data, 'AAAA')).ok).toBe(false)
  })

  beforeEach(() => {
    window.localStorage.clear()
    useColourPresetStore.setState({ presets: [] })
  })
  it('remembers looks on the device and skips damaged ones', () => {
    const { add } = useColourPresetStore.getState()
    expect(add('  Holiday ', { ...NEUTRAL_ADJUST, warmth: 20, grade: { lut } })).toBe(true)
    expect(add('Nothing', NEUTRAL_ADJUST)).toBe(false)
    const text = window.localStorage.getItem('motionstudio:colour-presets')!
    expect(parsePresets(text)).toEqual(useColourPresetStore.getState().presets)
    expect(parsePresets(text)[0]).toMatchObject({ name: 'Holiday', adjust: { warmth: 20, grade: { lut } } })
    expect(parsePresets(JSON.stringify([{ id: 'a', name: 'x', adjust: { warmth: 'a lot' } }, ...(JSON.parse(text) as unknown[])]))).toHaveLength(1)
    expect(parsePresets('{')).toEqual([])
  })
})
