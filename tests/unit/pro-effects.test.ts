import { describe, expect, it } from 'vitest'
import { cleanEffects, createEffect, EFFECT_GROUPS, MOST_EFFECTS, POPULAR_EFFECTS, PRO_EFFECTS } from '../../src/engine/pro-effects'
import { createAdjustmentLayer, createProject } from '../../src/engine/project-factory'
import { parseProjectData } from '../../src/engine/project-serializer'
import type { Layer, Project } from '../../src/engine/types'
import { effectShader } from '../../src/render/effect-shaders'
import { withLook } from '../../src/services/copy-look'

const withEffects = (effects: unknown): Project => {
  const project = createProject({ name: 'Effects' })
  const layer = { ...createAdjustmentLayer(project), adjust: null, effects } as Layer
  return { ...project, scenes: [{ ...project.scenes[0], layers: [layer] }] }
}

describe('pro effects', () => {
  it('has more than 50, each with its own name, look and group', () => {
    expect(PRO_EFFECTS.length).toBeGreaterThan(50)
    expect(new Set(PRO_EFFECTS.map(({ id }) => id)).size).toBe(PRO_EFFECTS.length)
    expect(new Set(PRO_EFFECTS.map(({ label }) => label)).size).toBe(PRO_EFFECTS.length)
    expect(new Set(PRO_EFFECTS.map(({ id }) => effectShader(id))).size).toBe(PRO_EFFECTS.length)
    for (const { id } of EFFECT_GROUPS) expect(PRO_EFFECTS.filter(({ group }) => group === id).length).toBeGreaterThan(4)
    expect(new Set(POPULAR_EFFECTS).size).toBe(POPULAR_EFFECTS.length)
  })

  it('keeps every effect as it starts when a project is saved and opened', () => {
    for (const { id } of PRO_EFFECTS) {
      const effect = createEffect(id)
      const opened = parseProjectData(JSON.parse(JSON.stringify(withEffects([effect]))))
      expect(opened.ok && opened.project.scenes[0].layers[0].effects).toEqual([effect])
    }
  })

  it('keeps settings within their limits and takes no more effects than allowed', () => {
    const [first] = cleanEffects([{ kind: 'vhs', strength: 900, speed: -5 }]) ?? []
    expect(first).toMatchObject({ kind: 'vhs', strength: 100, speed: 0 })
    expect(cleanEffects(Array.from({ length: 6 }, () => createEffect('crt')))).toHaveLength(MOST_EFFECTS)
    expect(cleanEffects([])).toBeUndefined()
  })

  it('can be pasted from one layer to another by themselves', () => {
    const project = createProject({ name: 'Copy' })
    const plain = createAdjustmentLayer(project)
    const source = { ...plain, opacity: 0.4, effects: [createEffect('prism')] } as Layer
    const pasted = withLook(plain, source, new Set(['effects'] as const), 90)
    expect(pasted.effects).toEqual(source.effects)
    expect(pasted.opacity).toBe(plain.opacity)
    expect(withLook(pasted, plain, new Set(['effects'] as const), 90).effects).toBeUndefined()
  })
})
