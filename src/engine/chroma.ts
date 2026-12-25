import type { ChromaKey } from './types'

/** Green-screen maths, shared by the graphics-card version and the plain one (render/chroma-key.ts). */

/** Colour without its brightness, so shadows on the screen disappear too. */
function chroma(r: number, g: number, b: number): [number, number] {
  return [-0.169 * r - 0.331 * g + 0.5 * b, 0.5 * r - 0.419 * g - 0.081 * b]
}

export interface KeySettings {
  rgb: [number, number, number]
  chroma: [number, number]
  /** Closer than this disappears, further than `solid` stays. */
  clear: number
  solid: number
  /** Position of the screen's strongest channel, whose glow is taken off the subject. */
  channel: 0 | 1 | 2
}

export function keySettings(key: ChromaKey): KeySettings {
  const value = Number.parseInt(key.color.slice(1), 16)
  const rgb: [number, number, number] = [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255]
  const clear = (key.tolerance / 100) * 0.45
  return { rgb, chroma: chroma(...rgb), clear, solid: clear + 0.01 + (key.softness / 100) * 0.3, channel: rgb.indexOf(Math.max(...rgb)) as 0 | 1 | 2 }
}

const smoothstep = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** Changes RGBA pixels in place. */
export function keyPixels(data: Uint8ClampedArray, settings: KeySettings): void {
  const { chroma: target, clear, solid, channel } = settings
  for (let i = 0; i < data.length; i += 4) {
    const [cb, cr] = chroma(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255)
    const distance = Math.hypot(cb - target[0], cr - target[1])
    const others = Math.max(data[i + ((channel + 1) % 3)], data[i + ((channel + 2) % 3)])
    const spill = 1 - smoothstep(clear, solid + 0.2, distance)
    const strongest = data[i + channel]
    data[i + channel] = strongest - Math.max(0, strongest - others) * spill
    data[i + 3] *= smoothstep(clear, solid, distance)
  }
}

export const KEY_SHADER = `precision mediump float;
varying vec2 at;
uniform sampler2D picture;
uniform vec2 target;
uniform vec2 range;
uniform vec3 channel;
void main() {
  vec4 color = texture2D(picture, at);
  vec2 cbcr = vec2(dot(color.rgb, vec3(-0.169, -0.331, 0.5)), dot(color.rgb, vec3(0.5, -0.419, -0.081)));
  float distance = length(cbcr - target);
  float strongest = dot(color.rgb, channel);
  vec3 rest = color.rgb * (1.0 - channel);
  float others = max(rest.r, max(rest.g, rest.b));
  float spill = 1.0 - smoothstep(range.x, range.y + 0.2, distance);
  color.rgb -= channel * max(0.0, strongest - others) * spill;
  float alpha = color.a * smoothstep(range.x, range.y, distance);
  gl_FragColor = vec4(color.rgb * alpha, alpha);
}`

/** The most common colour along the edges of a picture, which is where a screen shows. */
export function edgeColor(data: Uint8ClampedArray, width: number, height: number): string {
  const buckets = new Map<number, { count: number; sum: [number, number, number] }>()
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      // The bottom is left out: that is where the subject stands.
      if (x > width * 0.1 && x < width * 0.9 && y > height * 0.1) continue
      const i = (y * width + x) * 4
      const bucket = ((data[i] >> 5) << 6) | ((data[i + 1] >> 5) << 3) | (data[i + 2] >> 5)
      const entry = buckets.get(bucket) ?? { count: 0, sum: [0, 0, 0] }
      entry.count += 1
      for (const channel of [0, 1, 2] as const) entry.sum[channel] += data[i + channel]
      buckets.set(bucket, entry)
    }
  }
  const best = [...buckets.values()].reduce((a, b) => (b.count > a.count ? b : a))
  return `#${best.sum.map((sum) => Math.round(sum / best.count).toString(16).padStart(2, '0')).join('')}`
}
