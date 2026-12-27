import { describe, expect, it } from 'vitest'
import { canKeepCovering, coversCanvas, croppedOpen, cropToCover, fillCanvas } from '../../src/engine/canvas-cover'
import { layerBounds } from '../../src/engine/geometry'
import { createVideoLayer } from '../../src/engine/project-factory'
import type { VideoAsset, VideoLayer } from '../../src/engine/types'

const portrait = { width: 1080, height: 1920 }
const asset: VideoAsset = { id: 'v', name: 'Clip', mimeType: 'video/mp4', width: 1080, height: 1920, durationSeconds: 4, hasSound: false, size: 10 }
const layer = createVideoLayer(asset, 'Clip', 0, { ...portrait, fps: 30 })
const crop = (sides: Partial<NonNullable<VideoLayer['crop']>>) => ({ left: 0, top: 0, right: 0, bottom: 0, radius: 0, ...sides })
const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(0.01)

describe('keeping the canvas covered', () => {
  it('enlarges what a crop leaves, and shrinks it again without the crop', () => {
    expect(canKeepCovering(layer, portrait)).toBe(true)
    const cropped = { ...layer, ...cropToCover(layer, crop({ left: 0.4 }), portrait) } as VideoLayer
    expect(cropped.width).toBeGreaterThan(layer.width)
    expect(coversCanvas(cropped, portrait)).toBe(true)
    const back = { ...cropped, ...cropToCover(cropped, null, portrait) } as VideoLayer
    near(back.width, layer.width)
    near(back.x, layer.x)
    near(back.y, layer.y)
  })

  it('keeps the shape of the picture', () => {
    const cropped = { ...layer, ...cropToCover(layer, crop({ top: 0.3, right: 0.2 }), portrait) } as VideoLayer
    near(cropped.width / cropped.height, layer.width / layer.height)
  })

  it('fills the canvas from a crop that left it open', () => {
    const open = { ...layer, crop: crop({ right: 0.4 }) } as VideoLayer
    expect(croppedOpen(open, portrait)).toBe(true)
    const filled = { ...open, ...fillCanvas(open, portrait) } as VideoLayer
    expect(coversCanvas(filled, portrait)).toBe(true)
    expect(croppedOpen(filled, portrait)).toBe(false)
  })

  it('leaves small and round pictures alone', () => {
    expect(canKeepCovering({ ...layer, width: 300, height: 500 }, portrait)).toBe(false)
    expect(croppedOpen({ ...layer, crop: crop({ left: 0.2, radius: 1 }) }, portrait)).toBe(false)
    expect(layerBounds(layer).width).toBeGreaterThanOrEqual(1080)
  })
})
