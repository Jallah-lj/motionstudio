import { describe, expect, it } from 'vitest'
import { resolveLayerAtFrame } from '../../src/engine/animation'
import { bakeTransitions, closeBrokenJoins, createLayerTransition, cutsIn, joinOf, layerOnCanvas, LAYER_TRANSITIONS, neighbourOf, proCutAt, sanitizeTransition, setLayerTransition, transitionLengths, transitionOn } from '../../src/engine/layer-transitions'
import { PRO_TRANSITIONS } from '../../src/engine/pro-transitions'
import { createLayer, createProject } from '../../src/engine/project-factory'
import { parseProjectData } from '../../src/engine/project-serializer'
import type { ImageLayer, Layer } from '../../src/engine/types'

const stage = { width: 1280, height: 720, fps: 30, durationFrames: 150 }
const box = (patch: Partial<Layer> = {}): Layer => ({ ...createLayer('rectangle', { name: 'Box', x: 100, y: 100, width: 200, height: 100 }), inFrame: 10, outFrame: 100, ...patch }) as Layer
const photo = (id: string, zIndex: number, inFrame: number, outFrame: number | null): ImageLayer =>
  ({ ...createLayer('rectangle', { name: id, x: 0, y: 0, width: 1280, height: 720 }), type: 'image', id, assetId: 'a', original: null, zIndex, inFrame, outFrame }) as unknown as ImageLayer

const DRAWN = ['x', 'y', 'scale', 'rotation', 'opacity'] as const

describe('layer transitions', () => {
  for (const { id: kind } of LAYER_TRANSITIONS.filter(({ id }) => id !== 'crossfade')) {
    it(`${kind} arrives and leaves without a jump and rests exactly in place`, () => {
      const layer = box({ enter: createLayerTransition(kind, 'enter', stage), exit: createLayerTransition(kind, 'exit', stage) })
      const first = layerOnCanvas(layer, 10, 150)
      expect(first.opacity === 0 || first.scale <= 0.01).toBe(true)
      for (const frame of [28, 50, 82]) for (const key of DRAWN) expect(layerOnCanvas(layer, frame, 150)[key]).toBeCloseTo(layer[key], 6)
      // The step into and out of the resting part is as small as those around it.
      let previous = layerOnCanvas(layer, 27.75, 150)
      for (let frame = 28; frame <= 28.5; frame += 0.25) {
        const now = layerOnCanvas(layer, frame, 150)
        expect(Math.abs(now.x - previous.x)).toBeLessThan(1)
        expect(Math.abs(now.rotation - previous.rotation)).toBeLessThan(0.5)
        expect(Math.abs(now.opacity - previous.opacity)).toBeLessThan(0.01)
        previous = now
      }
      const last = layerOnCanvas(layer, 99, 150)
      expect(DRAWN.some((key) => Math.abs(last[key] - layer[key]) > 0.3)).toBe(true)
    })
  }

  it('leaves keyframes and base values alone', () => {
    const layer = box({ animation: { tracks: { x: [{ id: 'k', frame: 10, value: 5, easing: 'linear' }, { id: 'l', frame: 60, value: 105, easing: 'linear' }] } } })
    const before = structuredClone(layer)
    const [changed] = setLayerTransition([layer], layer.id, 'enter', createLayerTransition('slideRight', 'enter', stage), stage)
    expect(layer).toEqual(before)
    expect({ ...changed, enter: null }).toEqual(before)
    expect(resolveLayerAtFrame(changed, 12)).toMatchObject({ x: resolveLayerAtFrame(before, 12).x, opacity: 1 })
    expect(setLayerTransition([changed], layer.id, 'enter', null, stage)[0]).toEqual(before)
  })

  it('turns and grows around the middle, also for layers that turn around their corner', () => {
    const layer = box({ pivot: 'topLeft', enter: createLayerTransition('rotate', 'enter', stage) })
    const at = layerOnCanvas(layer, 13, 150)
    const turn = (at.rotation * Math.PI) / 180
    const [w, h] = [100 * at.scale, 50 * at.scale]
    expect(at.x + w * Math.cos(turn) - h * Math.sin(turn)).toBeCloseTo(200, 5)
    expect(at.y + w * Math.sin(turn) + h * Math.cos(turn)).toBeCloseTo(150, 5)
  })

  it('shares a short time on screen between both ends', () => {
    const layer = box({ outFrame: 20, enter: createLayerTransition('fade', 'enter', stage), exit: createLayerTransition('fade', 'exit', stage) })
    expect(transitionLengths(layer, 150)).toEqual({ enter: 5, exit: 5 })
    expect(layerOnCanvas(layer, 15, 150).opacity).toBeCloseTo(1)
  })

  it('crossfades two clips with no gap and undoes it without a trace', () => {
    const layers = [photo('one', 0, 0, 60), photo('two', 1, 60, null)]
    const joined = setLayerTransition(layers, 'two', 'enter', createLayerTransition('crossfade', 'enter', stage), stage)
    expect(joined[0].outFrame).toBe(78)
    expect(joined[0].exit).toBeNull()
    for (let frame = 58; frame < 80; frame += 0.5) expect(joined.some((layer) => layerOnCanvas(layer, frame, 150).visible && layerOnCanvas(layer, frame, 150).opacity === 1)).toBe(true)
    // The earlier clip shows the same transition on its other side.
    expect(transitionOn(joined, joined[0], 'exit')?.kind).toBe('crossfade')
    const longer = setLayerTransition(joined, 'one', 'exit', { ...transitionOn(joined, joined[0], 'exit')!, frames: 30 }, stage)
    expect(longer[0].outFrame).toBe(90)
    expect(setLayerTransition(longer, 'one', 'exit', null, stage)).toEqual(layers)
  })

  it('moves the upper clip away when the earlier one lies on top', () => {
    const layers = [photo('one', 1, 0, 60), photo('two', 0, 60, null)]
    const joined = setLayerTransition(layers, 'two', 'enter', createLayerTransition('slideLeft', 'enter', stage, true), stage)
    expect(joined[1].enter).toBeNull()
    expect(joined[0].exit?.state.x).toBe(-1280)
    expect(joinOf(joined, joined[1], 'enter')?.owner.id).toBe('one')
  })

  it('offers a crossfade only next to another clip', () => {
    const layers = [photo('one', 0, 0, 60), photo('two', 1, 100, null)]
    expect(neighbourOf(layers, layers[1], 'enter', 30)).toBeNull()
    expect(setLayerTransition(layers, 'two', 'enter', createLayerTransition('crossfade', 'enter', stage), stage)).toBe(layers)
  })

  it('bakes the same movement into keyframes for Lottie', () => {
    const layer = box({ enter: createLayerTransition('rotate', 'enter', stage), exit: createLayerTransition('slideLeft', 'exit', stage) })
    const baked = bakeTransitions(layer, 150)
    for (let frame = 10; frame < 100; frame += 1) for (const key of DRAWN) expect(resolveLayerAtFrame(baked, frame)[key]).toBeCloseTo(layerOnCanvas(layer, frame, 150)[key], 5)
  })

  it('is saved with the project, and older projects open without one', () => {
    const project = createProject()
    project.scenes[0].layers = [box({ enter: createLayerTransition('zoomIn', 'enter', stage) })]
    const plain = JSON.parse(JSON.stringify(project))
    const opened = parseProjectData(plain)
    expect(opened).toMatchObject({ ok: true, project: { scenes: [{ layers: [{ enter: { kind: 'zoomIn', frames: 18 }, exit: null }] }] } })
    delete plain.scenes[0].layers[0].enter
    delete plain.scenes[0].layers[0].exit
    expect(parseProjectData(plain)).toMatchObject({ ok: true, project: { scenes: [{ layers: [{ enter: null, exit: null }] }] } })
    plain.scenes[0].layers[0].enter = { kind: 'explode', frames: -4 }
    expect(parseProjectData(plain).ok).toBe(false)
  })

  it('repairs impossible values', () => {
    const wild = { ...createLayerTransition('scale', 'enter', stage), frames: Number.NaN, state: { x: Infinity, y: 0, scale: -3, rotation: 1e9, opacity: 7 } }
    expect(sanitizeTransition(wild)).toMatchObject({ frames: 1, state: { x: 0, scale: 0, rotation: 1080, opacity: 1 } })
  })
})

describe('blended clips that are pulled apart', () => {
  const pair = () => setLayerTransition([photo('one', 0, 0, 30), photo('two', 1, 30, 90)], 'two', 'enter', createLayerTransition('crossfade', 'enter', stage), stage)
  const ends = (layers: Layer[]) => layers.map(({ id, inFrame, outFrame, enter, exit }) => [id, inFrame, outFrame, enter?.kind ?? null, exit?.kind ?? null])

  it('gives the cut-away frames back when the second clip is deleted', () => {
    const joined = pair()
    expect(joined[0].outFrame).toBe(48)
    expect(ends(closeBrokenJoins(joined, [joined[0]]))).toEqual([['one', 0, 30, null, null]])
  })

  it('does the same when it is moved away, and keeps a movement that works alone', () => {
    const [one, two] = pair()
    expect(ends(closeBrokenJoins([one, two], [one, { ...two, inFrame: 60, outFrame: 120 }]))).toEqual([['one', 0, 30, null, null], ['two', 60, 120, null, null]])
    const slid = setLayerTransition([photo('one', 0, 0, 30), photo('two', 1, 30, 90)], 'two', 'enter', createLayerTransition('slideLeft', 'enter', stage, true), stage)
    const [, after] = closeBrokenJoins(slid, [slid[0], { ...slid[1], inFrame: 60, outFrame: 120 }])
    expect(after.enter).toMatchObject({ kind: 'slideLeft', overlap: 0 })
  })

  it('leaves joins alone that still hold: moved together, copied, or edited in other ways', () => {
    const [one, two] = pair()
    const together = [one, two].map((layer) => ({ ...layer, inFrame: layer.inFrame + 5, outFrame: layer.outFrame! + 5 }))
    expect(closeBrokenJoins([one, two], together)).toBe(together)
    const copy = { ...two, id: 'copy' }
    const without = [one, two]
    expect(closeBrokenJoins([one, two, copy], without)).toBe(without)
    const trimmed = closeBrokenJoins([one, two], [{ ...one, outFrame: 20 }, two])
    expect(ends(trimmed)).toEqual([['one', 0, 20, null, null], ['two', 30, 90, null, null]])
  })
})

describe('pro transitions', () => {
  const clips = () => [photo('one', 0, 0, 50), photo('two', 1, 50, 100), photo('three', 2, 100, 150)]

  it('offers more than fifty, each with its own name, and the saved format knows them all', () => {
    expect(PRO_TRANSITIONS.length).toBeGreaterThan(50)
    expect(new Set(PRO_TRANSITIONS.map(({ label }) => label)).size).toBe(PRO_TRANSITIONS.length)
    const project = createProject()
    for (const { id } of PRO_TRANSITIONS) {
      project.scenes[0].layers = [box({ enter: createLayerTransition(id, 'enter', stage), exit: createLayerTransition(id, 'exit', stage) })]
      expect(parseProjectData(structuredClone(project))).toMatchObject({ ok: true, project: { scenes: [{ layers: [{ enter: { kind: id }, exit: { kind: id } }] }] } })
    }
  })

  it('runs on both clips of a cut, and taking it away gives back what was there', () => {
    const before = clips()
    const joined = setLayerTransition(before, 'two', 'enter', createLayerTransition('glass', 'enter', stage), stage)
    const [one, two] = joined
    expect(two.enter).toMatchObject({ kind: 'glass' })
    expect(one.exit).toMatchObject({ kind: 'glass', under: true })
    expect(one.outFrame).toBe(50 + two.enter!.overlap)
    // Halfway, both are on screen at the same point of the transition.
    const middle = 50 + Math.round(two.enter!.overlap / 2)
    expect(proCutAt(one, middle, 150)!.now).toBeCloseTo(proCutAt(two, middle, 150)!.now, 6)
    expect(setLayerTransition(joined, 'two', 'enter', null, stage)).toEqual(before)
  })

  it('puts the clip before back in order when the one after is deleted', () => {
    const joined = setLayerTransition(clips(), 'two', 'enter', createLayerTransition('cube', 'enter', stage), stage)
    const left = closeBrokenJoins(joined, joined.filter(({ id }) => id !== 'two'))
    expect(left.find(({ id }) => id === 'one')).toEqual(clips()[0])
  })

  it('finds the cuts between clips, and nothing else', () => {
    expect(cutsIn([...clips(), box({ zIndex: 9 })], stage).map(({ id }) => id)).toEqual(['two', 'three'])
    expect(cutsIn([photo('one', 0, 0, 50), photo('two', 1, 90, 150)], stage)).toEqual([])
  })
})
