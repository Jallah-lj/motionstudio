import { clamp } from '../utils/math'
import { NEUTRAL_ADJUST } from './layer-looks'
import type { PictureAdjust } from './types'

interface Colors {
  light: number
  /** How much light and dark differ. */
  contrast: number
  saturation: number
  /** Above 0 is redder than blue. */
  warm: number
  /** Above 0 is pinker, below greener. */
  pink: number
}

/** What a picture looks like as a whole; null when nothing in it can be seen. `pixels` are RGBA. */
export function measureColors(pixels: Uint8ClampedArray): Colors | null {
  let [count, light, squares, strength, red, green, blue] = [0, 0, 0, 0, 0, 0, 0]
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue
    const [r, g, b] = [pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255]
    const luma = 0.213 * r + 0.715 * g + 0.072 * b
    count += 1
    light += luma
    squares += luma * luma
    strength += Math.max(r, g, b) - Math.min(r, g, b)
    red += r
    green += g
    blue += b
  }
  if (count === 0) return null
  light /= count
  return {
    light,
    contrast: Math.sqrt(Math.max(0, squares / count - light * light)),
    saturation: strength / count,
    warm: (red - blue) / (red + blue + 0.01 * count),
    pink: ((red + blue) / 2 - green) / ((red + blue) / 2 + green + 0.01 * count),
  }
}

/** Behind a picture there may be one plain colour, which says nothing about contrast. */
const PLAIN = 0.03

/**
 * Settings that make a picture look as if it was taken in the light of what is behind it.
 * It goes part of the way only: someone's skin must not turn green in front of a forest.
 */
export function matchColors(picture: Uint8ClampedArray, behind: Uint8ClampedArray, current: PictureAdjust | null): PictureAdjust | null {
  const own = measureColors(picture)
  const target = measureColors(behind)
  if (!own || !target) return null
  const toward = (from: number, to: number, share: number) => 1 + (to / Math.max(0.02, from) - 1) * share
  const plain = target.contrast < PLAIN
  const light = clamp(toward(own.light, target.light, plain ? 0.12 : 0.45), 0.65, 1.5)
  return {
    ...(current ?? NEUTRAL_ADJUST),
    brightness: Math.round((light - 1) * 125),
    contrast: plain ? 0 : Math.round(clamp((toward(own.contrast * light, target.contrast, 0.4) - 1) * 125, -30, 25)),
    saturation: plain ? 0 : Math.round(clamp((toward(own.saturation, target.saturation, 0.45) - 1) * 100, -40, 25)),
    warmth: Math.round(clamp((target.warm - own.warm) * 90, -40, 40)),
    tint: Math.round(clamp((target.pink - own.pink) * 180, -25, 25)),
    highlights: 0,
    shadows: 0,
  }
}
