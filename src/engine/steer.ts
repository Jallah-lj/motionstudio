import type { Gray } from './tracking'
import type { PictureCrop, PictureSteer } from './types'

/** Moving a picture inside its frame: steadying a shaking camera, and keeping somebody in view. */

export type SteerPath = NonNullable<PictureSteer['path']>

/** The steer as it is at a frame, counted from the video's first picture. */
export function steerAtFrame({ path, ...rest }: PictureSteer, at: number): PictureSteer {
  if (!path || path.length === 0) return { ...rest, x: 0, y: 0 }
  let [low, high] = [0, path.length - 1]
  if (at <= path[0].at) return { ...rest, x: path[0].x, y: path[0].y }
  if (at >= path[high].at) return { ...rest, x: path[high].x, y: path[high].y }
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (path[middle].at <= at) low = middle
    else high = middle
  }
  const [a, b] = [path[low], path[high]]
  const share = b.at > a.at ? (at - a.at) / (b.at - a.at) : 0
  return { ...rest, x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share }
}

export const retimeSteer = (steer: PictureSteer, by: number): PictureSteer => ({ ...steer, ...(steer.path ? { path: steer.path.map((point) => ({ ...point, at: point.at * by })) } : {}) })

// ---- Steadying ----

/** Blocks the picture is compared by. Most of them show what stands still, so the middle value is the camera. */
const ACROSS = 7
const DOWN = 5
const BLOCK = 12

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted.length === 0 ? 0 : sorted[sorted.length >> 1]
}

/** How far the whole picture moved between two small grey pictures, in their pixels. */
export function cameraMove(before: Gray, after: Gray, reach = 10): { x: number; y: number } {
  const { width, height } = before
  const [xs, ys]: [number[], number[]] = [[], []]
  const difference = (left: number, top: number, dx: number, dy: number) => {
    let sum = 0
    for (let y = 0; y < BLOCK; y += 1) {
      const [a, b] = [(top + y) * width + left, (top + y + dy) * width + left + dx]
      for (let x = 0; x < BLOCK; x += 1) sum += Math.abs(before.data[a + x] - after.data[b + x])
    }
    return sum
  }
  for (let row = 0; row < DOWN; row += 1) {
    for (let column = 0; column < ACROSS; column += 1) {
      const left = Math.round(reach + 1 + ((width - 2 * reach - BLOCK - 2) * column) / (ACROSS - 1))
      const top = Math.round(reach + 1 + ((height - 2 * reach - BLOCK - 2) * row) / (DOWN - 1))
      // Plain sky or wall looks the same wherever it is.
      let [sum, squares] = [0, 0]
      for (let y = 0; y < BLOCK; y += 1)
        for (let x = 0; x < BLOCK; x += 1) {
          const value = before.data[(top + y) * width + left + x]
          sum += value
          squares += value * value
        }
      const count = BLOCK * BLOCK
      if (squares / count - (sum / count) ** 2 < 40) continue
      let best = { dx: 0, dy: 0, off: difference(left, top, 0, 0) }
      for (let dy = -reach; dy <= reach; dy += 1)
        for (let dx = -reach; dx <= reach; dx += 1) {
          const off = difference(left, top, dx, dy)
          if (off < best.off) best = { dx, dy, off }
        }
      // Between the pixels: the lowest point of a curve through the neighbours.
      const fine = (low: number, high: number) => {
        const bend = low - 2 * best.off + high
        return bend > 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (low - high)) / bend)) : 0
      }
      const [inX, inY] = [Math.abs(best.dx) < reach, Math.abs(best.dy) < reach]
      xs.push(best.dx + (inX ? fine(difference(left, top, best.dx - 1, best.dy), difference(left, top, best.dx + 1, best.dy)) : 0))
      ys.push(best.dy + (inY ? fine(difference(left, top, best.dx, best.dy - 1), difference(left, top, best.dx, best.dy + 1)) : 0))
    }
  }
  return xs.length < 3 ? { x: 0, y: 0 } : { x: median(xs), y: median(ys) }
}

/** A soft average over `reach` values on either side. */
export function soften(values: readonly number[], reach: number): number[] {
  if (reach < 1) return [...values]
  const weights = Array.from({ length: Math.ceil(reach) * 2 + 1 }, (_, index) => Math.exp(-(((index - Math.ceil(reach)) / (reach / 2)) ** 2) / 2))
  const half = Math.ceil(reach)
  return values.map((_, index) => {
    let [sum, total] = [0, 0]
    for (let k = -half; k <= half; k += 1) {
      const at = index + k
      if (at < 0 || at >= values.length) continue
      sum += values[at] * weights[k + half]
      total += weights[k + half]
    }
    return sum / total
  })
}

/** Most a picture is enlarged to hide its moving edges. */
export const MOST_STEADY_ZOOM = 1.2

/**
 * What to add to the picture so that the camera glides. `moves` are the camera's
 * steps from frame to frame, in shares of the picture.
 */
export function steadyPath(moves: readonly { x: number; y: number }[], frames: readonly number[], reach: number): { path: SteerPath; zoom: number } {
  const way = { x: [0], y: [0] }
  for (const move of moves) {
    way.x.push(way.x[way.x.length - 1] + move.x)
    way.y.push(way.y[way.y.length - 1] + move.y)
  }
  const [smoothX, smoothY] = [soften(way.x, reach), soften(way.y, reach)]
  const off = way.x.map((x, index) => ({ x: smoothX[index] - x, y: smoothY[index] - way.y[index] }))
  const most = Math.max(...off.map(({ x, y }) => Math.max(Math.abs(x), Math.abs(y))))
  const zoom = Math.min(MOST_STEADY_ZOOM, 1 + most * 2 + 0.004)
  // No further than the enlarged picture reaches.
  const limit = (zoom - 1) / 2
  const clamp = (value: number) => Math.round(Math.max(-limit, Math.min(limit, value)) * 1e5) / 1e5
  return { zoom: Math.round(zoom * 1e4) / 1e4, path: off.map(({ x, y }, index) => ({ at: frames[index], x: clamp(x), y: clamp(y) })) }
}

// ---- Keeping somebody in view ----

/** How to move a cropped picture so that the subject is in the middle of what is seen, as far as the picture reaches. */
export function subjectPath(seen: readonly { at: number; x: number; y: number }[], crop: PictureCrop, reach: number): SteerPath {
  const middle = { x: (crop.left + 1 - crop.right) / 2, y: (crop.top + 1 - crop.bottom) / 2 }
  const inside = (value: number, least: number, most: number) => Math.round(Math.max(least, Math.min(most, value)) * 1e5) / 1e5
  const xs = soften(seen.map(({ x }) => x), reach)
  const ys = soften(seen.map(({ y }) => y), reach)
  return seen.map(({ at }, index) => ({ at, x: inside(middle.x - xs[index], -crop.right, crop.left), y: inside(middle.y - ys[index], -crop.bottom, crop.top) }))
}
