import { beforeEach, describe, expect, it } from 'vitest'
import { resolveLayerAtFrame, upsertKeyframe } from '../../src/engine/animation'
import { createMask, maskFromOutline, sanitizeMask } from '../../src/engine/masks'
import { addPathPoint, applyPathPreset, hasPath, movePathHandle, movePathPoint, PATH_PRESETS, pathDirection, pathPoints, removePathPoint, simplifyLine, smoothPath, withPath } from '../../src/engine/motion-path'
import { createAdjustmentLayer, createLayer, createProject } from '../../src/engine/project-factory'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import { BoxTracker, calm, grayOf, LOST, thinOut } from '../../src/engine/tracking'
import { curveOf, dragGraphHandle, graphRange, graphTicks } from '../../src/engine/value-graph'
import type { Layer, Project } from '../../src/engine/types'
import { projectToLottie } from '../../src/export/lottie-export'
import { effectsAt, momentsAt } from '../../src/render/layer-effects'
import { withLook } from '../../src/services/copy-look'
import { resetStores } from './helpers'

beforeEach(resetStores)
const box = (change: Partial<Layer> = {}): Layer => ({ ...createLayer('rectangle', { name: 'Box', x: 100, y: 100 }), ...change }) as Layer
const at = (layer: Layer, frame: number) => resolveLayerAtFrame(layer, frame)
const moving = () => withPath(box(), [{ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 0 }], 0, 60)

describe('motion paths', () => {
  it('goes through every point, and curves between them', () => {
    const layer = moving()
    const points = pathPoints(layer)
    expect(points.map(({ x, y }) => [x, y])).toEqual([[0, 0], [100, 100], [200, 0]])
    for (const { frame, x, y } of points) expect(at(layer, frame)).toMatchObject({ x, y })
    const straight = smoothPath(layer, false)
    const between = points[1].frame / 2
    expect(at(straight, between).x).toBeCloseTo(at(straight, between).y, 1)
    expect(Math.abs(at(layer, between).x - at(layer, between).y)).toBeGreaterThan(3)
  })

  it('moves, bends, adds and removes points', () => {
    const layer = moving()
    const middle = pathPoints(layer)[1].frame
    expect(pathPoints(movePathPoint(layer, middle, { x: 50, y: 70 }))[1]).toMatchObject({ x: 50, y: 70 })
    const bent = pathPoints(movePathHandle(layer, middle, 'after', { x: 0, y: 40 }))[1]
    expect(bent.after).toEqual({ x: 0, y: 40 })
    // The other side turns along, so there is no kink.
    expect(bent.before!.x).toBeCloseTo(0)
    expect(bent.before!.y).toBeLessThan(0)
    const added = addPathPoint(layer, 10)
    expect(pathPoints(added)).toHaveLength(4)
    expect(pathPoints(removePathPoint(added, 10))).toHaveLength(3)
  })

  it('has presets around the object, and faces the way it goes', () => {
    for (const { id } of PATH_PRESETS) {
      const layer = applyPathPreset(box(), id, { width: 1920, height: 1080 }, 0, 60)
      expect(hasPath(layer)).toBe(true)
      for (const { x, y } of pathPoints(layer)) expect(Math.hypot(x - 100, y - 100)).toBeLessThan(1080)
    }
    expect(pathDirection(withPath(box(), [{ x: 0, y: 0 }, { x: 0, y: 100 }], 0, 30), 15)).toBeCloseTo(90)
  })

  it('keeps the corners of a drawn line and drops the rest', () => {
    const line = [...Array.from({ length: 11 }, (_, i) => ({ x: i * 10, y: 0 })), ...Array.from({ length: 10 }, (_, i) => ({ x: 100, y: (i + 1) * 10 }))]
    expect(simplifyLine(line, 2)).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }])
  })
})

describe('masks', () => {
  it('animates and stays within its limits', () => {
    let layer = box({ mask: createMask('star', { width: 200, height: 100 }) })
    expect(layer.mask!.width * 200).toBeCloseTo(layer.mask!.height * 100)
    layer = upsertKeyframe(upsertKeyframe(layer, 'maskX', 0, 0), 'maskX', 10, 1)
    expect(at(layer, 5).mask!.x).toBeCloseTo(0.5)
    expect(sanitizeMask({ ...layer.mask!, feather: 900, width: Number.NaN }).feather).toBe(100)
  })

  it('is made from a drawn outline', () => {
    const mask = maskFromOutline([[0.2, 0.2], [0.8, 0.2], [0.5, 0.6]])!
    expect(mask).toMatchObject({ shape: 'free' })
    expect(mask.x).toBeCloseTo(0.5)
    expect(mask.y).toBeCloseTo(0.4)
    expect(maskFromOutline([[0, 0], [1, 1]])).toBeNull()
  })
})

describe('motion blur and adjustment layers', () => {
  it('smears only what moves', () => {
    const fast = { ...withPath(box(), [{ x: 0, y: 0 }, { x: 1000, y: 0 }], 0, 20, false), motionBlur: 100 }
    const moments = momentsAt(fast, 10, 100, 1, 32)
    expect(moments.length).toBeGreaterThan(4)
    expect(Math.min(...moments.map(({ x }) => x))).toBeLessThan(at(fast, 10).x)
    const still = box({ motionBlur: 100 })
    expect(effectsAt(still, at(still, 10), 10, 100, { width: 1920, height: 1080 })).toBeNull()
  })

  it('treats an adjustment layer as an effect on what is below', () => {
    const layer = createAdjustmentLayer({ width: 1920, height: 1080 })
    expect(layer).toMatchObject({ x: 0, y: 0, width: 1920, height: 1080 })
    expect(effectsAt(layer, at(layer, 0), 0, 100, { width: 1920, height: 1080 })).toMatchObject({ adjustment: true })
  })
})

describe('the graph editor', () => {
  it('bends one side of a curve without moving the other', () => {
    const layer = upsertKeyframe(upsertKeyframe(box(), 'x', 0, 0), 'x', 30, 100)
    const id = layer.animation.tracks.x![0].id
    const before = curveOf(layer.animation.tracks.x![0])
    const key = dragGraphHandle(layer, 'x', id, 'start', { x: 0.8, y: 9 }).animation.tracks.x![0]
    expect(key.easing).toBe('custom')
    expect(key.bezier).toEqual([0.8, 3, before[2], before[3]])
  })

  it('shows round numbers with room around the values', () => {
    const { low, high } = graphRange([0, 100])
    expect([low < 0, high > 100]).toEqual([true, true])
    expect(graphTicks(0, 100, 5)).toEqual([0, 20, 40, 60, 80, 100])
    expect(graphRange([5, 5]).high).toBeGreaterThan(5)
  })
})

describe('motion tracking', () => {
  const [W, H] = [160, 90]
  const noise = (x: number, y: number) => ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 + 1) % 1
  /** A patterned square on a quiet background. */
  const picture = (cx: number, cy: number) => {
    const rgba = new Uint8ClampedArray(W * H * 4).fill(60)
    for (let y = -12; y < 12; y += 1) for (let x = -12; x < 12; x += 1) {
      const index = (Math.round(cy + y) * W + Math.round(cx + x)) * 4
      rgba.fill(noise(Math.floor(x / 4), Math.floor(y / 4)) * 255, index, index + 3)
    }
    return grayOf(rgba, W, H)
  }

  it('follows a moving thing and notices when it is gone', () => {
    const tracker = new BoxTracker(picture(40, 40), { x: 40, y: 40, width: 24, height: 24 })
    expect(tracker.hasDetail).toBe(true)
    let step = { x: 0, y: 0, scale: 1, score: 0 }
    for (let i = 1; i <= 15; i += 1) step = tracker.step(picture(40 + i * 4, 40 + i))
    expect(Math.abs(step.x - 100)).toBeLessThan(2)
    expect(Math.abs(step.y - 55)).toBeLessThan(2)
    expect(step.score).toBeGreaterThan(LOST)
    expect(tracker.step(grayOf(new Uint8ClampedArray(W * H * 4).fill(60), W, H)).score).toBeLessThan(LOST)
  })

  it('finds it again after a jump, and after something was in front of it', () => {
    const tracker = new BoxTracker(picture(30, 40), { x: 30, y: 40, width: 24, height: 24 })
    for (let i = 0; i < 4; i += 1) tracker.step(picture(30, 40))
    for (let i = 0; i < 2; i += 1) tracker.step(picture(78, 44))
    expect(Math.abs(tracker.step(picture(78, 44)).x - 78)).toBeLessThan(1)
    const blank = grayOf(new Uint8ClampedArray(W * H * 4).fill(60), W, H)
    for (let i = 0; i < 3; i += 1) tracker.step(blank)
    const back = tracker.step(picture(130, 60))
    expect(back.score).toBeGreaterThan(LOST)
    expect(Math.abs(back.x - 130)).toBeLessThan(2)
  })

  it('needs few keyframes for an even movement', () => {
    const series = Array.from({ length: 50 }, (_, frame) => ({ frame, values: [frame * 2] }))
    expect(thinOut(series, [0.5])).toHaveLength(2)
    expect(calm([0, 0, 0])).toEqual([0, 0, 0])
  })
})

describe('saving, copying and exporting', () => {
  const project = (layer: Layer): Project => {
    const made = createProject({ name: 'Test', width: 1920, height: 1080, fps: 30, durationFrames: 60, background: '#000000' })
    return { ...made, scenes: [{ ...made.scenes[0], layers: [layer] }] }
  }

  it('keeps everything in a saved project', () => {
    const layer = { ...moving(), mask: maskFromOutline([[0.2, 0.2], [0.8, 0.2], [0.5, 0.6]])!, motionBlur: 40, followPath: true }
    const read = deserializeProject(serializeProject(project(layer)))
    expect(read.ok).toBe(true)
    if (read.ok) expect(read.project.scenes[0].layers[0]).toMatchObject({ mask: layer.mask, motionBlur: 40, followPath: true, animation: JSON.parse(JSON.stringify(layer.animation)) })
  })

  it('copies a path and a mask as separate parts', () => {
    const source = upsertKeyframe({ ...moving(), motionBlur: 30, mask: createMask('heart', { width: 100, height: 100 }) }, 'maskX', 0, 0.2)
    const path = withLook(box({ x: 500 }), source, new Set(['animation'] as const), 60)
    expect(path.motionBlur).toBe(30)
    expect(path.mask).toBeUndefined()
    expect(path.animation.tracks.maskX).toBeUndefined()
    expect(path.animation.tracks.x![1].bendOut).toBe(source.animation.tracks.x![1].bendOut)
    const masked = withLook(box(), source, new Set(['mask'] as const), 60)
    expect(masked.mask!.shape).toBe('heart')
    expect(Object.keys(masked.animation.tracks)).toEqual(['maskX'])
  })

  it('says what a Lottie file cannot hold', () => {
    const { warnings } = projectToLottie(project({ ...moving(), motionBlur: 50, mask: createMask('heart', { width: 100, height: 100 }) }))
    expect(warnings.join(' ')).toMatch(/mask/i)
    expect(warnings.join(' ')).toMatch(/blur/i)
  })
})
