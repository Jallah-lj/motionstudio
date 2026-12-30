import { describe, expect, it } from 'vitest'
import { resolveLayerAtFrame, upsertKeyframe } from '../../src/engine/animation'
import { sourceSeconds } from '../../src/engine/clip-timing'
import { NEUTRAL_ADJUST } from '../../src/engine/layer-looks'
import { autoEdit, liveliestStart, planCuts, rhythmOf } from '../../src/engine/auto-edit'
import type { EditItem } from '../../src/engine/auto-edit'
import { createCaptionLayer, wordsToCaptions } from '../../src/engine/captions'
import { edgeColor, keyPixels, keySettings } from '../../src/engine/chroma'
import { captionState, captionWordStarts, cropBox } from '../../src/engine/layer-looks'
import { splitLines } from '../../src/engine/edit-scenes'
import { EDIT_STYLES, STYLE_GROUPS } from '../../src/engine/edit-styles'
import { photoSlots, replacePicture, replacePictures } from '../../src/engine/picture-frames'
import { createImageLayer, createLayer, createProject } from '../../src/engine/project-factory'
import { parseProjectData } from '../../src/engine/project-serializer'
import { OUTPUT_SIZES, resizeProject } from '../../src/engine/resize'
import { TEMPLATES } from '../../src/engine/templates'
import { createTransition } from '../../src/engine/transitions'
import type { TextLayer, AudioAsset, ImageAsset, Layer, Project, VideoAsset } from '../../src/engine/types'
import { shiftLayerInTime } from '../../src/engine/video-operations'
import { withEmbedded } from './helpers'

const PIXEL = 'data:image/png;base64,iVBORw0KGgo='
const photo = (id: string, width: number, height: number): ImageAsset => ({ id, name: id, mimeType: 'image/png', width, height, dataUrl: PIXEL })
const clip = (id: string, durationSeconds: number): VideoAsset => ({ id, name: id, mimeType: 'video/mp4', width: 1080, height: 1920, durationSeconds, hasSound: true, size: 1000 })
const song = (durationSeconds: number): AudioAsset => ({ id: 'song', name: 'song', mimeType: 'audio/wav', durationSeconds, dataUrl: 'data:audio/wav;base64,UklGRg==' })
const withLayers = (project: Project, layers: Layer[], assets: ImageAsset[] = []): Project => ({ ...project, assets, scenes: [{ ...project.scenes[0], layers: layers.map((layer, zIndex) => ({ ...layer, zIndex })) }] })
const size = (id: string) => OUTPUT_SIZES.find((option) => option.id === id)!

function expectValid(project: Project) {
  const result = parseProjectData(project)
  expect(result.ok ? null : result.error).toBeNull()
}

/** Whether what is left of the layer after cropping lies over a point. */
function hides(layer: Layer, x: number, y: number): boolean {
  const turn = (-layer.rotation * Math.PI) / 180
  const [dx, dy] = [(x - layer.x - layer.width / 2) / layer.scale, (y - layer.y - layer.height / 2) / layer.scale]
  const [u, v] = [dx * Math.cos(turn) - dy * Math.sin(turn) + layer.width / 2, dx * Math.sin(turn) + dy * Math.cos(turn) + layer.height / 2]
  const crop = layer.crop ?? { left: 0, right: 0, top: 0, bottom: 0 }
  return u >= crop.left * layer.width - 0.5 && u <= (1 - crop.right) * layer.width + 0.5 && v >= crop.top * layer.height - 0.5 && v <= (1 - crop.bottom) * layer.height + 0.5
}

/** What is seen of a layer at a frame. */
function seen(layer: Layer, frame: number) {
  const now = resolveLayerAtFrame(layer, frame)
  const box = cropBox(now.crop, now.width, now.height)
  return { left: now.x + box.x, top: now.y + box.y, right: now.x + box.x + box.width, bottom: now.y + box.y + box.height, width: box.width, height: box.height }
}

describe('moving captions', () => {
  const cue = { start: 30, end: 90, text: 'We did it', words: [30, 50, 70] }

  it('follows the word being spoken', () => {
    const style = { motion: 'color', color: '#ffd54a' } as const
    expect(captionState([cue], style, 29)).toEqual({ text: '' })
    expect(captionState([cue], style, 55)).toEqual({ text: 'We did it', spoken: { word: 1, since: 5 } })
    expect(captionState([cue], { ...style, motion: 'single' }, 71)).toEqual({ text: 'it', spoken: { word: 0, since: 1 } })
    expect(captionState([cue], null, 55)).toEqual({ text: 'We did it' })
  })

  it('opens older projects without changing how they look', () => {
    const project = withLayers(createProject(), [createImageLayer(photo('p', 100, 100), { name: 'Photo', x: 0, y: 0, width: 100, height: 100 })], [photo('p', 100, 100)])
    const old = JSON.parse(JSON.stringify({ ...project, schemaVersion: 6 })) as { scenes: { layers: Record<string, unknown>[] }[] }
    const layer = old.scenes[0].layers[0]
    delete layer.key
    delete layer.original
    layer.adjust = { brightness: 5, contrast: 0, saturation: 0, warmth: 0, vignette: 0 }
    const result = parseProjectData(old)
    expect(result.ok && result.project.scenes[0].layers[0]).toMatchObject({ key: null, original: null, adjust: { brightness: 5, blur: 0 } })
  })

  it('estimates the times again after the wording changed', () => {
    const starts = captionWordStarts({ ...cue, text: 'We really did it' })
    expect(starts).toHaveLength(4)
    expect(starts[0]).toBe(30)
    expect(starts).toEqual([...starts].sort((a, b) => a - b))
    expect(starts[3]).toBeLessThan(90)
  })

  it('keeps when each word was said, joining pieces of one word', () => {
    const [made] = wordsToCaptions([{ text: ' Gradu', start: 1, end: 1.3 }, { text: 'ation', start: 1.3, end: 1.6 }, { text: ' day', start: 1.7, end: 2 }], 30, 40)
    expect(made.text).toBe('Graduation day')
    expect(made.words).toEqual([30, 51])
  })

  it('moves the words along with the clip', () => {
    const layer = createCaptionLayer({ width: 1080, height: 1920 } as Project, [cue])
    const moved = shiftLayerInTime(layer, 10, 300)
    expect(moved.type === 'text' && moved.captions?.[0].words).toEqual([40, 60, 80])
  })
})

describe('other sizes', () => {
  const wide = createProject({ width: 1920, height: 1080, durationFrames: 90 })

  it('fills the new shape with a full-screen photo and keeps a corner title readable', () => {
    const picture = createImageLayer(photo('p', 1920, 1080), { name: 'Photo', x: 0, y: 0, width: 1920, height: 1080 })
    const bar = createLayer('rectangle', { name: 'Layer', x: 100, y: 860, width: 700, height: 120 })
    const name = { ...createLayer('text', { name: 'Layer', x: 130, y: 880, width: 640, height: 72 }), fontSize: 60, text: 'Ama Mensah' } as Layer
    const reel = resizeProject(withLayers(wide, [picture, bar, name], [photo('p', 1920, 1080)]), size('reel'), 'fill')
    expectValid(reel)
    expect(reel.id).not.toBe(wide.id)
    const [newPicture, newBar, newName] = reel.scenes[0].layers.map((layer) => seen(layer, 45))
    expect(newPicture.left).toBeLessThanOrEqual(0)
    expect(newPicture.right).toBeGreaterThanOrEqual(1080)
    expect(newPicture.top).toBeLessThanOrEqual(0.001)
    expect(newPicture.bottom).toBeGreaterThanOrEqual(1919.99)
    // The name stays on its bar, inside the canvas.
    expect(newBar.left).toBeGreaterThan(0)
    expect(newBar.right).toBeLessThan(1080)
    expect(newName.left - newBar.left).toBeCloseTo((30 * newBar.width) / 700)
    expect(newName.right).toBeLessThan(newBar.right)
  })

  it('can show the whole photo on a blurred copy', () => {
    const picture = createImageLayer(photo('p', 1920, 1080), { name: 'Photo', x: 0, y: 0, width: 1920, height: 1080 })
    const square = resizeProject(withLayers(wide, [picture], [photo('p', 1920, 1080)]), size('square'), 'whole')
    expectValid(square)
    const [back, front] = square.scenes[0].layers
    expect(back.adjust?.blur).toBeGreaterThan(0)
    expect(seen(back, 0).height).toBeGreaterThanOrEqual(1080)
    expect(seen(front, 0)).toMatchObject({ left: 0, width: 1080 })
    expect(seen(front, 0).height).toBeCloseTo(607.5)
  })

  it('keeps things that slide in starting outside the canvas', () => {
    let box: Layer = createLayer('rectangle', { name: 'Layer', x: 800, y: 400, width: 300, height: 200 })
    box = upsertKeyframe(upsertKeyframe(box, 'x', 0, 1920), 'x', 20, 800)
    const [moved] = resizeProject(withLayers(wide, [box]), size('reel'), 'fill').scenes[0].layers
    expect(seen(moved, 0).left).toBeGreaterThanOrEqual(1080)
    const rest = seen(moved, 60)
    expect(rest.left).toBeGreaterThan(0)
    expect(rest.right).toBeLessThan(1080)
  })

  it.each(['fadeBlack', 'circle', 'flashWhite'] as const)('still covers everything with the %s transition', (id) => {
    const layers = createTransition(id, { frame: 45, fps: 30, durationFrames: 90, width: 1920, height: 1080 })
    const scene = resizeProject(withLayers(wide, layers), size('reel'), 'fill').scenes[0]
    const covering = scene.layers.some((layer) => {
      const now = resolveLayerAtFrame(layer, 45)
      const half = { x: (now.width * now.scale) / 2, y: (now.height * now.scale) / 2 }
      const centre = { x: now.x + now.width / 2, y: now.y + now.height / 2 }
      return layer.type === 'circle'
        ? Math.hypot(1080 / 2, 1920 / 2) <= half.x + 1
        : centre.x - half.x <= 1 && centre.x + half.x >= 1079 && centre.y - half.y <= 1 && centre.y + half.y >= 1919
    })
    expect(covering).toBe(true)
  })

  it.each(TEMPLATES.map((template) => [template.id, template] as const))('fits the %s template into every size', (_, template) => {
    const project = withEmbedded(template.create())
    for (const target of OUTPUT_SIZES) {
      const resized = resizeProject(project, target, 'fill')
      expectValid(resized)
      for (const layer of resized.scenes[0].layers) {
        if (layer.type !== 'text' || layer.inFrame > template.posterFrame || (layer.outFrame ?? Infinity) <= template.posterFrame) continue
        const source = project.scenes[0].layers.find(({ id }) => id === layer.id)!
        const before = seen(source, template.posterFrame)
        // Text that was inside the canvas is still inside it.
        if (before.left < 0 || before.right > project.width || before.top < 0 || before.bottom > project.height) continue
        const box = seen(layer, template.posterFrame)
        expect(box.left, layer.name).toBeGreaterThan(-target.width * 0.02)
        expect(box.right, layer.name).toBeLessThan(target.width * 1.02)
        expect(box.top, layer.name).toBeGreaterThan(-target.height * 0.02)
        expect(box.bottom, layer.name).toBeLessThan(target.height * 1.02)
      }
    }
  })
})

describe('photos in templates', () => {
  it('keeps the frame and its movement when the photo has another shape', () => {
    const project = TEMPLATES.find(({ id }) => id === 'shop-promo')!.create()
    const slots = photoSlots(project.scenes[0].layers)
    expect(slots).toHaveLength(2)
    for (const asset of [photo('tall', 600, 1200), photo('wide', 3000, 1000)]) {
      const slot = slots[1]
      const next = replacePicture(slot, asset)
      expect(next.width / next.height).toBeCloseTo(asset.width / asset.height)
      for (const frame of [92, 100, 150]) {
        const [a, b] = [seen(slot, frame), seen(next, frame)]
        expect(b.left).toBeCloseTo(a.left, 0)
        expect(b.top).toBeCloseTo(a.top, 0)
        expect(b.width).toBeCloseTo(a.width, 0)
        expect(b.height).toBeCloseTo(a.height, 0)
      }
    }
    const mine = photo('mine', 800, 800)
    const filled = replacePictures(project, project.scenes[0].id, new Map(slots.map((slot) => [slot.id, mine])))
    expect(photoSlots(filled.scenes[0].layers)).toHaveLength(0)
    expect(filled.assets.filter(({ id }) => id === 'mine')).toHaveLength(1)
    expectValid(filled)
  })
})

describe('auto edit', () => {
  const items: EditItem[] = [
    { kind: 'photo', asset: photo('a', 1080, 1920) },
    { kind: 'video', asset: clip('v', 12) },
    { kind: 'photo', asset: photo('b', 2048, 700) },
  ]
  const beats = Array.from({ length: 200 }, (_, beat) => beat * 0.5)

  it('puts the cuts on the beat', () => {
    const cuts = planCuts(5, 1.6, 12, beats)
    expect(cuts[0]).toBe(0)
    for (const cut of cuts) expect(cut % 0.5).toBeCloseTo(0)
    expect(cuts).toEqual([...new Set(cuts)].sort((a, b) => a - b))
  })

  it.each(EDIT_STYLES.map(({ id }) => id))('keeps a long word on one line in %s', (style) => {
    const project = autoEdit({ items, style, width: 1080, height: 1920, seconds: 15, music: null, title: '', ending: 'Congratulations!', keepSound: false })
    const ending = project.scenes[0].layers.find((layer) => layer.name === 'Ending') as TextLayer
    expect(ending.fontSize * 0.68 * 'Congratulations!'.length).toBeLessThanOrEqual(ending.width + 6)
    expect(ending.fontSize).toBeGreaterThan(70)
  })

  it('still changes picture often enough when the song is slow', () => {
    const slow = Array.from({ length: 20 }, (_, beat) => beat * 3)
    const cuts = planCuts(10, 0.8, 8, slow)
    expect(cuts).toHaveLength(11)
    expect(cuts[10]).toBeLessThan(12)
  })

  it.each(EDIT_STYLES.map(({ id }) => id))('makes a complete, valid %s video', (style) => {
    const project = autoEdit({ items, style, width: 1080, height: 1920, seconds: 15, music: { asset: song(4), offset: 0, beats: beats.filter((beat) => beat < 4) }, title: 'Our big day', ending: 'Thank you', keepSound: false })
    expectValid(withEmbedded(project))
    const [scene] = project.scenes
    expect(scene.durationFrames / project.fps).toBeGreaterThan(12)
    expect(scene.durationFrames / project.fps).toBeLessThan(18)
    // Nothing empty shows at any moment, also while pictures move, turn and grow.
    const spots = [2, 540, 1078].flatMap((x) => [2, 700, 1300, 1918].map((y) => [x, y]))
    for (let frame = 0; frame < scene.durationFrames; frame += 1) {
      const there = scene.layers.filter((layer) => (layer.type === 'image' || layer.type === 'video' || ['Backdrop', 'Table', 'Paper'].includes(layer.name)) && frame >= layer.inFrame && frame < (layer.outFrame ?? Infinity)).map((layer) => resolveLayerAtFrame(layer, frame))
      for (const [x, y] of spots) expect(there.some((layer) => layer.opacity > 0.99 && hides(layer, x, y)), `frame ${frame} at ${x}, ${y}`).toBe(true)
    }
    // The loop is repeated to the end, without a gap.
    const played = scene.audio.reduce((sum, sound) => sum + sound.duration, 0)
    expect(played).toBeCloseTo(scene.durationFrames / project.fps, 0)
    for (const layer of scene.layers) {
      if (layer.type !== 'video') continue
      const from = ((layer.inFrame - layer.startFrame) / project.fps) * layer.speed
      const to = (((layer.outFrame ?? 0) - layer.startFrame) / project.fps) * layer.speed
      expect(from).toBeGreaterThanOrEqual(-0.01)
      expect(to).toBeLessThanOrEqual(12.01)
    }
  })

  it('offers more than fifty styles, each of its own making', () => {
    expect(EDIT_STYLES.length).toBeGreaterThan(50)
    expect(new Set(EDIT_STYLES.map(({ id }) => id)).size).toBe(EDIT_STYLES.length)
    const recipe = (style: (typeof EDIT_STYLES)[number]) => JSON.stringify({ ...style, id: '', name: '', hint: '', group: '' })
    expect(new Set(EDIT_STYLES.map(recipe)).size).toBe(EDIT_STYLES.length)
    for (const { id } of STYLE_GROUPS) expect(EDIT_STYLES.filter(({ group }) => group === id).length).toBeGreaterThan(4)
  })

  it.each([['wide', 1920, 1080], ['square', 1080, 1080]] as const)('makes valid videos of every style on a %s canvas', (_, width, height) => {
    for (const { id } of EDIT_STYLES) expectValid(withEmbedded(autoEdit({ items, style: id, width, height, seconds: 30, music: null, title: 'A title with quite a few words in it', ending: 'Bye', keepSound: true })))
  })

  it('changes the speed of real clips only within what was filmed, and not when their sound is kept', () => {
    const film = (keepSound: boolean) => autoEdit({ items: [{ kind: 'video', asset: clip('v', 12) }, { kind: 'video', asset: clip('w', 9) }], style: 'velocity', width: 1080, height: 1920, seconds: 12, music: null, title: '', ending: '', keepSound })
    const videos = film(false).scenes[0].layers.filter((layer) => layer.type === 'video')
    const ramped = videos.filter((layer) => layer.ramp)
    expect(ramped.length).toBeGreaterThan(2)
    for (const layer of ramped) {
      const length = layer.assetId === 'v' ? 12 : 9
      expect(sourceSeconds(layer, layer.inFrame, 30)).toBeGreaterThanOrEqual(-0.01)
      expect(sourceSeconds(layer, layer.outFrame!, 30)).toBeLessThanOrEqual(length + 0.05)
      expect(Math.min(...layer.ramp!.points.map(({ speed }) => speed))).toBeLessThan(0.6)
    }
    expect(film(true).scenes[0].layers.some((layer) => layer.type === 'video' && layer.ramp)).toBe(false)
  })

  it('holds the first and the last picture of a film longer, and lets quick edits gather speed', () => {
    const lengths = (group: 'cinema' | 'action') => { const cuts = planCuts(8, 1.5, 12, Array.from({ length: 1500 }, (_, i) => i / 100), rhythmOf({ group, pace: 1.5 })); return cuts.slice(1).map((cut, index) => cut - cuts[index]) }
    const film = lengths('cinema')
    const middle = film.slice(1, -1).reduce((sum, length) => sum + length, 0) / (film.length - 2)
    expect(film[0]).toBeGreaterThan(middle * 1.15)
    expect(film.at(-1)).toBeGreaterThan(middle * 1.3)
    const quick = lengths('action')
    expect(quick.at(-2)).toBeLessThan(quick[0] * 0.75)
  })

  it('fills the screen of a film with an upright photo, but shows a very tall one whole', () => {
    const pictures = (height: number) => autoEdit({ items: [{ kind: 'photo', asset: photo('a', 900, height) }], style: 'feature-film', width: 1920, height: 1080, seconds: 5, music: null, title: '', ending: '', keepSound: false }).scenes[0].layers.filter((layer) => layer.type === 'image')
    const narrowest = (height: number) => Math.min(...pictures(height).map((layer) => layer.width * layer.scale))
    expect(narrowest(1200)).toBeGreaterThanOrEqual(1919)
    expect(narrowest(1600)).toBeLessThan(1000)
  })

  it('keeps the camera moving through a dissolve', () => {
    const { layers } = autoEdit({ items: [items[0], { kind: 'photo', asset: photo('c', 1080, 1920) }], style: 'feature-film', width: 1080, height: 1920, seconds: 12, music: null, title: '', ending: '', keepSound: false }).scenes[0]
    const first = layers.find((layer) => layer.type === 'image')!
    const at = (frame: number) => resolveLayerAtFrame(first, frame).scale
    expect(at(first.outFrame! - 1)).not.toBeCloseTo(at(first.outFrame! - 8), 4)
  })

  it('balances the light of a picture before the look goes on, and films come from black and go back to it', () => {
    const dark = { ...NEUTRAL_ADJUST, brightness: 40, shadows: 30 }
    const { layers, durationFrames } = autoEdit({ items: [{ ...items[0], light: dark } as EditItem, items[2]], style: 'cinematic', width: 1080, height: 1920, seconds: 10, music: null, title: 'Hi', ending: '', keepSound: false }).scenes[0]
    const adjustOf = (id: string) => layers.find((layer) => layer.type === 'image' && layer.assetId === id && layer.adjust) as { adjust: { brightness: number } }
    expect(adjustOf('a').adjust.brightness).toBeGreaterThan(adjustOf('b').adjust.brightness + 15)
    expect(layers.at(-1)).toMatchObject({ name: 'Fade out', outFrame: durationFrames })
    const finish = layers.find(({ name }) => name === 'Film finish')!
    expect(finish.zIndex).toBeLessThan(layers.find(({ name }) => name === 'Title')!.zIndex)
  })

  it('works with one photo, no music and a long title', () => {
    expectValid(autoEdit({ items: [items[0]], style: 'cinematic', width: 1920, height: 1080, seconds: null, music: null, title: 'A very long title that somebody typed for their video of the day', ending: 'Bye', keepSound: true }))
  })

  it('puts titles on lines of similar length without breaking words', () => {
    expect(splitLines('Congratulations!')).toEqual(['Congratulations!'])
    expect(splitLines('Our big day')).toEqual(['Our big day'])
    const long = 'A very long title that somebody typed for their video'
    const lines = splitLines(long)
    expect(lines.join(' ')).toBe(long)
    expect(lines).toHaveLength(4)
    expect(Math.max(...lines.map((line) => line.length))).toBeLessThan(20)
  })

  it('skips a quiet opening', () => {
    const samples = new Float32Array(1000 * 40).map((_, index) => (index > 20_000 ? Math.sin(index) : 0.01))
    expect(liveliestStart(samples, 1000, 10)).toBeGreaterThanOrEqual(18)
    expect(liveliestStart(samples, 1000, 60)).toBe(0)
  })
})

describe('green screen', () => {
  const key = { color: '#00b140', tolerance: 40, softness: 20 }
  const after = (...rgb: [number, number, number]) => {
    const data = new Uint8ClampedArray([...rgb, 255])
    keyPixels(data, keySettings(key))
    return [...data]
  }

  it('removes the screen, also where it is in shadow, and keeps people', () => {
    expect(after(0, 177, 64)[3]).toBe(0)
    expect(after(10, 130, 50)[3]).toBeLessThan(40)
    for (const color of [[92, 58, 40], [224, 172, 140], [250, 250, 250], [15, 15, 15], [180, 30, 40]] as [number, number, number][]) expect(after(...color)).toEqual([...color, 255])
  })

  it('finds the colour of the screen from the edges', () => {
    const size = 40
    const data = new Uint8ClampedArray(size * size * 4)
    for (let i = 0; i < size * size; i += 1) {
      const [x, y] = [i % size, Math.floor(i / size)]
      data.set(x > 10 && x < 30 && y > 8 ? [90, 60, 40, 255] : [20, 180, 70, 255], i * 4)
    }
    expect(edgeColor(data, size, size)).toBe('#14b446')
  })
})
