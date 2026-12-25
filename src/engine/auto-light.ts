import { clamp } from '../utils/math'
import { NEUTRAL_ADJUST } from './layer-looks'
import type { PictureAdjust } from './types'

/**
 * Settings that give a picture balanced light: a middle that isn't too dark or
 * bright, detail in shadows and highlights, and less of a colour cast. It stays
 * careful, so evening light still looks like evening. `pixels` are RGBA.
 */
export function autoLight(pixels: Uint8ClampedArray): PictureAdjust {
  const levels = new Uint32Array(256)
  let [red, blue, count] = [0, 0, 0]
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue
    const luma = 0.213 * pixels[i] + 0.715 * pixels[i + 1] + 0.072 * pixels[i + 2]
    levels[Math.round(luma)] += 1
    red += pixels[i]
    blue += pixels[i + 2]
    count += 1
  }
  if (count === 0) return NEUTRAL_ADJUST
  const at = (share: number) => {
    let seen = 0
    for (let level = 0; level < 256; level += 1) {
      seen += levels[level]
      if (seen >= count * share) return level / 255
    }
    return 1
  }
  const [dark, low, middle, high, bright] = [at(0.02), at(0.2), at(0.5), at(0.85), at(0.98)]
  const gain = clamp(0.45 / Math.max(0.05, middle), 0.75, 2.1)
  // What is already nearly white can't be made much brighter.
  const brightness = clamp((gain - 1) * 60, -20, gain > 1 ? 65 * clamp((1.15 - high) / 0.5, 0.25, 1) : 0)
  // Grass, sand and evening sun aren't mistakes: only a strong cast is taken back, and never all of it.
  const cast = (blue - red) / (blue + red + 1)
  // Contrast pushes everything below the middle down, which would take the light away again from a dark picture.
  const room = clamp(1 - (0.5 - middle * (1 + brightness * 0.008)) * 3, 0, 1)
  return {
    ...NEUTRAL_ADJUST,
    brightness: Math.round(brightness),
    contrast: Math.round(clamp((0.86 - (bright - dark)) * 70, 0, 35) * room),
    highlights: Math.round(-clamp((bright - 0.93) * 500, 0, 35)),
    shadows: Math.round(clamp((0.24 - low) * 220, 0, 45)),
    warmth: Math.round(clamp((cast - Math.sign(cast) * Math.min(Math.abs(cast), 0.12)) * 120, -18, 18)),
    saturation: 6,
  }
}
