import { describe, expect, it } from 'vitest'
import { upsertKeyframe } from '../../src/engine/animation'
import { addLayer } from '../../src/engine/layer-operations'
import { createLayer, createProject } from '../../src/engine/project-factory'
import { deserializeProject, migrateProjectData, serializeProject } from '../../src/engine/project-serializer'
import type { Project } from '../../src/engine/types'

function sampleProject(): Project {
  const project = createProject({ name: 'Sample' })
  let layers = addLayer([], createLayer('rectangle', { name: 'Box', x: 10, y: 20 }))
  layers = addLayer(layers, createLayer('circle', { name: 'Ball', x: 100, y: 100 }))
  layers = addLayer(layers, upsertKeyframe(createLayer('text', { name: 'Title', x: 0, y: 0 }), 'x', 5, 40))
  return { ...project, scenes: [{ ...project.scenes[0], layers }] }
}

describe('project serialization', () => {
  it('round-trips a project losslessly', () => {
    const project = sampleProject()
    const json = serializeProject(project)
    const result = deserializeProject(json)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project).toEqual(project)
  })

  it('strips unknown properties from untrusted data', () => {
    const project = sampleProject()
    const tampered = JSON.parse(serializeProject(project)) as Record<string, unknown>
    tampered.__proto__polluted = true
    ;(tampered.scenes as Record<string, unknown>[])[0].onload = 'alert(1)'
    const result = deserializeProject(JSON.stringify(tampered))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project).not.toHaveProperty('__proto__polluted')
      expect(result.project.scenes[0]).not.toHaveProperty('onload')
    }
  })

  it('normalizes sparse z-indices on load', () => {
    const project = sampleProject()
    const data = JSON.parse(serializeProject(project)) as Project
    data.scenes[0].layers = data.scenes[0].layers.map((layer, index) => ({ ...layer, zIndex: index * 10 }))
    const result = deserializeProject(JSON.stringify(data))
    expect(result.ok && result.project.scenes[0].layers.map((layer) => layer.zIndex)).toEqual([0, 1, 2])
  })
})

describe('invalid project data', () => {
  const invalidCases: [string, string][] = [
    ['empty string', ''],
    ['malformed JSON', '{"schemaVersion": 1,'],
    ['non-object JSON', '[1,2,3]'],
    ['null', 'null'],
    ['missing schemaVersion', JSON.stringify({ id: 'x' })],
    ['future schemaVersion', JSON.stringify({ ...sampleProject(), schemaVersion: 99 })],
  ]

  it.each(invalidCases)('rejects %s without throwing', (_label, input) => {
    const result = deserializeProject(input)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.length).toBeGreaterThan(0)
  })

  it('rejects invalid field values with a readable error', () => {
    const project = sampleProject()
    const bad = JSON.parse(serializeProject(project)) as Project
    ;(bad.scenes[0].layers[0] as unknown as Record<string, unknown>).fill = 'javascript:alert(1)'
    const result = deserializeProject(JSON.stringify(bad))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('scenes.0.layers.0.fill')
  })

  it('rejects unknown layer types, bad sizes and duplicate ids', () => {
    const base = JSON.parse(serializeProject(sampleProject())) as Project
    const variants: ((data: Project) => void)[] = [
      (data) => ((data.scenes[0].layers[0] as unknown as Record<string, unknown>).type = 'script'),
      (data) => (data.scenes[0].layers[0].width = -10),
      (data) => (data.scenes[0].layers[1].id = data.scenes[0].layers[0].id),
      (data) => (data.width = 1e9),
      (data) => (data.scenes = []),
      (data) => ((data as unknown as Record<string, unknown>).id = '../../etc/passwd'),
    ]
    for (const mutate of variants) {
      const data = structuredClone(base)
      mutate(data)
      expect(deserializeProject(JSON.stringify(data)).ok).toBe(false)
    }
  })

  it('rejects oversized payloads before parsing', () => {
    expect(deserializeProject(' '.repeat(10 * 1024 * 1024 + 1)).ok).toBe(false)
  })

  it('reports migration problems', () => {
    expect(migrateProjectData({ schemaVersion: 0 }).ok).toBe(false)
    expect(migrateProjectData({ schemaVersion: 1 }).ok).toBe(true)
  })
})
