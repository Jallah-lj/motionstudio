import { describe, expect, it } from 'vitest'
import { createLayer, createProject } from '../../src/engine/project-factory'
import { projectSchema } from '../../src/engine/project-schema'
import { readPlan, requestSchema } from '../../src/motion-ai/contract'
import { contextFor, previewEdits } from '../../src/motion-ai/edits'
import { localPlan } from '../../src/motion-ai/local'
import { useProjectStore } from '../../src/stores/project-store'

function setup() {
  const project = createProject()
  const scene = project.scenes[0]
  const layer = createLayer('text', { name: 'Private title', x: 40, y: 30 })
  scene.layers.push(layer)
  return { project, scene, ids: [layer.id], audio: null, frame: 0 }
}

describe('Motion AI drafts', () => {
  it('preserves the source and applies all selected changes together', () => {
    const scope = setup()
    const old = JSON.stringify(scope.project)
    const plan = localPlan('Make this title elegant, gold, slightly larger and animate it smoothly.', scope)
    const draft = previewEdits(scope, plan.edits)
    expect(draft.used).toHaveLength(4)
    expect(draft.scene.layers[0]).toMatchObject({ fill: '#e8c25a', fontFamily: 'Georgia, Times New Roman, serif' })
    expect(draft.scene.layers[0].animation.tracks.opacity?.length).toBe(2)
    expect(JSON.stringify(scope.project)).toBe(old)
    const store = useProjectStore.getState()
    store.loadProject(scope.project)
    const revision = useProjectStore.getState().revision
    expect(store.acceptDraft(scope.scene, draft.scene, revision)).toBe(true)
    expect(projectSchema.safeParse(useProjectStore.getState().project).success).toBe(true)
    expect(store.acceptDraft(scope.scene, draft.scene, revision)).toBe(false)
    store.undo()
    expect(useProjectStore.getState().project.scenes[0]).toEqual(scope.scene)
  })

  it('never interprets new wording as commands', () => {
    const scope = setup()
    const plan = localPlan('Set text to “Gold and bold”', scope)
    expect(plan.edits).toEqual([{ action: 'text', value: 'Gold and bold' }])
    expect(previewEdits(scope, plan.edits).scene.layers[0]).toMatchObject({ text: 'Gold and bold' })
  })

  it('respects locks, hidden layers, selection boundaries and clip timing', () => {
    const scope = setup()
    const item = scope.scene.layers[0]
    item.inFrame = 44
    item.outFrame = 49
    scope.scene.layers.push({ ...item, id: 'locked', locked: true }, { ...item, id: 'hidden', visible: false }, { ...item, id: 'other' })
    scope.ids.push('locked','hidden')
    const { scene } = previewEdits(scope, [{ action: 'motion', value: 'rise' }])
    expect(scene.layers[0].animation.tracks.y?.map(k => k.frame)).toEqual([44, 48])
    expect(scene.layers.slice(1)).toEqual(scope.scene.layers.slice(1))
  })

  it('rejects unsafe fields, unknown tools, invalid payloads and out-of-range values', () => {
    const scope = setup()
    const context = contextFor(scope)
    expect(JSON.stringify(context)).not.toContain('Private title')
    expect(requestSchema.safeParse({ prompt: 'x', context, media: 'image' }).success).toBe(false)
    expect(() => readPlan({ message: '', edits: [{ action: 'delete', value: '*' }] })).toThrow()
    expect(() => readPlan({ message: '', edits: [{ action: 'look', value: 'gold', id: 'other' }] })).toThrow()
    expect(previewEdits(scope, [{ action: 'opacity', value: '101' }, { action: 'colour', value: 'url(bad)' },
      { action: 'font', value: '__proto__' }, { action: 'size', value: '-123' }]).scene).toBe(scope.scene)
  })

  it('previews only the selected sound and keeps the original gain', () => {
    const scope = setup()
    scope.scene.audio.push({ id: 'a', name: 'track', assetId: 'b', startFrame: 0, offset: 0, duration: 2, fadeIn: 0, fadeOut: 0, muted: true, volume: 1 })
    const selection = { ...scope, ids: [], audio: 'a' }
    const { scene } = previewEdits(selection, localPlan('Set volume to 25%', selection).edits)
    expect(scene.audio[0]).toMatchObject({ volume: 0.25, muted: false })
    expect(scope.scene.audio[0].volume).toBe(1)
  })
})
