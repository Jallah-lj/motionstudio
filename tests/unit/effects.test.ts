import { beforeEach, describe, expect, it } from 'vitest'
import { resolveLayerAtFrame } from '../../src/engine/animation'
import { createEffect, EFFECTS, MAX_EFFECT_SECONDS } from '../../src/engine/effects'
import { foldLayers } from '../../src/engine/layer-rows'
import { createProject } from '../../src/engine/project-factory'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import { celebratedYear } from '../../src/engine/season-templates'
import { selectActiveScene, useProjectStore } from '../../src/stores/project-store'

const SIZES = [{ width: 1080, height: 1920 }, { width: 1280, height: 720 }]
const context = { frame: 20, fps: 30, durationFrames: 150, ...SIZES[0] }

describe('effects', () => {
  beforeEach(() => useProjectStore.getState().newProject())

  it.each(EFFECTS.flatMap(({ id }) => SIZES.map((size) => [id, size] as const)))('%s stays inside the video and loads again (%o)', (id, size) => {
    for (const durationFrames of [1, 10, 150, 30 * 60 * 5]) {
      const project = createProject(size)
      const layers = createEffect(id, { ...context, ...size, durationFrames }).map((layer, zIndex) => ({ ...layer, zIndex }))
      const scene = { ...project.scenes[0], durationFrames, layers }
      expect(deserializeProject(serializeProject({ ...project, scenes: [scene] })).ok).toBe(true)
      for (const layer of layers) {
        expect(layer.inFrame).toBeLessThan(durationFrames)
        expect(layer.outFrame ?? durationFrames).toBeLessThanOrEqual(durationFrames)
        for (const keys of Object.values(layer.animation.tracks)) {
          const frames = (keys ?? []).map(({ frame }) => frame)
          expect(frames.every((frame) => frame >= 0 && frame < durationFrames)).toBe(true)
          expect(new Set(frames).size).toBe(frames.length)
          expect([...frames].sort((a, b) => a - b)).toEqual(frames)
        }
      }
    }
  })

  it('keeps snow falling over the whole video, without flakes jumping upwards in view', () => {
    const flakes = createEffect('snow', context)
    for (const frame of [0, 70, 149]) {
      const inView = flakes.map((flake) => resolveLayerAtFrame(flake, frame)).filter(({ y }) => y > 0 && y < 1920)
      expect(inView.length).toBeGreaterThan(flakes.length / 2)
    }
    for (const flake of flakes) {
      for (let frame = 1; frame < 150; frame += 1) {
        const [before, now] = [resolveLayerAtFrame(flake, frame - 1).y, resolveLayerAtFrame(flake, frame).y]
        if (now < before) expect(before > 1800 && now < 60, `${before} to ${now}`).toBe(true)
      }
    }
  })

  it('limits how much a long video gets', () => {
    const span = MAX_EFFECT_SECONDS * 30
    const [flake] = createEffect('snow', { ...context, frame: 3000, durationFrames: 9000 })
    expect([flake.inFrame, flake.outFrame]).toEqual([3000, 3000 + span])
    // Near the end it starts earlier instead of being cut short.
    expect(createEffect('snow', { ...context, frame: 8900, durationFrames: 9000 })[0].outFrame).toBe(9000)
  })

  it('is added as one locked group and undone in one step', () => {
    const ids = useProjectStore.getState().addEffect('confetti', 0)
    const layers = selectActiveScene(useProjectStore.getState()).layers
    expect(layers.map(({ id }) => id)).toEqual(ids)
    expect(new Set(layers.map(({ groupId }) => groupId)).size).toBe(1)
    expect(layers.every(({ locked }) => locked)).toBe(true)
    useProjectStore.getState().undo()
    expect(selectActiveScene(useProjectStore.getState()).layers).toHaveLength(0)
  })
})

describe('layer rows', () => {
  it('folds a large group into one named row and leaves small ones alone', () => {
    const snow = createEffect('snow', context)
    const frame = createEffect('goldFrame', context).slice(0, 3)
    const rows = foldLayers([...frame, ...snow])
    expect(rows).toHaveLength(4)
    expect(rows[3]).toMatchObject({ fold: { name: 'Snow', layers: snow } })
  })

  it('keeps the order when something lies between the members', () => {
    const snow = createEffect('snow', context)
    const [other] = createEffect('goldFrame', context)
    const rows = foldLayers([...snow.slice(0, 10), other, ...snow.slice(10)])
    expect(rows.map((row) => ('fold' in row ? row.fold.layers.length : 1))).toEqual([10, 1, snow.length - 10])
  })
})

it('celebrates the right year on both sides of New Year', () => {
  expect(celebratedYear(new Date(2026, 11, 25))).toBe(2027)
  expect(celebratedYear(new Date(2027, 0, 1))).toBe(2027)
})
