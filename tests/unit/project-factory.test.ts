import { describe, expect, it } from 'vitest'
import { createLayer, createProject } from '../../src/engine/project-factory'
import { projectSchema } from '../../src/engine/project-schema'
import { CURRENT_SCHEMA_VERSION } from '../../src/engine/types'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('project creation', () => {
  it('creates a valid default project with one empty scene', () => {
    const project = createProject({ now: new Date('2026-01-01T00:00:00.000Z') })
    expect(project.schemaVersion).toBe(CURRENT_SCHEMA_VERSION)
    expect(project.id).toMatch(UUID)
    expect(project).toMatchObject({ name: 'Untitled Project', width: 1280, height: 720, fps: 30 })
    expect(project.createdAt).toBe('2026-01-01T00:00:00.000Z')
    expect(project.updatedAt).toBe(project.createdAt)
    expect(project.scenes).toHaveLength(1)
    expect(project.scenes[0]).toMatchObject({ name: 'Scene 1', durationFrames: 150, background: '#ffffff', layers: [] })
    expect(projectSchema.safeParse(project).success).toBe(true)
  })

  it('accepts custom settings and generates unique ids', () => {
    const a = createProject({ name: '  Intro  ', width: 1920, height: 1080, fps: 60 })
    const b = createProject()
    expect(a).toMatchObject({ name: 'Intro', width: 1920, height: 1080, fps: 60 })
    expect(a.id).not.toBe(b.id)
    expect(a.scenes[0].id).not.toBe(b.scenes[0].id)
  })

  it('creates layers of every type with type-specific defaults', () => {
    const rect = createLayer('rectangle', { name: 'R', x: 1, y: 2 })
    const circle = createLayer('circle', { name: 'C', x: 0, y: 0, width: 50, height: 50 })
    const text = createLayer('text', { name: 'T', x: 0, y: 0 })
    expect(rect).toMatchObject({ type: 'rectangle', x: 1, y: 2, cornerRadius: 0, visible: true, locked: false, opacity: 1 })
    expect(circle).toMatchObject({ type: 'circle', width: 50, height: 50 })
    expect(text).toMatchObject({ type: 'text', fontSize: 36, align: 'left' })
    expect(rect.id).toMatch(UUID)
    expect(rect.animation.tracks).toEqual({})
  })
})
