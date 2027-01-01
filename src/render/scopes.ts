/** The instruments colourists read: brightness, the three colours, and where colour points. */

export const SCOPES = [
  { id: 'waveform', name: 'Brightness' },
  { id: 'parade', name: 'RGB' },
  { id: 'vector', name: 'Colour' },
] as const
export type ScopeId = (typeof SCOPES)[number]['id']

/** Share of pixels at or beyond the ends, where no detail is left. */
export interface Clipping {
  dark: number
  light: number
}

const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b

export function clippingOf(data: Uint8ClampedArray): Clipping {
  let dark = 0
  let light = 0
  const count = data.length / 4
  for (let i = 0; i < data.length; i += 4) {
    const value = luma(data[i], data[i + 1], data[i + 2])
    if (value <= 2) dark += 1
    else if (value >= 253) light += 1
  }
  return { dark: dark / count, light: light / count }
}

/** Counts how often each place on the scope is hit: `[red, green, blue]` for every pixel of it. */
export function scopeCounts(kind: ScopeId, { data, width, height }: Pick<ImageData, 'data' | 'width' | 'height'>, w: number, h: number): Float32Array {
  const counts = new Float32Array(w * h * 3)
  const hit = (x: number, y: number, channel: number, amount = 1) => {
    const column = Math.min(w - 1, Math.max(0, Math.round(x)))
    const row = Math.min(h - 1, Math.max(0, Math.round(y)))
    counts[(row * w + column) * 3 + channel] += amount
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
      if (kind === 'waveform') {
        const row = (1 - luma(r, g, b) / 255) * (h - 1)
        for (let channel = 0; channel < 3; channel += 1) hit((x / width) * w, row, channel)
      } else if (kind === 'parade') {
        ;[r, g, b].forEach((value, channel) => hit(((channel + (x / width) * 0.96 + 0.02) * w) / 3, (1 - value / 255) * (h - 1), channel))
      } else {
        const light = luma(r, g, b)
        // Blue to the right and red up, as on a vectorscope.
        const [u, v] = [(b - light) / 1.8556 / 127.5, (r - light) / 1.5748 / 127.5]
        const radius = h * 0.48
        ;[r, g, b].forEach((value, channel) => hit((w - 1) / 2 + u * radius, (h - 1) / 2 - v * radius, channel, 0.25 + value / 255))
      }
    }
  }
  return counts
}

export function drawScope(context: CanvasRenderingContext2D, kind: ScopeId, picture: Pick<ImageData, 'data' | 'width' | 'height'>): void {
  const { width: w, height: h } = context.canvas
  const counts = scopeCounts(kind, picture, w, h)
  const gain = (kind === 'vector' ? 9 : 340) * (w / Math.max(1, picture.width)) ** 0.5
  const image = context.createImageData(w, h)
  for (let i = 0; i < w * h; i += 1) {
    for (let channel = 0; channel < 3; channel += 1) image.data[i * 4 + channel] = 255 * (1 - Math.exp((-counts[i * 3 + channel] * gain) / picture.height))
    image.data[i * 4 + 3] = 255
  }
  context.putImageData(image, 0, 0)
  context.strokeStyle = 'rgba(255, 255, 255, 0.16)'
  context.lineWidth = 1
  context.beginPath()
  if (kind === 'vector') {
    for (const share of [0.24, 0.48]) {
      context.moveTo(w / 2 + h * share, h / 2)
      context.arc(w / 2, h / 2, h * share, 0, Math.PI * 2)
    }
    // Skin of every shade lies along this line.
    const angle = (123 * Math.PI) / 180
    context.moveTo(w / 2, h / 2)
    context.lineTo(w / 2 + Math.cos(angle) * h * 0.48, h / 2 - Math.sin(angle) * h * 0.48)
  } else {
    for (const share of [0, 0.25, 0.5, 0.75, 1]) {
      context.moveTo(0, Math.min(h - 0.5, Math.max(0.5, share * h)))
      context.lineTo(w, Math.min(h - 0.5, Math.max(0.5, share * h)))
    }
  }
  context.stroke()
}
