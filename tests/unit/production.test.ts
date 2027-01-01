import { describe, expect, it } from 'vitest'
import { cinemaFrameOf, isCinemaBar, withCinemaFrame } from '../../src/engine/cinema-frame'
import { creditRoll, readCredits } from '../../src/engine/credit-roll'
import { gainFor, LoudnessMeter } from '../../src/engine/loudness'
import { buildProduction, chapterList, checksOf, productionSeconds, shotListCsv, shotsOf } from '../../src/engine/production'
import { PRODUCTION_KINDS } from '../../src/engine/production-kinds'
import { LOOKS } from '../../src/engine/layer-looks'
import { photoSlots, replacePictures } from '../../src/engine/picture-frames'
import { projectSchema } from '../../src/engine/project-schema'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import { rippleDelete } from '../../src/engine/ripple-operations'
import { readSubtitles, toSrt, toVtt } from '../../src/engine/subtitle-files'
import { LAYER_SETS } from '../../src/engine/title-sets'
import { clippingOf, scopeCounts } from '../../src/render/scopes'

const options = { title: 'The Long Road', by: 'Mocha Films', length: 1, fps: 24, width: 1920, height: 1080, frame: 2.39 }
const build = (kind: string, more = {}) => buildProduction({ ...options, kind, ...more })

describe('productions', () => {
  it.each(PRODUCTION_KINDS.map((kind) => [kind.id, kind] as const))('%s is laid out from beginning to end', (id, kind) => {
    for (const size of [{ width: 1920, height: 1080 }, { width: 1080, height: 1920 }]) {
      const project = build(id, size)
      const [scene] = project.scenes
      expect(projectSchema.safeParse(project).error).toBeUndefined()
      expect(scene.plan!.chapters.map(({ name }) => name)).toEqual([...kind.parts.map(({ name }) => name), 'Credits'])
      const shots = shotsOf(scene)
      expect(shots).toHaveLength(photoSlots(scene.layers).length)
      // No moment without a picture until the credits.
      const end = Math.round(productionSeconds(kind) * 24)
      let covered = 0
      for (const { layer } of shots) {
        expect(layer.inFrame).toBeLessThanOrEqual(covered)
        covered = Math.max(covered, layer.outFrame!)
      }
      expect(Math.abs(covered - end)).toBeLessThan(shots.length)
      expect(Math.max(...scene.layers.map(({ outFrame }) => outFrame ?? 0))).toBeLessThanOrEqual(scene.durationFrames)
    }
    expect(LOOKS.some((look) => look.id === kind.look)).toBe(true)
    expect(LAYER_SETS.some((set) => set.id === kind.names)).toBe(true)
  })

  it('keeps its plan in the saved file', () => {
    const project = build('wedding')
    const loaded = deserializeProject(serializeProject(project))
    expect(loaded.ok && loaded.project.scenes[0].plan).toEqual(project.scenes[0].plan)
  })

  it('knows which shots are filmed, and keeps a shot when its picture comes', () => {
    const project = build('news')
    const [first] = shotsOf(project.scenes[0])
    expect(first.filled).toBe(false)
    const filled = replacePictures(project, project.scenes[0].id, new Map([[first.layerId, { id: 'mine', name: 'a.jpg', mimeType: 'image/png', width: 400, height: 300, dataUrl: 'data:image/png;base64,AA==' }]]))
    expect(shotsOf(filled.scenes[0])[0]).toMatchObject({ layerId: first.layerId, filled: true })
    expect(checksOf(filled, filled.scenes[0]).find(({ id }) => id === 'pictures')!.done).toBe(false)
    expect(checksOf(filled, filled.scenes[0]).find(({ id }) => id === 'credits')!.done).toBe(true)
  })

  it('moves the later parts when a shot is deleted', () => {
    const project = build('commercial')
    const [scene] = project.scenes
    const [first] = shotsOf(scene)
    const length = first.layer.outFrame! - first.layer.inFrame
    const next = rippleDelete(scene, [first.layerId], project)
    expect(next.plan!.chapters[0].frame).toBe(0)
    expect(next.plan!.chapters[1].frame).toBe(scene.plan!.chapters[1].frame - length)
    expect(shotsOf(next)).toHaveLength(shotsOf(scene).length - 1)
  })

  it('writes chapters and a shot list', () => {
    expect(chapterList([{ id: 'a', name: 'Start', frame: 12 }, { id: 'b', name: 'End', frame: 24 * 3725 }], 24)).toBe('0:00 Start\n1:02:05 End')
    const project = build('travel')
    project.scenes[0].plan!.shots[0].what = '=SUM(1) "x"'
    const csv = shotListCsv(project.scenes[0], 24)
    expect(csv).toContain('"\'=SUM(1) ""x"""')
    expect(csv.trim().split('\r\n')).toHaveLength(shotsOf(project.scenes[0]).length + 1)
  })
})

describe('cinema frame', () => {
  it.each([[1920, 1080, 2.39], [1920, 1080, 4 / 3], [1080, 1920, 1]])('%i × %i shows %f', (width, height, ratio) => {
    const layers = withCinemaFrame([], { width, height }, ratio)
    expect(layers).toHaveLength(2)
    expect(cinemaFrameOf(layers, { width, height })).toBeCloseTo(ratio, 1)
    expect(withCinemaFrame(layers, { width, height }, null)).toHaveLength(0)
    expect(withCinemaFrame(layers, { width, height }, 2).filter(isCinemaBar)).toHaveLength(2)
  })
})

describe('credits', () => {
  it('reads roles, names and headings', () => {
    expect(readCredits('Director: Ama\n\nWith')).toEqual([{ role: 'Director', name: 'Ama' }, { role: '', name: '' }, { role: '', name: 'With' }])
  })
  it('rolls every line past the screen', () => {
    const roll = creditRoll(Array.from({ length: 60 }, (_, index) => `Role ${index}: Name`).join('\n'), { width: 1920, height: 1080, fps: 24 }, 0, 1000).slice(1)
    for (const layer of roll) {
      const track = layer.animation.tracks.y!
      expect(track[0].value).toBeGreaterThanOrEqual(1080)
      expect(track.at(-1)!.value + layer.height).toBeLessThan(0)
    }
  })
})

describe('subtitle files', () => {
  const cues = [{ start: 24, end: 60, text: 'Hello\nthere' }, { start: 24 * 3661, end: 24 * 3663, text: 'Later' }]
  it('go out and come back', () => {
    expect(toSrt(cues, 24)).toContain('01:01:01,000 --> 01:01:03,000')
    expect(readSubtitles(toSrt(cues, 24), 24)).toEqual(cues)
    expect(readSubtitles(toVtt(cues, 24), 24)).toEqual(cues)
  })
  it('leaves out formatting and broken parts', () => {
    expect(readSubtitles('\ufeffWEBVTT\n\nNOTE hi\n\n00:01.000 --> 00:02.500 align:start\n<b>Bold</b>\n\n00:05.000 --> 00:04.000\nBackwards', 10)).toEqual([{ start: 10, end: 25, text: 'Bold' }])
  })
})

describe('loudness', () => {
  const tone = (rate: number, seconds: number, level: number) => Float32Array.from({ length: rate * seconds }, (_, i) => level * Math.sin((2 * Math.PI * 997 * i) / rate))
  it.each([44_100, 48_000])('measures a full scale tone as the standard says, at %i Hz', (rate) => {
    const meter = new LoudnessMeter(rate, 1)
    const sound = tone(rate, 5, 1)
    meter.add([sound.subarray(0, 70_000)])
    meter.add([sound.subarray(70_000)])
    expect(meter.result().lufs).toBeCloseTo(-3.01, 1)
    expect(meter.result().peak).toBeCloseTo(0, 1)
  })
  it('does not count silence', () => {
    const loud = tone(48_000, 5, 0.1)
    const sound = new Float32Array(48_000 * 15)
    sound.set(loud, 48_000 * 5)
    const meter = new LoudnessMeter(48_000, 2)
    meter.add([sound, sound])
    expect(meter.result().lufs).toBeCloseTo(-20, 0)
  })
  it('stops before it distorts', () => {
    expect(gainFor({ lufs: null, peak: -120 }, -14)).toBeNull()
    expect(gainFor({ lufs: -20, peak: -10 }, -14)).toEqual({ gain: expect.closeTo(1.995, 2), held: false })
    expect(gainFor({ lufs: -20, peak: -3 }, -14)).toEqual({ gain: expect.closeTo(1.259, 2), held: true })
  })
})

describe('scopes', () => {
  const picture = (r: number, g: number, b: number) => ({ width: 4, height: 4, data: new Uint8ClampedArray(Array.from({ length: 16 }, () => [r, g, b, 255]).flat()) })
  it('finds lost detail', () => {
    expect(clippingOf(picture(0, 0, 0).data)).toEqual({ dark: 1, light: 0 })
    expect(clippingOf(picture(128, 128, 128).data)).toEqual({ dark: 0, light: 0 })
  })
  it('puts grey in the middle of the colour scope and white at the top of the waveform', () => {
    const vector = scopeCounts('vector', picture(128, 128, 128), 21, 21)
    expect(vector[(10 * 21 + 10) * 3]).toBeGreaterThan(0)
    const wave = scopeCounts('waveform', picture(255, 255, 255), 8, 10)
    expect(wave.slice(0, 24).some((value) => value > 0)).toBe(true)
    expect(wave.slice(24).every((value) => value === 0)).toBe(true)
  })
})
