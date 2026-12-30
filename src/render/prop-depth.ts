import { PROPS } from '../engine/props'
import { turned } from './fire-and-depth'
import type { Turn } from './fire-and-depth'

// Front face bounds and depth in the original prop's coordinate system. The
// screen remains a separate editable layer, on the same plane as the bezel.
const bodies = {
  phone: { left: 28, top: 35, right: 592, bottom: 1205, radius: 91, depth: 68, tint: [0.91, 0.94, 1] },
  tv: { left: 50, top: 244, right: 1050, bottom: 975, radius: 70, depth: 310, tint: [0.78, 0.43, 0.22] },
  frame: { left: 25, top: 25, right: 935, bottom: 1135, radius: 12, depth: 88, tint: [1, 0.68, 0.26] },
  laptop: { left: 171, top: 16, right: 1329, bottom: 776, radius: 33, depth: 30, tint: [0.95, 0.94, 0.9] },
  billboard: { left: 40, top: 70, right: 1360, bottom: 770, radius: 3, depth: 68, tint: [0.43, 0.48, 0.54] },
}

type Body = keyof typeof bodies
export function bodyOf(assetId: string): Body | undefined {
  const name = assetId.slice(5)
  return assetId.startsWith('prop-') && Object.hasOwn(bodies, name) ? name as Body : undefined
}

type Point = { x: number; y: number }
function polygon(points: Point[]) {
  const path = new Path2D()
  for (const p of points) path.lineTo(p.x, p.y)
  path.closePath()
  return path
}

function outline(left: number, top: number, right: number, bottom: number, r: number) {
  const points: Point[] = []
  const corners = [[right - r, top + r], [right - r, bottom - r], [left + r, bottom - r], [left + r, top + r]]
  const segments = Math.ceil(Math.sqrt(r))
  corners.forEach(([x, y], corner) => {
    for (let i = 0; i <= segments; i++) {
      const angle = Math.PI / 2 * (corner - 1 + i / segments)
      points.push({ x: x + Math.cos(angle) * r, y: y + Math.sin(angle) * r })
    }
  })
  return points
}

/** Project the rounded shell through the same camera as the screen texture.
 * Only outward-facing sides are drawn so the opening never obscures the clip. */
export function projectBody(id: Body, place: DOMMatrix, turn: Turn, width: number, height: number) {
  const { left, top, right, bottom, radius, depth, tint } = bodies[id]
  const spec = PROPS[id]
  const sx = width / spec.width
  const sy = height / spec.height
  const density = sx * Math.hypot(place.a, place.b)
  const project = ({ x, y }: Point, z = 0) => turned(
    place.a * x * sx + place.c * y * sy + place.e,
    place.b * x * sx + place.d * y * sy + place.f, turn, z * density,
  )
  const ring = outline(left, top, right, bottom, radius)
  const front = ring.map(point => project(point))
  const back = ring.map(point => project(point, depth))
  const yaw = turn.y * Math.PI / 180
  const pitch = turn.x * Math.PI / 180
  const rgb = (light: number) => 'rgb(' + tint.map(value => Math.round(value * light)).join(',') + ')'

  function sides(ctx: CanvasRenderingContext2D) {
    ctx.save()
    ctx.lineJoin = 'round'
    for (let i = 0; i < front.length; i++) {
      const j = (i + 1) % front.length
      const a = front[i], b = front[j], c = back[j], d = back[i]
      const dx = b.x - a.x, dy = b.y - a.y
      const facing = dx * (d.y - a.y) - dy * (d.x - a.x)
      if (facing >= -0.01) continue
      const path = polygon([a, b, c, d])
      const angle = Math.atan2(dy, dx)
      const light = (1 - Math.sin(angle + yaw) * 0.55 + Math.cos(angle + pitch) * 0.45) / 2
      const reflection = Math.pow(Math.abs(Math.cos(2 * angle + yaw + 0.55)), 18)
      const brightness = 40 + 119 * light + reflection * 94
      const k = facing / (dx * dx + dy * dy)
      const side = ctx.createLinearGradient(a.x, a.y, a.x - dy * k, a.y + dx * k)
      side.addColorStop(0, rgb(brightness * 0.45))
      side.addColorStop(0.08, rgb(brightness * 1.45))
      side.addColorStop(0.19, rgb(brightness))
      side.addColorStop(0.8, rgb(brightness * 0.65))
      side.addColorStop(0.92, rgb(brightness * 1.22))
      side.addColorStop(1, rgb(26))
      ctx.strokeStyle = ctx.fillStyle = side
      ctx.lineWidth = 0.75
      ctx.fill(path)
      ctx.stroke(path)
    }
    // Inset antenna breaks and raised volume / lock keys on the visible rail.
    if (id === 'phone' && Math.abs(turn.y) > 10) {
      const x = yaw > 0 ? left : right
      function rail(y: number, h: number, inset: number, fill: string) {
        const path = polygon([project({ x, y }, inset), project({ x, y: y + h }, inset),
          project({ x, y: y + h }, depth - inset), project({ x, y }, depth - inset)])
        ctx.fillStyle = fill
        ctx.fill(path)
        ctx.strokeStyle = '#ffffff80'
        ctx.stroke(path)
      }
      for (const y of [146, 1094]) rail(y, 9, 2, '#16171d')
      for (const y of yaw > 0 ? [310, 432] : [364]) rail(y, yaw > 0 ? 88 : 146, 16, '#34353b')
    }
    ctx.restore()
  }

  function glass(ctx: CanvasRenderingContext2D) {
    if (id === 'billboard') return
    const { x, y, width: w, height: h } = spec.hole
    const r = id === 'tv' ? 105 : id === 'phone' ? 65 : 2
    const window = polygon(outline(x, y, x + w, y + h, r).map(point => project(point)))
    const start = project({ x, y })
    const end = project({ x: x + w, y: y + h * 0.2 })
    const glare = ctx.createLinearGradient(start.x, start.y, end.x, end.y)
    const shift = 0.48 + Math.sin(yaw * 2 + pitch * 0.75) * 0.32
    glare.addColorStop(0, '#d3e7ff0a')
    glare.addColorStop(shift - 0.16, '#eef9ff00')
    glare.addColorStop(shift, '#eef9ff29')
    glare.addColorStop(shift + 0.035, '#eef9ff06')
    glare.addColorStop(1, '#00000012')
    ctx.save()
    ctx.fillStyle = glare
    ctx.fill(window)
    ctx.lineWidth = Math.max(0.5, density * 2)
    ctx.strokeStyle = '#fff9df66'
    ctx.stroke(polygon(front))
    ctx.restore()
  }

  return { sides, glass }
}
