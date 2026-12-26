import { describe, expect, it } from 'vitest'
import { autoEdit } from '../../src/engine/auto-edit'
import { makeKinetic, phraseTimes, replaceWithKinetic, splitPhrases } from '../../src/engine/kinetic-text'
import { bestParts, difference, insightOf, judge, rateMoments } from '../../src/engine/picture-insight'
import type { Insight } from '../../src/engine/picture-insight'
import { createLayer, createProject } from '../../src/engine/project-factory'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import { createTextMotion, TEXT_MOTION_LABELS } from '../../src/engine/text-format'
import { TEXT_ORDERS } from '../../src/engine/types'
import type { ImageAsset, TextLayer, VideoAsset } from '../../src/engine/types'
import { poseOf, progressOf, turnOf } from '../../src/render/text-layout'

const text = (value: string): TextLayer => ({ ...(createLayer('text', { name: 'Text', x: 100, y: 100 }) as TextLayer), text: value })
const canvas = { width: 1080, height: 1920, fps: 30 }

describe('kinetic text', () => {
  it('splits where people pause', () => {
    expect(splitPhrases('Make it move. Every single word counts!', { words: 3, letters: 16 })).toEqual(['Make it move.', 'Every single', 'word counts!'])
    expect(splitPhrases('  ', { words: 3, letters: 16 })).toEqual([])
  })

  it('comes in on the beat when one is near', () => {
    expect(phraseTimes(['Hello', 'World'], 0, 30, [20, 40])[1]).toBe(20)
    const free = phraseTimes(['Hello', 'World'], 0, 30, [])
    expect(free[1]).toBeGreaterThan(14)
    expect(free[2]).toBeGreaterThan(free[1])
  })

  it('makes parts that fit the canvas, follow each other and make room in the scene', () => {
    const source = text('Make every single word count today! It really is that easy.')
    for (const style of ['punch', 'stack', 'glide'] as const) {
      const words = makeKinetic(source, { style, canvas, from: 10, beats: [], measure: (value) => value.length * 0.6 })
      expect(words.length).toBeGreaterThan(1)
      expect(words[0].inFrame).toBe(10)
      expect(new Set(words.map(({ groupId }) => groupId)).size).toBe(1)
      for (const word of words) {
        expect(word.text.length * 0.6 * word.fontSize).toBeLessThan(canvas.width)
        expect(word.y).toBeGreaterThanOrEqual(0)
        expect(word.y + word.height).toBeLessThanOrEqual(canvas.height)
        expect(word.outFrame!).toBeGreaterThan(word.inFrame)
      }
      const project = createProject({ name: 'Test', ...canvas, durationFrames: 30, background: '#000000' })
      const above = { ...text('Above'), zIndex: 1 }
      const scene = replaceWithKinetic({ ...project.scenes[0], layers: [{ ...source, zIndex: 0 }, above] }, source.id, words)
      expect(scene.layers.map(({ zIndex }) => zIndex)).toEqual(scene.layers.map((_, index) => index))
      expect(scene.durationFrames).toBe(Math.max(30, ...words.map(({ outFrame }) => outFrame!)))
      expect(deserializeProject(serializeProject({ ...project, scenes: [scene] })).ok).toBe(true)
    }
  })

  it('has movements that end at rest, in any order', () => {
    for (const { kind, loops } of TEXT_MOTION_LABELS) {
      if (loops) continue
      const motion = createTextMotion(kind, 30)
      const { swept, ...pose } = poseOf(motion, 2, 5, { since: 1000, left: null }, 50)
      expect(swept).toBeDefined()
      expect(pose.dx).toBeCloseTo(0)
      expect(pose.dy).toBeCloseTo(0)
      expect(pose.scale).toBeCloseTo(1)
      expect(pose.turn).toBeCloseTo(0)
      expect(pose.alpha).toBeCloseTo(1)
    }
    for (const order of TEXT_ORDERS) for (let i = 0; i < 6; i += 1) expect(turnOf(order, i, 6)).toBeLessThan(6)
    expect([...Array(6).keys()].map((i) => turnOf('random', i, 6)).sort()).toEqual([0, 1, 2, 3, 4, 5])
    const motion = { ...createTextMotion('rise', 30), order: 'backward' as const }
    expect(progressOf(motion, 5, 6, { since: 5, left: null })).toBeGreaterThan(progressOf(motion, 0, 6, { since: 5, left: null }))
  })
})

const [W, H] = [64, 48]
function picture(paint: (x: number, y: number) => number): Insight {
  const rgba = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) rgba.fill(paint(x, y), (y * W + x) * 4, (y * W + x) * 4 + 3)
  return insightOf(rgba, W, H)
}
const checks = (x: number, y: number) => ((x >> 1) + (y >> 1)) % 2 === 0 ? 220 : 40

describe('judging pictures', () => {
  const sharp = picture(checks)
  const copy = picture((x, y) => checks(x, y) + 2)
  const soft = picture((x) => 60 + x * 2)
  const dark = picture(() => 3)
  const others = [picture((x, y) => (x < 30 ? checks(x, y) : 20)), picture((x, y) => (y < 20 ? checks(x, y) : 240)), picture((x, y) => (x > 40 ? checks(x, y) : 180))]

  it('leaves out copies, blurred and dark photos, but never too many', () => {
    expect(difference(sharp, copy)).toBeLessThan(9)
    const verdicts = judge([sharp, copy, soft, dark, ...others])
    expect(verdicts.filter(Boolean).sort()).toEqual(['blurred', 'copy', 'dark'])
    expect(verdicts[0] === null || verdicts[1] === null).toBe(true)
    expect(judge([sharp, copy, dark])).toEqual([null, null, null])
  })

  it('finds where the subject is', () => {
    const right = picture((x, y) => (x > 42 && x < 58 && y > 16 && y < 32 ? checks(x, y) : 90))
    expect(right.focus.x).toBeGreaterThan(0.65)
  })

  it('picks the best parts of a clip, apart from each other', () => {
    const moments = Array.from({ length: 20 }, (_, i) => ({ at: i * 0.5 + 0.25, score: i === 12 ? 1 : i === 4 ? 0.8 : 0.1 }))
    const parts = bestParts(moments, 10, 1, 2)
    expect(parts[0]).toBeGreaterThan(1.2)
    expect(parts[0]).toBeLessThan(2.4)
    expect(parts[1]).toBeGreaterThan(5.2)
    expect(parts[1]).toBeLessThan(6.4)
    expect(bestParts(moments, 1, 1, 3)).toHaveLength(3)
    expect(rateMoments([{ at: 0, insight: sharp }, { at: 1, insight: dark }])[0].score).toBeGreaterThan(rateMoments([{ at: 0, insight: sharp }, { at: 1, insight: dark }])[1].score)
  })

  it('uses what it saw in the finished edit', () => {
    const photo = { id: 'p', name: 'Photo', mimeType: 'image/png', dataUrl: 'data:image/png;base64,AAAA', width: 1600, height: 900 } as ImageAsset
    const clip = { id: 'v', name: 'Clip', durationSeconds: 10, width: 1600, height: 900 } as VideoAsset
    const moments = Array.from({ length: 20 }, (_, i) => ({ at: i * 0.5 + 0.25, score: i > 13 && i < 18 ? 1 : 0.1 }))
    const make = (x: number) => autoEdit({ items: [{ kind: 'photo', asset: photo, focus: { x, y: 0.5 } }, { kind: 'video', asset: clip, moments, focus: { x, y: 0.5 } }], style: 'celebration', width: 1080, height: 1920, seconds: 5, music: null, title: '', ending: '', keepSound: false })
    const pictures = (x: number) => make(x).scenes[0].layers.filter((layer) => layer.type === 'image' || layer.type === 'video')
    expect(pictures(0.8).some((layer, index) => (layer as { crop?: { left: number } }).crop!.left > (pictures(0.2)[index] as { crop?: { left: number } }).crop!.left)).toBe(true)
    expect(JSON.stringify(make(0.8))).not.toContain('focus')
    const film = make(0.5).scenes[0].layers.find((layer) => layer.type === 'video')!
    if (film.type === 'video') expect(((film.inFrame - film.startFrame) * film.speed) / 30).toBeGreaterThan(5)
  })
})
