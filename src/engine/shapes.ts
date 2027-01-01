import { createLayer, createShapeLayer } from './project-factory'
import type { Layer, ShapeId } from './types'

type Point = [number, number]
/** A corner of a shape with the handles of the curves that arrive and leave, relative to it. */
interface Vertex {
  v: Point
  i: Point
  o: Point
}

const corner = (x: number, y: number): Vertex => ({ v: [x, y], i: [0, 0], o: [0, 0] })
const polygon = (...points: Point[]) => points.map(([x, y]) => corner(x, y))
const curve = (x: number, y: number, ix: number, iy: number, ox: number, oy: number): Vertex => ({ v: [x, y], i: [ix, iy], o: [ox, oy] })

/** Points around a centre, the first one at the top. `inner` pulls every second one in. */
function around(count: number, inner = 1, turn = 0): Vertex[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2 - Math.PI / 2 + turn
    const radius = index % 2 === 1 ? inner : 1
    return corner(Math.cos(angle) * radius, Math.sin(angle) * radius)
  })
}

/** Round petals: every point bulges out to the next one. */
function petals(count: number, bulge: number): Vertex[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2 - Math.PI / 2
    const along = (sign: number): Point => [Math.cos(angle) * bulge - Math.sin(angle) * bulge * 0.35 * sign, Math.sin(angle) * bulge + Math.cos(angle) * bulge * 0.35 * sign]
    return { v: [Math.cos(angle), Math.sin(angle)], i: along(-1), o: along(1) }
  })
}

const OUTLINES: Record<ShapeId, Vertex[]> = {
  triangle: polygon([50, 0], [100, 100], [0, 100]),
  'right-triangle': polygon([0, 0], [100, 100], [0, 100]),
  diamond: polygon([50, 0], [100, 50], [50, 100], [0, 50]),
  pentagon: around(5),
  hexagon: around(6, 1, Math.PI / 6),
  octagon: around(8, 1, Math.PI / 8),
  parallelogram: polygon([25, 0], [100, 0], [75, 100], [0, 100]),
  star: around(10, 0.42),
  sparkle: around(8, 0.3),
  burst: around(24, 0.82),
  heart: [curve(50, 25, 0, -14, 0, -14), curve(76, 0, -14, 0, 15, 0), curve(100, 31, 0, -18, 0, 28), curve(50, 100, 14, -10, -14, -10), curve(0, 31, 0, 28, 0, -18), curve(24, 0, -15, 0, 14, 0)],
  arrow: polygon([0, 30], [58, 30], [58, 0], [100, 50], [58, 100], [58, 70], [0, 70]),
  'double-arrow': polygon([0, 50], [26, 0], [26, 32], [74, 32], [74, 0], [100, 50], [74, 100], [74, 68], [26, 68], [26, 100]),
  chevron: polygon([0, 0], [55, 0], [100, 50], [55, 100], [0, 100], [45, 50]),
  plus: polygon([34, 0], [66, 0], [66, 34], [100, 34], [100, 66], [66, 66], [66, 100], [34, 100], [34, 66], [0, 66], [0, 34], [34, 34]),
  check: polygon([0, 55], [15, 38], [37, 62], [85, 0], [100, 15], [38, 100]),
  speech: [curve(12, 0, -7, 0, 0, 0), curve(88, 0, 0, 0, 7, 0), curve(100, 15, 0, -8, 0, 0), curve(100, 62, 0, 0, 0, 8), curve(88, 77, 7, 0, 0, 0), corner(44, 77), corner(20, 100), corner(24, 77), curve(12, 77, 0, 0, -7, 0), curve(0, 62, 0, 8, 0, 0), curve(0, 15, 0, 0, 0, -8)],
  cloud: [curve(20, 100, 0, 0, -28, 0), curve(17, 45, -22, 2, 0, -24), curve(48, 14, -20, 2, 9, -24), curve(82, 40, -4, -30, 24, 2), curve(80, 100, 28, 0, 0, 0)],
  'half-circle': [curve(0, 100, 0, 0, 0, -55), curve(50, 0, -28, 0, 28, 0), curve(100, 100, 0, -55, 0, 0)],
  drop: [corner(50, 0), curve(100, 66, 0, -20, 0, 19), curve(50, 100, 28, 0, -28, 0), curve(0, 66, 0, 19, 0, -20)],
  moon: [curve(66, 0, 0, 0, -40, 8), curve(66, 100, -40, -8, 0, 0), curve(66, 100, 0, 0, -90, 6), curve(66, 0, -90, -6, 0, 0)],
  bolt: polygon([60, 0], [8, 56], [44, 56], [34, 100], [92, 40], [54, 40]),
  ribbon: polygon([0, 0], [100, 0], [88, 50], [100, 100], [0, 100], [12, 50]),
  flower: petals(6, 0.62),
  play: [curve(8, 0, -8, 0, 5, 0), curve(96, 44, -4, -3, 5, 4), curve(96, 56, 5, -4, -4, 3), curve(8, 100, 5, 0, -8, 0), curve(0, 92, 0, 5, 0, 0), curve(0, 8, 0, 0, 0, -5)],
  trapezoid: polygon([20, 0], [80, 0], [100, 100], [0, 100]),
  shield: [corner(50, 0), curve(100, 14, -22, 2, 0, 0), curve(100, 52, 0, 0, 0, 26), curve(50, 100, 26, -10, -26, -10), curve(0, 52, 0, 26, 0, 0), curve(0, 14, 0, 0, 22, 2)],
  house: polygon([50, 0], [100, 42], [86, 42], [86, 100], [60, 100], [60, 64], [40, 64], [40, 100], [14, 100], [14, 42], [0, 42]),
  crown: polygon([0, 18], [26, 52], [50, 0], [74, 52], [100, 18], [90, 100], [10, 100]),
  gem: polygon([24, 0], [76, 0], [100, 34], [50, 100], [0, 34]),
  tag: polygon([0, 50], [26, 0], [100, 0], [100, 100], [26, 100]),
  leaf: [curve(0, 100, 0, 0, 0, -62), curve(100, 0, -62, 0, 0, 62), curve(0, 100, 62, 0, 0, 0)],
  egg: [curve(50, 0, -30, 0, 30, 0), curve(100, 62, 0, -30, 0, 22), curve(50, 100, 28, 0, -28, 0), curve(0, 62, 0, 22, 0, -30)],
  cross: polygon([20, 0], [50, 30], [80, 0], [100, 20], [70, 50], [100, 80], [80, 100], [50, 70], [20, 100], [0, 80], [30, 50], [0, 20]),
  'star-4': around(8, 0.5),
  'star-6': around(12, 0.6),
  gear: Array.from({ length: 40 }, (_, index) => { const angle = ((index + 0.5) / 40) * Math.PI * 2; const radius = index % 4 < 2 ? 1 : 0.78; return corner(Math.cos(angle) * radius, Math.sin(angle) * radius) }),
  seal: petals(12, 0.27),
  clover: petals(4, 0.95),
  pin: [curve(50, 100, 0, 0, -12, -22), curve(0, 36, 0, 26, 0, -22), curve(50, 0, -28, 0, 28, 0), curve(100, 36, 0, -22, 0, 26), curve(50, 100, 12, -22, 0, 0)],
  hourglass: polygon([0, 0], [100, 0], [58, 50], [100, 100], [0, 100], [42, 50]),
  banner: polygon([0, 0], [100, 0], [100, 100], [50, 78], [0, 100]),
  flag: [curve(0, 8, 0, 0, 20, -16), curve(50, 8, -16, 14, 16, 14), curve(100, 8, -20, 12, 0, 0), curve(100, 92, 0, 0, -20, 12), curve(50, 92, 16, 14, -16, 14), curve(0, 92, 20, -16, 0, 0)],
  tooltip: [curve(10, 0, -6, 0, 0, 0), curve(90, 0, 0, 0, 6, 0), curve(100, 12, 0, -7, 0, 0), curve(100, 68, 0, 0, 0, 7), curve(90, 80, 6, 0, 0, 0), corner(60, 80), corner(50, 100), corner(40, 80), curve(10, 80, 0, 0, -6, 0), curve(0, 68, 0, 7, 0, 0), curve(0, 12, 0, 0, 0, -7)],
}

/** The outlines above, made to touch every side of a box of 1 by 1. */
const FITTED = Object.fromEntries(
  Object.entries(OUTLINES).map(([id, vertices]) => {
    const extent = [0, 1].map((axis) => {
      const values: number[] = []
      vertices.forEach((from, index) => {
        const to = vertices[(index + 1) % vertices.length]
        const [a, b, c, d] = [from.v[axis], from.v[axis] + from.o[axis], to.v[axis] + to.i[axis], to.v[axis]]
        for (let step = 0; step <= 32; step += 1) {
          const t = step / 32
          values.push((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d)
        }
      })
      const min = Math.min(...values)
      return { min, size: Math.max(...values) - min }
    })
    const move = ([x, y]: Point): Point => [(x - extent[0].min) / extent[0].size, (y - extent[1].min) / extent[1].size]
    const shrink = ([x, y]: Point): Point => [x / extent[0].size, y / extent[1].size]
    return [id, vertices.map(({ v, i, o }) => ({ v: move(v), i: shrink(i), o: shrink(o) }))]
  }),
) as Record<ShapeId, Vertex[]>

const round = (value: number) => Math.round(value * 1000) / 1000

/** The corners of a shape that fills a box of this size. */
export function shapeVertices(shape: ShapeId, width: number, height: number): Vertex[] {
  const scale = ([x, y]: Point): Point => [round(x * width), round(y * height)]
  return FITTED[shape].map(({ v, i, o }) => ({ v: scale(v), i: scale(i), o: scale(o) }))
}

/** The same as SVG path data. */
export function shapePath(shape: ShapeId, width: number, height: number): string {
  const vertices = shapeVertices(shape, width, height)
  const isStraight = (from: Vertex, to: Vertex) => [...from.o, ...to.i].every((value) => value === 0)
  const lines = vertices.map((from, index) => {
    const to = vertices[(index + 1) % vertices.length]
    if (isStraight(from, to)) return `L${to.v[0]} ${to.v[1]}`
    return `C${round(from.v[0] + from.o[0])} ${round(from.v[1] + from.o[1])} ${round(to.v[0] + to.i[0])} ${round(to.v[1] + to.i[1])} ${to.v[0]} ${to.v[1]}`
  })
  return `M${vertices[0].v[0]} ${vertices[0].v[1]}${lines.join('')}Z`
}

interface Canvas {
  width: number
  height: number
}

export interface ShapeChoice {
  id: string
  label: string
  /** Width divided by height, as it is added. */
  ratio: number
  /** What it looks like in the list, in a box of `width` by `height`. */
  path: (width: number, height: number) => string
  create: (canvas: Canvas) => Layer
}

const COLOR = '#d9b95b'

/** The middle of the canvas, about a third of its shorter side. */
function placed({ width, height }: Canvas, ratio: number) {
  const area = (Math.min(width, height) * 0.36) ** 2
  const size = { width: Math.round(Math.min(Math.sqrt(area * ratio), width * 0.8)), height: 0 }
  size.height = Math.max(2, Math.round(size.width / ratio))
  return { ...size, x: Math.round((width - size.width) / 2), y: Math.round((height - size.height) / 2), fill: COLOR }
}

const rounded = (radius: number) => (width: number, height: number) => {
  const r = Math.min(radius * Math.min(width, height), width / 2, height / 2)
  return `M${r} 0H${width - r}A${r} ${r} 0 0 1 ${width} ${r}V${height - r}A${r} ${r} 0 0 1 ${width - r} ${height}H${r}A${r} ${r} 0 0 1 0 ${height - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`
}

const box = (id: string, label: string, ratio: number, radius: number): ShapeChoice => ({
  id,
  label,
  ratio,
  path: rounded(radius),
  create: (canvas) => {
    const at = placed(canvas, ratio)
    return { ...createLayer('rectangle', { ...at, name: label }), cornerRadius: Math.round(radius * at.height) } as Layer
  },
})

const outline = (shape: ShapeId, label: string, ratio = 1): ShapeChoice => ({
  id: shape,
  label,
  ratio,
  path: (width, height) => shapePath(shape, width, height),
  create: (canvas) => createShapeLayer(shape, { ...placed(canvas, ratio), name: label }),
})

/** Everything in the Shapes list, most used first. */
export const SHAPES: readonly ShapeChoice[] = [
  box('square', 'Square', 1, 0),
  box('rounded', 'Rounded', 1.5, 0.18),
  box('pill', 'Pill', 2.6, 0.5),
  {
    id: 'circle',
    label: 'Circle',
    ratio: 1,
    path: rounded(0.5),
    create: (canvas) => createLayer('circle', { ...placed(canvas, 1), name: 'Circle' }),
  },
  box('line', 'Line', 60, 0.5),
  outline('triangle', 'Triangle', 1.15),
  outline('right-triangle', 'Corner'),
  outline('diamond', 'Diamond'),
  outline('pentagon', 'Pentagon', 1.05),
  outline('hexagon', 'Hexagon', 1.15),
  outline('octagon', 'Octagon'),
  outline('parallelogram', 'Slanted', 1.6),
  outline('star', 'Star', 1.05),
  outline('sparkle', 'Sparkle'),
  outline('burst', 'Badge'),
  outline('heart', 'Heart', 1.1),
  outline('arrow', 'Arrow', 1.6),
  outline('double-arrow', 'Two-way', 2),
  outline('chevron', 'Chevron'),
  outline('plus', 'Plus'),
  outline('check', 'Tick', 1.2),
  outline('speech', 'Speech', 1.4),
  outline('cloud', 'Cloud', 1.5),
  outline('half-circle', 'Half circle', 2),
  outline('drop', 'Drop', 0.75),
  outline('moon', 'Moon', 0.8),
  outline('bolt', 'Lightning', 0.8),
  outline('ribbon', 'Ribbon', 3),
  outline('flower', 'Flower'),
  outline('tooltip', 'Pointer', 1.5),
  outline('play', 'Play', 0.9),
  outline('star-4', 'Compass'),
  outline('star-6', 'Six points'),
  outline('seal', 'Seal'),
  outline('gear', 'Gear'),
  outline('clover', 'Clover'),
  outline('shield', 'Shield', 0.85),
  outline('crown', 'Crown', 1.35),
  outline('gem', 'Gem', 1.1),
  outline('leaf', 'Leaf'),
  outline('egg', 'Egg', 0.78),
  outline('pin', 'Map pin', 0.74),
  outline('house', 'House', 1.05),
  outline('tag', 'Label', 1.7),
  outline('banner', 'Banner', 0.7),
  outline('flag', 'Flag', 1.5),
  outline('trapezoid', 'Trapezoid', 1.6),
  outline('hourglass', 'Hourglass', 0.75),
  outline('cross', 'Cross'),
]
