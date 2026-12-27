import { shopPromo } from '../../src/engine/event-templates'
import { resolveLayerAtFrame } from '../../src/engine/animation'
import { describe, expect, it } from 'vitest'
import { createLayer, createProject, createVideoLayer } from '../../src/engine/project-factory'
import { projectSchema } from '../../src/engine/project-schema'
import { readPlan, requestSchema } from '../../src/motion-ai/contract'
import { contextFor, previewEdits } from '../../src/motion-ai/edits'
import { requestedParts, sections } from '../../src/motion-ai/split'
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

describe('Guided editing', () => {
  it('understands counts and avoids interpreting timestamps or negative instructions as counts', () => {
    expect(requestedParts('Create this into three clips.... Cut it evenly')).toBe(3)
    expect(requestedParts('Cut the video in half')).toBe(2)
    expect(requestedParts('split into 4')).toBe(4)
    expect(requestedParts('three', true)).toBe(3)
    expect(requestedParts('cut at 3 seconds')).toBeUndefined()
    expect(requestedParts('do not split into 3 parts')).toBeUndefined()
    expect(localPlan('How do I export?', setup())).toMatchObject({ edits: [], message: expect.stringContaining('MP4') })
    expect(localPlan('How do I make this easier to read?', setup())).toMatchObject({ suggest: true, edits: [{ action: 'size', value: 'larger' }] })
  })

  it('keeps an animated title visible after replacing its entrance', () => {
    const project = shopPromo()
    const scene = project.scenes[0]
    const title = scene.layers.find(layer => layer.name === 'New')!
    const scope = { project, scene, frame: 0, ids: [title.id], audio: null }
    const draft = previewEdits(scope, [{ action: 'motion', value: 'rise' }])
    const result = draft.scene.layers.find(layer => layer.id === title.id)!
    expect(resolveLayerAtFrame(result, 0).opacity).toBe(0)
    expect(resolveLayerAtFrame(result, project.fps).opacity).toBe(1)
  })

  it('preserves the trimmed source, speed, sound and duration for uneven frame counts', () => {
    const scope = setup()
    const asset = { id: 'v', name: 'Video', mimeType: 'video/mp4' as const, width: 320, height: 180, durationSeconds: 8, hasSound: true, size: 900 }
    scope.project.videoAssets.push(asset)
    const video = createVideoLayer(asset, 'Recording', 4, scope.project)
    Object.assign(video, { inFrame: 14, outFrame: 114, speed: 1.25, volume: 0.8 })
    scope.scene.layers = [video]
    scope.ids = [video.id]
    const split = [{ action: 'split' as const, value: '3' }]
    const { scene } = previewEdits(scope, split)
    expect(scene.layers.map(l => [l.inFrame, l.outFrame])).toEqual([[14, 47], [47, 81], [81, 114]])
    expect(new Set(scene.layers.map(l => l.id)).size).toBe(3)
    for (const item of scene.layers) expect(item).toMatchObject({ startFrame: 4, assetId: 'v', volume: 0.8, speed: 1.25 })
    expect(projectSchema.safeParse({ ...scope.project, scenes: [scene] }).success).toBe(true)
    expect(scope.scene.layers).toEqual([video])
    expect(sections(scope, 50)).toEqual([])
    video.locked = true
    expect(previewEdits(scope, split).used).toEqual([])
    video.locked = false
    video.outFrame = 16
    expect(previewEdits(scope, split).used).toEqual([])
  })
})
