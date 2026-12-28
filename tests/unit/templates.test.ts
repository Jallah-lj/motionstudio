import { describe, expect, it } from 'vitest'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import { BLANK_SIZES, TEMPLATES } from '../../src/engine/templates'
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
})
