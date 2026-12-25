import { describe, expect, it } from 'vitest'
import { autoLight } from '../../src/engine/auto-light'
import { LOOKS, NEUTRAL_ADJUST, sanitizeAdjust } from '../../src/engine/layer-looks'
import { createProject, createVideoLayer } from '../../src/engine/project-factory'
import { parseProjectData } from '../../src/engine/project-serializer'

/** A ramp from `from` to `to` in one colour. */
function picture(from: number, to: number, tint: [number, number, number] = [1, 1, 1]) {
  return new Uint8ClampedArray(Array.from({ length: 1000 }, (_, i) => [...tint.map((part) => (from + ((to - from) * i) / 999) * part), 255]).flat())
}

describe('fixing the light', () => {
  it('brightens dark pictures, calms glaring ones and leaves good ones nearly alone', () => {
    const dark = autoLight(picture(0, 90))
    expect(dark.brightness).toBeGreaterThan(15)
    expect(dark.shadows).toBeGreaterThan(10)
    // Contrast must not take the light away again.
    expect(dark.contrast).toBeLessThan(15)
    const glaring = autoLight(picture(140, 255))
    expect(glaring.brightness).toBeLessThan(-5)
    expect(glaring.highlights).toBeLessThan(0)
    const good = autoLight(picture(12, 235))
    expect(Math.abs(good.brightness)).toBeLessThan(8)
    expect(good.warmth).toBe(0)
  })

  it('takes back part of a strong colour cast only', () => {
    expect(autoLight(picture(20, 230, [0.6, 0.8, 1])).warmth).toBeGreaterThan(5)
    expect(autoLight(picture(20, 230, [1, 0.8, 0.5])).warmth).toBeLessThan(-5)
    expect(autoLight(picture(20, 230, [1, 0.95, 0.88])).warmth).toBe(0)
  })

  it('has nothing to say about an empty picture', () => {
    expect(autoLight(new Uint8ClampedArray(400))).toEqual(NEUTRAL_ADJUST)
  })
})

describe('looks', () => {
  it('are all within range, so the chosen one stays marked', () => {
    for (const { adjust } of LOOKS) if (adjust) expect(JSON.stringify(sanitizeAdjust(adjust))).toBe(JSON.stringify(adjust))
    expect(new Set(LOOKS.map(({ id }) => id)).size).toBe(LOOKS.length)
  })

  it('opens projects from before the newer controls', () => {
    const project = createProject()
    const asset = { id: 'v', name: 'v', mimeType: 'video/mp4' as const, width: 10, height: 10, durationSeconds: 2, hasSound: false, size: 1 }
    const { smooth, ...layer } = createVideoLayer(asset, 'v', 0, project)
    expect(smooth).toBe(true)
    const old = { ...project, videoAssets: [asset], scenes: [{ ...project.scenes[0], layers: [{ ...layer, adjust: { brightness: 10, contrast: 0, saturation: 0, warmth: 0, vignette: 0, blur: 0 } }] }] }
    const result = parseProjectData(JSON.parse(JSON.stringify(old)))
    expect(result.ok && result.project.scenes[0].layers[0]).toMatchObject({ smooth: true, adjust: { ...NEUTRAL_ADJUST, brightness: 10 } })
  })
})
