import { describe, expect, it } from 'vitest'
import { layerEnd } from '../../src/engine/layer-transitions'
import { createLayer, createProject, createVideoLayer } from '../../src/engine/project-factory'
import { projectSchema } from '../../src/engine/project-schema'
import { readPlan, requestSchema } from '../../src/motion-ai/contract'
import type { Edit } from '../../src/motion-ai/contract'
import { contextFor, previewEdits } from '../../src/motion-ai/edits'
import type { Scope } from '../../src/motion-ai/edits'
import { localPlan } from '../../src/motion-ai/local'
import { aim, labels, meant, scopeFor } from '../../src/motion-ai/timeline'

/** Three 10 second clips, a title from 0 to 3 s and a song. Nothing is selected. */
function film(): Scope {
  const project = createProject({ width: 1080, height: 1920 })
  const { fps } = project
  const scene = project.scenes[0]
  scene.durationFrames = 30 * fps
  const asset = { id: 'v', name: 'secret.mp4', mimeType: 'video/mp4' as const, width: 1080, height: 1920, durationSeconds: 60, hasSound: true, size: 9 }
  project.videoAssets.push(asset)
  const clips = [0, 1, 2].map((i) => ({ ...createVideoLayer(asset, 'Secret clip', i * 10 * fps, project), inFrame: i * 10 * fps, outFrame: (i + 1) * 10 * fps, zIndex: i }))
  scene.layers = [...clips, { ...createLayer('text', { name: 'Secret title', x: 90, y: 90 }), zIndex: 3, outFrame: 3 * fps }]
  project.audioAssets.push({ id: 'b', name: 'Secret song', mimeType: 'audio/mpeg', durationSeconds: 60, dataUrl: 'data:audio/mpeg;base64,AAAA' })
  scene.audio.push({ id: 'song', name: 'Secret song', assetId: 'b', startFrame: 0, offset: 0, duration: 30, fadeIn: 0, fadeOut: 0, muted: false, volume: 1 })
  return { project, scene, ids: [], audio: null, frame: 15 * fps }
}
const seconds = (scope: Scope, edits: Edit[]) => {
  const { scene, used } = previewEdits(scope, edits)
  const { fps } = scope.project
  expect(projectSchema.safeParse({ ...scope.project, scenes: [scene] }).success).toBe(true)
  return { used, scene, total: scene.durationFrames / fps, clips: scene.layers.filter((l) => l.type === 'video').map((l) => [l.inFrame / fps, layerEnd(l, scene.durationFrames) / fps]).sort((a, b) => a[0] - b[0]) }
}

describe('Motion AI on the timeline', () => {
  it('names items without giving away their names', () => {
    const scope = film()
    expect([...labels(scope.scene).keys()].sort()).toEqual(['a1', 't1', 'v1', 'v2', 'v3'])
    const context = contextFor(scope)
    expect(requestSchema.safeParse({ prompt: 'x', context }).success).toBe(true)
    expect(JSON.stringify(context)).not.toMatch(/secret/i)
    expect(context.items?.find(({ id }) => id === 'v2')).toMatchObject({ start: 10, end: 20, clip: true })
  })

  it('takes every time from the timeline as it was, in whatever order the edits come', () => {
    const edits: Edit[] = [{ action: 'cut', value: '2-4', target: 'v1' }, { action: 'trimEnd', value: '3', target: 'v3' }, { action: 'remove', value: 'yes', target: 'v2' }]
    const forward = seconds(film(), edits)
    expect(forward.used).toEqual(edits)
    expect(forward.total).toBe(15)
    expect(forward.clips).toEqual([[0, 2], [2, 8], [8, 15]])
    expect(seconds(film(), [...edits].reverse()).clips).toEqual(forward.clips)
  })

  it('never trims a whole clip away, and leaves locked clips alone', () => {
    const scope = film()
    expect(seconds(scope, [{ action: 'trimStart', value: '10', target: 'v1' }]).used).toEqual([])
    scope.scene.layers[0].locked = true
    expect(seconds(scope, [{ action: 'remove', value: 'yes', target: 'v1' }]).used).toEqual([])
  })

  it('adds a title and styles it in the same plan', () => {
    const { scene, used } = seconds(film(), [{ action: 'title', value: 'Hello' }, { action: 'timing', value: '5-9', target: 'new' }, { action: 'colour', value: '#e8c25a', target: 'new' }])
    expect(used).toHaveLength(3)
    const title = scene.layers.find((l) => l.type === 'text' && l.text === 'Hello')!
    const { fps } = film().project
    expect([title.inFrame, title.outFrame, title.fill]).toEqual([5 * fps, 9 * fps, '#e8c25a'])
  })

  it('blends all clips and slows one down', () => {
    const { scene } = seconds(film(), [{ action: 'transition', value: 'crossfade', target: 'videos' }])
    expect(scene.layers.filter((l) => l.enter?.kind === 'crossfade' || l.exit?.kind === 'crossfade').length).toBeGreaterThanOrEqual(2)
    expect(seconds(film(), [{ action: 'speed', value: '0.5', target: 'v1' }]).total).toBe(40)
  })

  it('works out what someone means when nothing is selected', () => {
    const scope = film()
    expect(meant(scope, 'make it brighter')).toBe('v2')
    expect(meant(scope, 'the title is too small')).toBe('t1')
    expect(meant(scope, 'the music is too loud')).toBe('a1')
    expect(meant({ ...scope, ids: [scope.scene.layers[0].id] }, 'make it brighter')).toBeUndefined()
    expect(meant({ ...scope, ids: [scope.scene.layers[0].id] }, 'make the title gold')).toBe('t1')
  })

  it.each([
    ['cut the first 3 seconds', 'trimStart', '3'], ['remove the last two seconds', 'trimEnd', '2'], ['cut out 5 to 8 seconds', 'cut', '5-8'],
    ['delete this clip', 'remove', 'yes'], ['the music is too loud', 'volume', '50'], ['slow it down', 'speed', '0.5'],
    ['add a title saying Karibu', 'title', 'Karibu'], ['put a transition between my clips', 'transition', 'crossfade'],
  ])('understands “%s” without the internet', (words, action, value) => {
    const scope = film()
    const target = meant(scope, words)
    const { edits } = localPlan(words, target ? scopeFor(scope, { target }) : scope)
    expect(edits).toEqual([{ action, value }])
    expect(previewEdits(scope, aim(edits, target)).used).toHaveLength(1)
  })

  it('offers something useful instead of refusing', () => {
    const scope = film()
    const plan = localPlan('it feels a bit meh', scopeFor(scope, { target: 'v2' }))
    expect(plan.suggest).toBe(true)
    expect(plan.edits.length).toBeGreaterThan(0)
  })

  it('accepts empty targets from the model and drops repeats', () => {
    const edit = { action: 'cut', target: '' }
    expect(readPlan({ message: 'Hi', suggest: false, edits: [{ ...edit, value: '1-2' }, { ...edit, value: '1-2' }, { ...edit, value: '4-5' }] }).edits).toEqual([{ action: 'cut', value: '1-2' }, { action: 'cut', value: '4-5' }])
  })
})
