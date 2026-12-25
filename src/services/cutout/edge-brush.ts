import type { Point } from '../../utils/viewport'

/** Correcting by hand which parts of a photo stay after its background was removed. */

export type BrushMode = 'keep' | 'erase'

interface Stroke {
  mode: BrushMode
  /** In pixels of the photo, so zooming in paints finer. */
  radius: number
  points: Point[]
}

/** How much of the removed part still shines through while painting, to see what can be brought back. */
const GHOST = 0.3

function sheet(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: false })
  if (!context) throw new Error('Image processing is not available in this browser.')
  return { canvas, context }
}

export class EdgeBrush {
  readonly width: number
  readonly height: number
  private readonly photo: HTMLImageElement
  private readonly start: HTMLImageElement | null
  /** Opaque where the photo stays. */
  private readonly mask: ReturnType<typeof sheet>
  private readonly result: ReturnType<typeof sheet>
  private strokes: Stroke[] = []

  /** `cutout`: the photo without its background, or null to begin with all of it. */
  constructor(photo: HTMLImageElement, cutout: HTMLImageElement | null) {
    this.photo = photo
    this.start = cutout
    this.width = photo.naturalWidth
    this.height = photo.naturalHeight
    this.mask = sheet(this.width, this.height)
    this.result = sheet(this.width, this.height)
    this.reset()
  }

  get changed(): boolean {
    return this.strokes.length > 0
  }

  begin(mode: BrushMode, radius: number, point: Point): void {
    this.strokes.push({ mode, radius, points: [point] })
    this.stamp(this.strokes[this.strokes.length - 1], point)
  }

  extend(point: Point): void {
    const stroke = this.strokes[this.strokes.length - 1]
    if (!stroke) return
    this.line(stroke, stroke.points[stroke.points.length - 1], point)
    stroke.points.push(point)
  }

  /** Takes back the last stroke. Strokes are kept instead of pictures, which would fill a phone's memory. */
  undo(): void {
    this.strokes.pop()
    this.reset()
    for (const stroke of this.strokes) {
      this.stamp(stroke, stroke.points[0])
      for (let i = 1; i < stroke.points.length; i += 1) this.line(stroke, stroke.points[i - 1], stroke.points[i])
    }
  }

  draw(target: CanvasRenderingContext2D): void {
    const { width, height } = target.canvas
    target.clearRect(0, 0, width, height)
    target.globalAlpha = GHOST
    target.drawImage(this.photo, 0, 0, width, height)
    target.globalAlpha = 1
    target.drawImage(this.cutout(), 0, 0, width, height)
  }

  /** The photo with only the kept parts. */
  cutout(): HTMLCanvasElement {
    const { canvas, context } = this.result
    context.globalCompositeOperation = 'copy'
    context.drawImage(this.mask.canvas, 0, 0)
    context.globalCompositeOperation = 'source-in'
    context.drawImage(this.photo, 0, 0, this.width, this.height)
    return canvas
  }

  /** Whether anything would be left, looked up on a small copy. */
  isEmpty(): boolean {
    const { canvas, context } = sheet(64, 64)
    context.drawImage(this.mask.canvas, 0, 0, canvas.width, canvas.height)
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    for (let i = 3; i < data.length; i += 4) if (data[i] > 8) return false
    return true
  }

  private reset(): void {
    const { context } = this.mask
    context.globalCompositeOperation = 'source-over'
    context.clearRect(0, 0, this.width, this.height)
    if (this.start) context.drawImage(this.start, 0, 0, this.width, this.height)
    else {
      context.fillStyle = '#000000'
      context.fillRect(0, 0, this.width, this.height)
    }
  }

  private line(stroke: Stroke, from: Point, to: Point): void {
    const distance = Math.hypot(to.x - from.x, to.y - from.y)
    const steps = Math.max(1, Math.ceil(distance / Math.max(0.5, stroke.radius / 4)))
    for (let i = 1; i <= steps; i += 1) this.stamp(stroke, { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps })
  }

  /** One round dab with a slightly soft rim, so corrections blend with the rest of the edge. */
  private stamp({ mode, radius }: Stroke, { x, y }: Point): void {
    const { context } = this.mask
    const dab = context.createRadialGradient(x, y, radius * 0.75, x, y, radius)
    dab.addColorStop(0, '#000000')
    dab.addColorStop(1, '#00000000')
    context.globalCompositeOperation = mode === 'keep' ? 'source-over' : 'destination-out'
    context.fillStyle = dab
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  }
}
