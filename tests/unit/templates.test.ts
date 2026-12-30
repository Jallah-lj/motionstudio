import { describe, expect, it } from 'vitest'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import { findTemplates, shapeOf } from '../../src/components/layout/template-search'
import { isPhotoSlot } from '../../src/engine/picture-frames'
import { BLANK_SIZES, TEMPLATE_CATEGORIES, TEMPLATES } from '../../src/engine/templates'
import { withEmbedded } from './helpers'

describe('templates', () => {
  it.each(TEMPLATES.map((template) => [template.id, template] as const))('%s is a valid, animated project', (_id, template) => {
    const project = withEmbedded(template.create())
    const result = deserializeProject(serializeProject(project))
    expect(result.ok).toBe(true)
    const scene = project.scenes[0]
    expect(scene.layers.length).toBeGreaterThan(0)
    expect(template.posterFrame).toBeLessThan(scene.durationFrames)
    const frames = scene.layers.flatMap((layer) => Object.values(layer.animation.tracks).flatMap((keys) => (keys ?? []).map((key) => key.frame)))
    expect(frames.length).toBeGreaterThan(0)
    expect(Math.max(...frames)).toBeLessThan(scene.durationFrames)
  })

  it('creates a separate project every time', () => {
    const [first, second] = [TEMPLATES[0].create(), TEMPLATES[0].create()]
    expect(first.id).not.toBe(second.id)
    expect(first.scenes[0].layers[0].id).not.toBe(second.scenes[0].layers[0].id)
  })

  it('has unique ids', () => {
    const ids = [...TEMPLATES, ...BLANK_SIZES].map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('fills every kind, and says truthfully which ones take photos', () => {
    for (const { id } of TEMPLATE_CATEGORIES) expect(TEMPLATES.filter(({ category }) => category === id).length, id).toBeGreaterThanOrEqual(2)
    for (const template of TEMPLATES) expect(template.create().scenes[0].layers.some(isPhotoSlot), template.id).toBe(template.photos ?? false)
  })

  it('gives every layer a name people can recognise', () => {
    for (const template of TEMPLATES) for (const layer of template.create().scenes[0].layers) expect(layer.name.trim(), template.id).not.toBe('')
  })

  it('is found by words, kinds and shapes', () => {
    const ids = (query: string, shape: Parameters<typeof findTemplates>[2] = null) => findTemplates(TEMPLATES, query, shape).map(({ id }) => id)
    expect(ids('logo')).toEqual(expect.arrayContaining(['chrome-logo', 'clean-logo', 'gold-logo', 'ember-logo']))
    expect(ids('  dia de  muertos')).toEqual(['dia-de-muertos'])
    expect(ids('youtube')).toContain('slat-intro')
    expect(ids('zzz')).toEqual([])
    for (const id of ids('', 'square')) expect(shapeOf(TEMPLATES.find((item) => item.id === id)!)).toBe('square')
  })
})
