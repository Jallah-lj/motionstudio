import type { Point } from '../../utils/viewport'
import { fillShape } from './outline'

/** Correcting by hand which parts of a photo stay after its background was removed. */

export type BrushMode = 'keep' | 'erase'

/** What happens with the inside of a pencil line: it is all that stays, it goes, or it comes back. */
export type ShapeAction = 'only' | 'remove' | 'restore'

interface Shape {
  action: ShapeAction
  points: readonly Point[]
  /** Width of the soft edge, in pixels of the photo. */
  soft: number
}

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
  private steps: (Stroke | Shape)[] = []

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
    return this.steps.length > 0
  }

  begin(mode: BrushMode, radius: number, point: Point): void {
    const stroke = { mode, radius, points: [point] }
    this.steps.push(stroke)
    this.stamp(stroke, point)
  }

  extend(point: Point): void {
    const stroke = this.steps[this.steps.length - 1]
    if (!stroke || 'action' in stroke) return
    this.line(stroke, stroke.points[stroke.points.length - 1], point)
    stroke.points.push(point)
  }

  /** Cuts along a closed pencil line. */
  cut(action: ShapeAction, points: readonly Point[], soft: number): void {
    const shape = { action, points, soft }
    this.steps.push(shape)
    this.fill(shape)
  }

  /**
   * Takes back the last step; returns its line when it was cut with the pencil, so it can be corrected.
   * Steps are kept instead of pictures, which would fill a phone's memory.
   */
  undo(): readonly Point[] | null {
    const last = this.steps.pop()
    this.reset()
    for (const step of this.steps) {
      if ('action' in step) {
        this.fill(step)
        continue
      }
      this.stamp(step, step.points[0])
      for (let i = 1; i < step.points.length; i += 1) this.line(step, step.points[i - 1], step.points[i])
    }
    return last && 'action' in last ? last.points : null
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

  private fill({ action, points, soft }: Shape): void {
    // Prepared on its own: 'keep only' would otherwise wipe everything while the soft edge is being drawn.
    const { canvas, context } = sheet(this.width, this.height)
    fillShape(context, points, 1, soft)
    this.mask.context.globalCompositeOperation = action === 'only' ? 'destination-in' : action === 'remove' ? 'destination-out' : 'source-over'
    this.mask.context.drawImage(canvas, 0, 0)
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
