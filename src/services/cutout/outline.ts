import type { Point } from '../../utils/viewport'

/** The geometry behind the cutting pencil: lines that settle on real edges and follow what moves. Nothing here touches the page. */

/** How strongly the picture changes at every pixel, 0..255. */
export interface EdgeMap {
  width: number
  height: number
  values: Uint8Array
}

/** Brightness of every pixel, 0..255. */
export interface GrayPicture {
  width: number
  height: number
  values: Uint8Array
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const between = (a: Point, b: Point, share: number): Point => ({ x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share })

/** The strongest change of the three colours, so red on green of the same brightness counts too. */
export function findEdges(pixels: Uint8ClampedArray, width: number, height: number): EdgeMap {
  const values = new Uint8Array(width * height)
  const row = width * 4
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const at = y * row + x * 4
      let most = 0
      for (let c = at; c < at + 3; c += 1) {
        const across = pixels[c - row + 4] + 2 * pixels[c + 4] + pixels[c + row + 4] - pixels[c - row - 4] - 2 * pixels[c - 4] - pixels[c + row - 4]
        const down = pixels[c + row - 4] + 2 * pixels[c + row] + pixels[c + row + 4] - pixels[c - row - 4] - 2 * pixels[c - row] - pixels[c - row + 4]
        most = Math.max(most, across * across + down * down)
      }
      values[y * width + x] = Math.min(255, Math.sqrt(most) / 4)
    }
  }
  return { width, height, values }
}

export function toGray(pixels: Uint8ClampedArray, width: number, height: number): GrayPicture {
  const values = new Uint8Array(width * height)
  for (let i = 0; i < values.length; i += 1) values[i] = pixels[i * 4] * 0.299 + pixels[i * 4 + 1] * 0.587 + pixels[i * 4 + 2] * 0.114
  return { width, height, values }
}

/** The value between pixels. */
function sample({ width, height, values }: EdgeMap | GrayPicture, x: number, y: number): number {
  const cx = Math.min(width - 1.001, Math.max(0, x))
  const cy = Math.min(height - 1.001, Math.max(0, y))
  const left = Math.floor(cx)
  const top = Math.floor(cy)
  const fx = cx - left
  const fy = cy - top
  const at = top * width + left
  return (values[at] * (1 - fx) + values[at + 1] * fx) * (1 - fy) + (values[at + width] * (1 - fx) + values[at + width + 1] * fx) * fy
}

export function lineLength(points: readonly Point[], closed: boolean): number {
  let length = closed && points.length > 1 ? distance(points[points.length - 1], points[0]) : 0
  for (let i = 1; i < points.length; i += 1) length += distance(points[i - 1], points[i])
  return length
}

/** The same line with `count` points at equal distances. A closed line doesn't repeat its first point. */
export function resample(points: readonly Point[], count: number, closed: boolean): Point[] {
  const total = lineLength(points, closed)
  if (points.length < 2 || total === 0) return Array.from({ length: count }, () => ({ ...points[0] }))
  const step = total / (closed ? count : count - 1)
  const ends = closed ? [...points, points[0]] : points
  const result: Point[] = []
  let i = 1
  let passed = 0
  for (let n = 0; n < count; n += 1) {
    const wanted = n * step
    let part = distance(ends[i - 1], ends[i])
    while (passed + part < wanted && i < ends.length - 1) {
      passed += part
      i += 1
      part = distance(ends[i - 1], ends[i])
    }
    result.push(between(ends[i - 1], ends[i], part === 0 ? 0 : Math.min(1, (wanted - passed) / part)))
  }
  return result
}

export const resampleEvery = (points: readonly Point[], step: number, closed: boolean) => resample(points, Math.max(closed ? 3 : 2, Math.round(lineLength(points, closed) / step) + 1), closed)

/** Takes the shake of a hand out of a line; the ends of an open line stay. */
export function smooth(points: readonly Point[], times: number, closed: boolean): Point[] {
  let line = [...points]
  const { length } = line
  for (let t = 0; t < times; t += 1) {
    line = line.map((point, i) => {
      if (!closed && (i === 0 || i === length - 1)) return point
      const a = line[(i - 1 + length) % length]
      const b = line[(i + 1) % length]
      return { x: (a.x + 2 * point.x + b.x) / 4, y: (a.y + 2 * point.y + b.y) / 4 }
    })
  }
  return line
}

/** Directions square to the line, one for each point. */
function normals(points: readonly Point[], closed: boolean, span = 3): Point[] {
  const { length } = points
  const at = (i: number) => (closed ? points[(i + length) % length] : points[Math.min(length - 1, Math.max(0, i))])
  return points.map((_, i) => {
    const a = at(i - span)
    const b = at(i + span)
    const size = distance(a, b) || 1
    return { x: (b.y - a.y) / size, y: -(b.x - a.x) / size }
  })
}

const SIDE = 10
const WIDTH = SIDE * 2 + 1

/**
 * Moves every point sideways to where it costs least, up to `SIDE` steps each way. All
 * points are decided together (dynamic programming): a difference between neighbours costs
 * something too, so the line stays whole instead of jumping to whatever is good nearby.
 * `rate` fills in the cost of the places next to one point.
 */
function settle(points: readonly Point[], step: number, closed: boolean, stiffness: number, rate: (index: number, sideways: Point, costs: Float32Array) => void): Point[] {
  const { length } = points
  if (length < 3) return [...points]
  const sideways = normals(points, closed)
  // A closed line goes round a little further, so its start is decided like the rest.
  const extra = closed ? Math.min(length, 40) : 0
  const total = length + extra * 2
  const costs = Array.from(points, (_, i) => {
    const row = new Float32Array(WIDTH)
    rate(i, sideways[i], row)
    return row
  })
  const sums = new Float32Array(total * WIDTH)
  const from = new Int8Array(total * WIDTH)
  for (let n = 0; n < total; n += 1) {
    const row = n * WIDTH
    const own = costs[(n - extra + length) % length]
    for (let k = 0; k < WIDTH; k += 1) {
      let best = 0
      if (n > 0) {
        best = Infinity
        for (let j = Math.max(0, k - 2); j <= Math.min(WIDTH - 1, k + 2); j += 1) {
          const sum = sums[row - WIDTH + j] + stiffness * (k - j) * (k - j)
          if (sum < best) {
            best = sum
            from[row + k] = j - k
          }
        }
      }
      sums[row + k] = own[k] + best
    }
  }
  let k = 0
  for (let j = 1; j < WIDTH; j += 1) if (sums[(total - 1) * WIDTH + j] < sums[(total - 1) * WIDTH + k]) k = j
  const away = new Array<Point>(length)
  for (let n = total - 1; n >= 0; n -= 1) {
    const i = n - extra
    if (i >= 0 && i < length) {
      let fine = 0
      if (k > 0 && k < WIDTH - 1) {
        // The bottom of the curve through three neighbours lies between two places.
        const [a, b, c] = [costs[i][k - 1], costs[i][k], costs[i][k + 1]]
        if (a + c - 2 * b > 0.01) fine = Math.max(-0.5, Math.min(0.5, (a - c) / (2 * (a + c - 2 * b))))
      }
      away[i] = { x: (k - SIDE + fine) * step, y: 0 }
    }
    k += from[n * WIDTH + k]
  }
  // The movement is evened out, not the line: that would shrink it a little every time.
  return smooth(away, 2, closed).map(({ x }, i) => ({ x: points[i].x + sideways[i].x * x, y: points[i].y + sideways[i].y * x }))
}

/** How clear the edge is at every place, compared with what is near: soft edges count, plain areas (below about 24) don't. */
function rateEdges(edges: EdgeMap, { x, y }: Point, sideways: Point, step: number, weight: number, costs: Float32Array): void {
  let most = 0
  const strength = costs.map((_, k) => {
    const value = sample(edges, x + sideways.x * (k - SIDE) * step, y + sideways.y * (k - SIDE) * step)
    most = Math.max(most, value)
    return value
  })
  for (let k = 0; k < WIDTH; k += 1) costs[k] -= (weight * strength[k]) / (most + 24)
}

/** Moves a drawn line onto the clearest edge within `reach`. Where there is no edge it stays as drawn. */
export function snapToEdges(points: readonly Point[], edges: EdgeMap, reach: number, closed: boolean): Point[] {
  const step = reach / SIDE
  return settle(points, step, closed, 0.08, (i, sideways, costs) => {
    for (let k = 0; k < WIDTH; k += 1) costs[k] = 0.35 * ((k - SIDE) / SIDE) ** 2
    rateEdges(edges, points[i], sideways, step, 1, costs)
  })
}

/** The place on a line nearest to a point. */
export function nearestOnLine(points: readonly Point[], target: Point): { index: number; distance: number } {
  let index = 0
  let least = Infinity
  points.forEach((point, i) => {
    const away = distance(point, target)
    if (away < least) {
      least = away
      index = i
    }
  })
  return { index, distance: least }
}

/** Pulls one place of a closed line along; its neighbours up to `reach` follow, less and less. */
export function pullLine(points: readonly Point[], index: number, by: Point, reach: number): Point[] {
  const { length } = points
  const share = new Float32Array(length)
  share[index] = 1
  for (const way of [1, -1]) {
    let passed = 0
    for (let n = 1; n < length; n += 1) {
      const i = (index + way * n + length * 2) % length
      passed += distance(points[i], points[(i - way + length) % length])
      if (passed >= reach) break
      share[i] = Math.max(share[i], (1 + Math.cos((Math.PI * passed) / reach)) / 2)
    }
  }
  return points.map((point, i) => (share[i] === 0 ? point : { x: point.x + by.x * share[i], y: point.y + by.y * share[i] }))
}

function area(points: readonly Point[]): number {
  return points.reduce((sum, point, i) => {
    const next = points[(i + 1) % points.length]
    return sum + point.x * next.y - next.x * point.y
  }, 0)
}

/** Renumbers `line` so that each of its points is the one next to it in `like`. Both have the same number of points. */
export function matchOrder(line: readonly Point[], like: readonly Point[]): Point[] {
  const turned = Math.sign(area(line)) === Math.sign(area(like)) ? [...line] : [...line].reverse()
  const { length } = turned
  const middle = (points: readonly Point[]) => ({ x: points.reduce((sum, { x }) => sum + x, 0) / length, y: points.reduce((sum, { y }) => sum + y, 0) / length })
  const a = middle(turned)
  const b = middle(like)
  let shift = 0
  let least = Infinity
  for (let s = 0; s < length; s += 1) {
    let sum = 0
    for (let i = 0; i < length && sum < least; i += 4) {
      const point = turned[(i + s) % length]
      sum += (point.x - a.x - like[i].x + b.x) ** 2 + (point.y - a.y - like[i].y + b.y) ** 2
    }
    if (sum < least) {
      least = sum
      shift = s
    }
  }
  return turned.map((_, i) => turned[(i + shift) % length])
}

const SEARCH = 16
const PATCH = 6
/** Only every third point is looked up; the ones between follow. */
const EVERY = 3

/** How different two small squares are. Stops early when it is already worse than `limit`. */
function difference(before: GrayPicture, after: GrayPicture, x: number, y: number, dx: number, dy: number, limit: number): number {
  let sum = 0
  for (let v = -PATCH; v <= PATCH; v += 2) {
    const a = Math.min(before.height - 1, Math.max(0, y + v)) * before.width
    const b = Math.min(after.height - 1, Math.max(0, y + v + dy)) * after.width
    for (let u = -PATCH; u <= PATCH; u += 2) {
      sum += Math.abs(before.values[a + Math.min(before.width - 1, Math.max(0, x + u))] - after.values[b + Math.min(after.width - 1, Math.max(0, x + u + dx))])
    }
    if (sum > limit) return sum
  }
  return sum
}

function median(values: { value: number; weight: number }[]): number {
  values.sort((a, b) => a.value - b.value)
  const half = values.reduce((sum, { weight }) => sum + weight, 0) / 2
  let passed = 0
  for (const { value, weight } of values) {
    passed += weight
    if (passed >= half) return value
  }
  return 0
}

/** 1 inside a closed line, 0 outside. */
export function insideOf(line: readonly Point[], width: number, height: number): Uint8Array {
  const inside = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    const level = y + 0.5
    const crossings: number[] = []
    line.forEach((a, i) => {
      const b = line[(i + 1) % line.length]
      if (a.y < level !== b.y < level) crossings.push(a.x + ((level - a.y) / (b.y - a.y)) * (b.x - a.x))
    })
    crossings.sort((a, b) => a - b)
    for (let n = 0; n + 1 < crossings.length; n += 2) {
      const start = Math.max(0, Math.round(crossings[n]))
      const end = Math.min(width, Math.round(crossings[n + 1]))
      if (end > start) inside.fill(1, y * width + start, y * width + end)
    }
  }
  return inside
}

const WINDOWS = 40
const LEVELS = 12
const COLORS = LEVELS ** 3
const WINDOW_REACH = 26

/**
 * What the picture looks like on both sides of a line, learnt separately along it: next
 * to the hair other colours belong to the subject than next to the shoes.
 */
export class LineColors {
  private readonly own = Array.from({ length: WINDOWS }, () => new Float32Array(COLORS))
  private readonly other = Array.from({ length: WINDOWS }, () => new Float32Array(COLORS))
  private learnt = false

  /** `keep`: how much of what was known before still counts, for the subject and for what is behind it. */
  learn(line: readonly Point[], pixels: Uint8ClampedArray, width: number, height: number, keep: { own: number; other: number }): void {
    const inside = insideOf(line, width, height)
    for (let w = 0; w < WINDOWS; w += 1) {
      const { x, y } = line[Math.floor((w * line.length) / WINDOWS)]
      const seen = [new Float32Array(COLORS), new Float32Array(COLORS)]
      const count = [0, 0]
      for (let v = Math.max(0, Math.round(y) - WINDOW_REACH); v <= Math.min(height - 1, Math.round(y) + WINDOW_REACH); v += 1) {
        for (let u = Math.max(0, Math.round(x) - WINDOW_REACH); u <= Math.min(width - 1, Math.round(x) + WINDOW_REACH); u += 1) {
          const at = v * width + u
          const side = inside[at]
          seen[side][LineColors.colorAt(pixels, at)] += 1
          count[side] += 1
        }
      }
      ;[this.other[w], this.own[w]].forEach((known, side) => {
        const kept = !this.learnt ? 0 : count[side] < 30 ? 1 : side === 1 ? keep.own : keep.other
        for (let c = 0; c < COLORS; c += 1) known[c] = known[c] * kept + (1 - kept) * (seen[side][c] / Math.max(1, count[side]))
      })
    }
    this.learnt = true
  }

  /** How much a pixel looks like the subject near a point of the line, 0..1. */
  likeness(share: number, pixels: Uint8ClampedArray, at: number): number {
    const color = LineColors.colorAt(pixels, at)
    const place = share * WINDOWS
    const w = Math.floor(place) % WINDOWS
    const next = (w + 1) % WINDOWS
    const part = place - Math.floor(place)
    const own = this.own[w][color] * (1 - part) + this.own[next][color] * part
    const other = this.other[w][color] * (1 - part) + this.other[next][color] * part
    return (own + 0.002) / (own + other + 0.004)
  }

  private static colorAt(pixels: Uint8ClampedArray, at: number): number {
    const level = (value: number) => (value * LEVELS) >> 8
    return (level(pixels[at * 4]) * LEVELS + level(pixels[at * 4 + 1])) * LEVELS + level(pixels[at * 4 + 2])
  }
}

/** Takes out the small loops a line makes where it crosses itself, and spaces its points evenly again. */
export function untangle(line: readonly Point[]): Point[] {
  const { length } = line
  let points = [...line]
  const side = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  for (let i = 0; i < points.length - 2; i += 1) {
    const [a, b] = [points[i], points[i + 1]]
    // Backwards, so the largest loop that starts here is found first.
    for (let j = points.length - 1; j > i + 1; j -= 1) {
      const c = points[j]
      const d = points[(j + 1) % points.length]
      if (d === a || Math.max(c.x, d.x) < Math.min(a.x, b.x) || Math.min(c.x, d.x) > Math.max(a.x, b.x) || Math.max(c.y, d.y) < Math.min(a.y, b.y) || Math.min(c.y, d.y) > Math.max(a.y, b.y)) continue
      if (side(a, b, c) > 0 === side(a, b, d) > 0 || side(c, d, a) > 0 === side(c, d, b) > 0) continue
      if (j - i < points.length / 2) points.splice(i + 1, j - i)
      else points = points.slice(i + 1, j + 1)
      break
    }
  }
  return resample(points, length, true)
}

export interface FollowedPicture {
  pixels: Uint8ClampedArray
  gray: GrayPicture
  edges: EdgeMap
}

export function readPicture(pixels: Uint8ClampedArray, width: number, height: number): FollowedPicture {
  return { pixels, gray: toGray(pixels, width, height), edges: findEdges(pixels, width, height) }
}

/** Where each point of a line went, by looking up small squares just inside it again nearby. Neighbours outvote mistakes. */
function movement(line: readonly Point[], before: GrayPicture, after: GrayPicture): Point[] {
  const inward = Math.sign(area(line)) || 1
  const sideways = normals(line, true)
  const found: { x: number; y: number; weight: number }[] = []
  for (let i = 0; i < line.length; i += EVERY) {
    const x = Math.round(line[i].x - sideways[i].x * inward * (PATCH - 1))
    const y = Math.round(line[i].y - sideways[i].y * inward * (PATCH - 1))
    let best = { dx: 0, dy: 0, sum: difference(before, after, x, y, 0, 0, Infinity) }
    const attempt = (dx: number, dy: number) => {
      // Among equals, the shortest way wins.
      const away = Math.hypot(dx, dy) * 1.5
      const sum = difference(before, after, x, y, dx, dy, best.sum - away) + away
      if (sum < best.sum) best = { dx, dy, sum }
    }
    if (best.sum > 40) {
      for (let dy = -SEARCH; dy <= SEARCH; dy += 2) for (let dx = -SEARCH; dx <= SEARCH; dx += 2) attempt(dx, dy)
    }
    const { dx, dy } = best
    for (let v = -1; v <= 1; v += 1) for (let u = -1; u <= 1; u += 1) attempt(dx + u, dy + v)
    // A square without anything in it fits everywhere and says nothing.
    let low = 255
    let high = 0
    for (let v = -PATCH; v <= PATCH; v += 3) {
      for (let u = -PATCH; u <= PATCH; u += 3) {
        const value = sample(before, x + u, y + v)
        low = Math.min(low, value)
        high = Math.max(high, value)
      }
    }
    found.push({ x: best.dx, y: best.dy, weight: 0.02 + Math.min(1, (high - low) / 60) })
  }
  const { length } = found
  const whole = { x: median(found.map(({ x, weight }) => ({ value: x, weight }))), y: median(found.map(({ y, weight }) => ({ value: y, weight }))) }
  const voted = found.map((_, i) => {
    const near = Array.from({ length: 11 }, (__, n) => found[(i + n - 5 + length) % length])
    // Where little is known, the movement of the whole line counts.
    return {
      x: median([...near.map(({ x, weight }) => ({ value: x, weight })), { value: whole.x, weight: 0.8 }]),
      y: median([...near.map(({ y, weight }) => ({ value: y, weight })), { value: whole.y, weight: 0.8 }]),
    }
  })
  const even = smooth(voted, 4, true)
  return line.map((_, i) => {
    const at = i / EVERY
    const a = Math.floor(at)
    return between(even[a % length], even[(a + 1) % length], at - a)
  })
}

/**
 * The drawn shape moved, turned, stretched and slanted to lie as well as possible on the
 * line it became (least squares).
 */
export function fitShape(drawn: readonly Point[], line: readonly Point[]): Point[] {
  const target = matchOrder(line, drawn)
  const center = (points: readonly Point[]) => ({ x: points.reduce((sum, { x }) => sum + x, 0) / points.length, y: points.reduce((sum, { y }) => sum + y, 0) / points.length })
  const from = center(drawn)
  const to = center(target)
  let [xx, xy, yy, ux, uy, vx, vy] = [0, 0, 0, 0, 0, 0, 0]
  drawn.forEach((point, i) => {
    const x = point.x - from.x
    const y = point.y - from.y
    const u = target[i].x - to.x
    const v = target[i].y - to.y
    xx += x * x
    xy += x * y
    yy += y * y
    ux += u * x
    uy += u * y
    vx += v * x
    vy += v * y
  })
  const size = xx * yy - xy * xy
  if (size < 1) return target
  const [a, b, c, d] = [(ux * yy - uy * xy) / size, (uy * xx - ux * xy) / size, (vx * yy - vy * xy) / size, (vy * xx - vx * xy) / size]
  return drawn.map(({ x, y }) => ({ x: to.x + a * (x - from.x) + b * (y - from.y), y: to.y + c * (x - from.x) + d * (y - from.y) }))
}

/**
 * Where a closed line went from one picture of a video to the next: first along with the
 * movement, then to where the subject's colours end, and last onto the edge itself. Where none of that is clear, the shape that was drawn decides.
 */
export function followLine(line: readonly Point[], before: FollowedPicture, after: FollowedPicture, colors: LineColors, drawn: readonly Point[]): Point[] {
  const { width, height } = after.gray
  const by = movement(line, before.gray, after.gray)
  const moved = line.map(({ x, y }, i) => ({ x: x + by[i].x, y: y + by[i].y }))
  const outward = Math.sign(area(moved)) || 1
  const step = 1.2
  const shape = fitShape(drawn, moved)
  const placed = settle(moved, step, true, 0.05, (i, sideways, costs) => {
    const near = shape[nearestOnLine(shape, moved[i]).index]
    // Far from the drawn shape, something really moved; the pull doesn't grow any more.
    const home = Math.max(-SIDE, Math.min(SIDE, ((near.x - moved[i].x) * sideways.x + (near.y - moved[i].y) * sideways.y) / step))
    const subject = new Float32Array(WIDTH)
    for (let k = 0; k < WIDTH; k += 1) {
      const x = Math.min(width - 1, Math.max(0, Math.round(moved[i].x + sideways.x * (k - SIDE) * step)))
      const y = Math.min(height - 1, Math.max(0, Math.round(moved[i].y + sideways.y * (k - SIDE) * step)))
      subject[k] = colors.likeness(i / moved.length, after.pixels, y * width + x)
    }
    // Everything on the inner side should look like the subject, everything on the outer side should not.
    let wrong = 0
    for (let k = 0; k < WIDTH; k += 1) wrong += outward > 0 ? subject[k] : 1 - subject[k]
    for (let k = 0; k < WIDTH; k += 1) {
      wrong += (outward > 0 ? 1 : -1) * (1 - 2 * subject[k])
      costs[k] = (wrong * 2.4) / WIDTH + 0.15 * ((k - SIDE) / SIDE) ** 2 + 0.3 * ((k - SIDE - home) / SIDE) ** 2
    }
    rateEdges(after.edges, moved[i], sideways, step, 0.35, costs)
  })
  return untangle(placed)
}

/** Draws a closed line as a shape. `scale` is from the line's pixels to the canvas's. */
export function traceShape(context: Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'closePath'>, points: readonly Point[], scale = 1, dx = 0): void {
  context.beginPath()
  points.forEach(({ x, y }, i) => (i === 0 ? context.moveTo(x * scale + dx, y * scale) : context.lineTo(x * scale + dx, y * scale)))
  context.closePath()
}

/** Fills the inside of a closed line, with an edge that is `soft` pixels wide. */
export function fillShape(context: CanvasRenderingContext2D, points: readonly Point[], scale: number, soft: number): void {
  context.save()
  context.fillStyle = '#000000'
  if (soft < 0.3) {
    traceShape(context, points, scale)
    context.fill()
  } else {
    // The shape is drawn beside the canvas and only its shadow lands on it: a blur that every browser can do.
    const away = context.canvas.width * 2
    context.shadowColor = '#000000'
    context.shadowBlur = soft * 2
    context.shadowOffsetX = away
    traceShape(context, points, scale, -away)
    context.fill()
  }
  context.restore()
}
