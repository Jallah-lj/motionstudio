import { describe, expect, it } from 'vitest'
import { EMOJI } from '../../src/engine/emoji-list'
import { projectSchema } from '../../src/engine/project-schema'
import { createProject } from '../../src/engine/project-factory'
import { GRAPHIC_GROUPS, LAYER_SETS, placeSet, setProject, TITLE_GROUPS } from '../../src/engine/title-sets'
import { createStyledText, fontOf, FONTS, styledFor, styleProject, TEXT_KINDS, TEXT_STYLES } from '../../src/engine/text-styles'

const unique = (list: readonly string[]) => expect(new Set(list).size).toBe(list.length)

describe('text styles', () => {
  it('have their own ids and names, and every kind has some', () => {
    unique(TEXT_STYLES.map(({ id }) => id))
    unique(TEXT_STYLES.map(({ label }) => label))
    for (const { id } of TEXT_KINDS) expect(TEXT_STYLES.filter(({ kind }) => kind === id).length, id).toBeGreaterThan(3)
  })
  it.each(TEXT_STYLES)('$id makes a project that can be saved', (style) => {
    expect(projectSchema.safeParse(styleProject(style)).error).toBeUndefined()
    expect(createStyledText(style, { width: 1080, height: 1920 })).toMatchObject({ type: 'text' })
  })
  it('leave nothing of the style before', () => {
    const keys = Object.keys(TEXT_STYLES[0].patch).sort()
    for (const style of TEXT_STYLES) expect(Object.keys(style.patch).sort(), style.id).toEqual(keys)
  })
  it('grow with the letters', () => {
    const style = TEXT_STYLES.find(({ id }) => id === 'loud')!
    expect(styledFor(style, 194).strokeWidth).toBe(style.patch.strokeWidth * 2)
  })
  it('find a font by its first name', () => {
    expect(fontOf('Bodoni Moda Variable, serif')).toBe(FONTS[1].family)
    expect(fontOf('Something else')).toBe('Something else')
  })
})

describe('titles and moving graphics', () => {
  it('have their own ids and a group that can be chosen', () => {
    unique(LAYER_SETS.map(({ id }) => id))
    for (const { kind, group, id } of LAYER_SETS) expect((kind === 'title' ? TITLE_GROUPS : GRAPHIC_GROUPS).map((item) => item.id as string), id).toContain(group)
  })
  it.each(LAYER_SETS.map((item) => [item.id, item] as const))('%s fits every canvas and can be saved', (_id, item) => {
    expect(projectSchema.safeParse(setProject(item)).error).toBeUndefined()
    for (const [width, height] of [[1080, 1920], [1920, 1080], [1080, 1080]]) {
      const project = createProject({ name: 'Test', width, height, fps: 60, durationFrames: 600 })
      const layers = placeSet(item, { width, height, fps: 60, durationFrames: 600, frame: 120 })
      expect(new Set(layers.map(({ groupId }) => groupId)).size).toBe(1)
      expect(Math.min(...layers.map(({ inFrame }) => inFrame))).toBeGreaterThanOrEqual(120)
      expect(Math.max(...layers.map(({ outFrame }) => outFrame ?? 0))).toBeLessThanOrEqual(600)
      project.scenes[0].layers = layers
      expect(projectSchema.safeParse(project).error).toBeUndefined()
      // Something is to be seen in the middle of its time.
      for (const layer of layers.filter(({ type }) => type === 'text')) expect(layer.x + layer.width, layer.name).toBeLessThanOrEqual(width * 1.05)
    }
  })
  it('keep a see-through card see-through once it has faded in', () => {
    const card = LAYER_SETS.find(({ id }) => id === 'name-glass')!.make()[0]
    expect(card.animation.tracks.opacity?.at(-1)?.value).toBeCloseTo(0.2)
  })
})

describe('emoji', () => {
  it('are there once in each kind, and can be searched', () => {
    for (const { name, list } of EMOJI) {
      unique(list)
      expect(list.every((item) => /^.+\|.+/u.test(item)), name).toBe(true)
    }
    expect(EMOJI.flatMap(({ list }) => list).length).toBeGreaterThan(1000)
  })
})
