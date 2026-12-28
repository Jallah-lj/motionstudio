import Konva from 'konva'
import { SceneCanvas } from 'konva/lib/Canvas'
import { isOnScreen } from '../engine/animation'
import { layerEnd, layerOnCanvas } from '../engine/layer-transitions'
import { maskPath } from '../engine/masks'
import type { Layer, LayerMask, PictureAdjust } from '../engine/types'
import { baseAttrs, geometryAttrs } from './layer-shapes'
import { gradePicture } from './picture-grade'
import { drawRepeatedly } from './picture-paint'

/**
 * Masks, motion blur and adjustment layers. They need more than setting
 * attributes, so they take over the drawing of a layer's node. The editor
 * canvas and the export both call `setEffects`, so they cannot differ.
 */
export interface LayerEffects {
  /** Changes what is below instead of being drawn itself. */
  adjustment: boolean
  mask: LayerMask | null
  adjust: PictureAdjust | null
  /** The layer at moments around the frame, all mixed into one picture. Empty means sharp. */
  moments: Layer[]
}

/** Strength 50 leaves the shutter open for one whole frame. */
const OPEN_AT = 50
/** Pixels in a frame. Less than this, as when a picture slowly grows, is not seen as a blur. */
const LEAST_TRAVEL = 2
/** Powers of two, as pictures are mixed in pairs. */
const MOST_MOMENTS = 32

/** What a layer needs at a frame; null for the ordinary case. `most` keeps the live preview quick. */
export function effectsAt(source: Layer, resolved: Layer, frame: number, durationFrames: number, most = MOST_MOMENTS): LayerEffects | null {
  if (!resolved.visible) return null
  if (resolved.type === 'rectangle' && resolved.adjustment) return { adjustment: true, mask: resolved.mask ?? null, adjust: resolved.adjust, moments: [] }
  const moments = source.motionBlur ? momentsAt(source, frame, durationFrames, source.motionBlur / OPEN_AT, most) : []
  return resolved.mask || moments.length > 0 ? { adjustment: false, mask: resolved.mask ?? null, adjust: null, moments } : null
}

/** Places of the corners of a layer's box, enough to see how far anything in it moves. */
function corners(layer: Layer): number[] {
  const turn = (layer.rotation * Math.PI) / 180
  const [cos, sin] = [Math.cos(turn) * layer.scale, Math.sin(turn) * layer.scale]
  const pivot = layer.pivot === 'center' ? { x: layer.width / 2, y: layer.height / 2 } : { x: 0, y: 0 }
  return [[0, 0], [layer.width, 0], [layer.width, layer.height], [0, layer.height]].flatMap(([x, y]) => {
    const [dx, dy] = [x - pivot.x, y - pivot.y]
    return [layer.x + pivot.x + dx * cos - dy * sin, layer.y + pivot.y + dx * sin + dy * cos]
  })
}

export function momentsAt(layer: Layer, frame: number, durationFrames: number, open: number, most: number): Layer[] {
  if (!isOnScreen(layer, frame)) return []
  const first = Math.max(layer.inFrame, frame - open / 2)
  const last = Math.min(layerEnd(layer, durationFrames) - 0.001, frame + open / 2)
  const at = (time: number) => layerOnCanvas(layer, time, durationFrames)
  const ends = [at(first), at(frame), at(last)].map(corners)
  const travel = Math.max(...[1, 2].flatMap((index) => ends[index].map((value, corner) => Math.abs(value - ends[index - 1][corner]))))
  if (!(travel > LEAST_TRAVEL)) return []
  let count = 4
  while (count < most && count * 3 < travel) count *= 2
  return Array.from({ length: count }, (_, index) => at(first + ((last - first) * (index + 0.5)) / count))
}

interface Area {
  x: number
  y: number
  width: number
  height: number
}
type Paint = CanvasRenderingContext2D

const attached = new WeakMap<Konva.Shape, LayerEffects>()
const hooked = new WeakSet<Konva.Shape>()

export function setEffects(node: Konva.Shape, effects: LayerEffects | null): void {
  if (!effects) {
    attached.delete(node)
    return
  }
  attached.set(node, effects)
  if (hooked.has(node)) return
  hooked.add(node)
  const plain = node.drawScene
  node.drawScene = function (this: Konva.Shape, canvas, top) {
    const wanted = attached.get(this)
    const target = canvas ?? this.getLayer()?.getCanvas()
    // While a node is drawn for itself, as for a picture of it alone, nothing is below it.
    if (!wanted || !target || top === (this as unknown)) return plain.call(this, canvas, top)
    if (this.isVisible() && target.width > 0 && target.height > 0) drawWith(this, wanted, target as SceneCanvas)
    return this
  }
}

/** Canvases to work on, kept between frames. The last ones are for masks and for adjustments. */
const pool = new Map<string, SceneCanvas>()

function scratch(name: string, like: SceneCanvas): SceneCanvas {
  let canvas = pool.get(name)
  if (!canvas || canvas.width !== like.width || canvas.height !== like.height || canvas.getPixelRatio() !== like.getPixelRatio()) {
    const ratio = like.getPixelRatio()
    canvas = new SceneCanvas({ width: like.width / ratio, height: like.height / ratio, pixelRatio: ratio })
    pool.set(name, canvas)
  }
  return canvas
}

const paintOf = (canvas: SceneCanvas) => canvas.getContext()._context as Paint
const bitmapOf = (canvas: SceneCanvas) => canvas._canvas as HTMLCanvasElement

/** Copies between canvases of the same size, pixel for pixel. */
function copy(to: Paint, from: CanvasImageSource, area: Area, alpha: number, mode: GlobalCompositeOperation): void {
  to.save()
  to.setTransform(1, 0, 0, 1, 0, 0)
  to.globalAlpha = alpha
  to.globalCompositeOperation = mode
  to.drawImage(from, area.x, area.y, area.width, area.height, area.x, area.y, area.width, area.height)
  to.restore()
}

function wash(paint: Paint, area: Area, alpha = 1): void {
  paint.save()
  paint.setTransform(1, 0, 0, 1, 0, 0)
  paint.globalAlpha = alpha
  paint.globalCompositeOperation = 'destination-out'
  paint.fillStyle = '#000'
  paint.fillRect(area.x, area.y, area.width, area.height)
  paint.restore()
}

function drawWith(node: Konva.Shape, effects: LayerEffects, target: SceneCanvas): void {
  // Stand-ins change attributes, which would otherwise ask for yet another drawing.
  const before = Konva.autoDrawEnabled
  Konva.autoDrawEnabled = false
  // The same picture, but drawn at full strength and on its own; how it blends comes at the end.
  const { image, ...attrs } = node.attrs as Konva.ShapeConfig & { image?: CanvasImageSource }
  const ghost = new (node.constructor as new (config: object) => Konva.Shape)({ ...attrs, ...(image ? { image } : {}), id: undefined, draggable: false, opacity: 1, globalCompositeOperation: 'source-over' })
  ghost.parent = node.parent
  try {
    const paint = paintOf(target)
    const base = paint.getTransform()
    const onto = (canvas: SceneCanvas) => {
      paintOf(canvas).setTransform(base)
      return canvas
    }
    let picture: SceneCanvas
    let area: Area | null
    if (effects.adjustment) {
      area = areaOf([boundsOf(ghost, base)], target)
      if (!area || !effects.adjust) return
      picture = onto(scratch('adjust', target))
      if (!drawAdjusted(ghost, effects.adjust, picture, target, area, base)) return
      if (effects.mask) cutOut(ghost, effects.mask, onto(scratch('mask', target)), picture, area, base)
    } else {
      // While it is dragged or resized its real place is not in the project yet, so it is shown sharp.
      const moments = effects.moments.length > 0 && !node.isDragging() && settled(node, effects) ? effects.moments : []
      const poses = moments.map((moment) => {
        return { ...baseAttrs(moment), ...geometryAttrs(moment, node.getClassName() === 'Image'), visible: true, opacity: 1, globalCompositeOperation: 'source-over' as const }
      })
      const pose = (index: number) => {
        if (poses[index]) ghost.setAttrs(poses[index])
      }
      // Letters may fly outside their box, so text can be anywhere.
      if (attrs.sceneFunc && node.getClassName() === 'Text') area = { x: 0, y: 0, width: target.width, height: target.height }
      else {
        const boxes = poses.length > 0 ? poses.map((_, index) => (pose(index), boundsOf(ghost, base))) : [boundsOf(ghost, base)]
        area = areaOf(boxes, target)
      }
      if (!area) return
      const seen = area
      const draw = (index: number, canvas: SceneCanvas) => {
        pose(index)
        onto(canvas)
        wash(paintOf(canvas), seen)
        ghost.drawScene(canvas)
        if (effects.mask) cutOut(ghost, effects.mask, onto(scratch('mask', target)), canvas, seen, base)
      }
      picture = scratch('mix-0', target)
      drawRepeatedly(() => mixed(Math.max(1, poses.length), 0, draw, seen, target))
    }
    copy(paint, bitmapOf(picture), area, node.getAbsoluteOpacity(), (attrs.globalCompositeOperation as GlobalCompositeOperation) ?? 'source-over')
  } finally {
    ghost.parent = null
    ghost.destroy()
    Konva.autoDrawEnabled = before
  }
}

/** The node is where the project says it is, not in the middle of being moved. */
function settled(node: Konva.Shape, { moments }: LayerEffects): boolean {
  const between = (value: number, of: (attrs: ReturnType<typeof baseAttrs>) => number) => {
    const all = moments.map((moment) => of(baseAttrs(moment)))
    const slack = Math.max(1, (Math.max(...all) - Math.min(...all)) / 2)
    return value >= Math.min(...all) - slack && value <= Math.max(...all) + slack
  }
  return between(node.x(), ({ x }) => x) && between(node.y(), ({ y }) => y) && between(node.rotation(), ({ rotation }) => rotation) && Math.abs(node.scaleX() - node.scaleY()) < 1e-6
}

/** Mixes moments two by two. Adding many faint pictures at once would lose colour to rounding. */
function mixed(count: number, from: number, draw: (index: number, canvas: SceneCanvas) => void, area: Area, like: SceneCanvas, depth = 0): SceneCanvas {
  const canvas = scratch(`mix-${depth}`, like)
  if (count === 1) {
    draw(from, canvas)
    return canvas
  }
  mixed(count / 2, from, draw, area, like, depth)
  const other = mixed(count / 2, from + count / 2, draw, area, like, depth + 1)
  wash(paintOf(canvas), area, 0.5)
  copy(paintOf(canvas), bitmapOf(other), area, 0.5, 'lighter')
  return canvas
}

function boundsOf(node: Konva.Shape, base: DOMMatrix): Area {
  const box = node.getClientRect()
  // The canvas may be scaled for a sharp screen, or moved to take a picture of a part.
  const points = [[box.x, box.y], [box.x + box.width, box.y + box.height]].map(([x, y]) => ({ x: base.a * x + base.c * y + base.e, y: base.b * x + base.d * y + base.f }))
  return { x: points[0].x, y: points[0].y, width: points[1].x - points[0].x, height: points[1].y - points[0].y }
}

/** Whole pixels around all boxes, as far as they are on the canvas. */
function areaOf(boxes: readonly Area[], target: SceneCanvas): Area | null {
  const x = Math.max(0, Math.floor(Math.min(...boxes.map((box) => box.x))) - 2)
  const y = Math.max(0, Math.floor(Math.min(...boxes.map((box) => box.y))) - 2)
  const right = Math.min(target.width, Math.ceil(Math.max(...boxes.map((box) => box.x + box.width))) + 2)
  const bottom = Math.min(target.height, Math.ceil(Math.max(...boxes.map((box) => box.y + box.height))) + 2)
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null
}

const localToCanvas = (node: Konva.Shape, base: DOMMatrix) => {
  const [a, b, c, d, e, f] = node.getAbsoluteTransform().getMatrix()
  return base.multiply(new DOMMatrix([a, b, c, d, e, f]))
}

/** Keeps only what is inside the mask, which sits on the node's own box. */
function cutOut(node: Konva.Shape, mask: LayerMask, canvas: SceneCanvas, picture: SceneCanvas, area: Area, base: DOMMatrix): void {
  const paint = paintOf(canvas)
  wash(paint, area)
  const [width, height] = [node.width(), node.height()]
  const [w, h] = [Math.max(0.01, mask.width * width), Math.max(0.01, mask.height * height)]
  const place = localToCanvas(node, base)
  // Ellipses are drawn from their middle, everything else from the corner.
  if (node.getClassName() === 'Ellipse') place.translateSelf(-width / 2, -height / 2)
  place.translateSelf(mask.x * width, mask.y * height).rotateSelf(mask.rotation)
  const zoom = Math.hypot(place.a, place.b)
  paint.save()
  paint.setTransform(place)
  paint.fillStyle = '#000'
  const soft = (mask.feather / 100) * Math.min(w, h) * zoom
  if (soft > 0.5) {
    // Only the shadow is seen: the one kind of blur that every browser draws.
    const away = canvas.width + canvas.height + Math.max(w, h) * zoom * 2
    paint.setTransform(new DOMMatrix([1, 0, 0, 1, -away, 0]).multiply(place))
    Object.assign(paint, { shadowColor: '#000', shadowBlur: soft, shadowOffsetX: away, shadowOffsetY: 0 })
  }
  paint.fill(new Path2D(maskPath(mask, w, h)))
  paint.restore()
  copy(paintOf(picture), bitmapOf(canvas), area, 1, mask.invert ? 'destination-out' : 'destination-in')
}

/** Largest side that is sent through the graphics card for an adjustment. */
const MOST_GRADED = 4096

/** Everything drawn so far, with its light and colours changed, in the shape of the node. */
function drawAdjusted(node: Konva.Shape, adjust: PictureAdjust, picture: SceneCanvas, below: SceneCanvas, area: Area, base: DOMMatrix): boolean {
  const scale = Math.min(1, MOST_GRADED / Math.max(area.width, area.height))
  const [width, height] = [Math.max(1, Math.round(area.width * scale)), Math.max(1, Math.round(area.height * scale))]
  const part = document.createElement('canvas')
  part.width = width
  part.height = height
  part.getContext('2d')?.drawImage(bitmapOf(below), area.x, area.y, area.width, area.height, 0, 0, width, height)
  const graded = gradePicture(part, adjust, width, height, Math.hypot(base.a, base.b) * node.getAbsoluteScale().x * scale)
  if (!graded) return false
  const paint = paintOf(picture)
  wash(paint, area)
  node.setAttrs({ fill: '#000', fillPriority: 'color', strokeEnabled: false, shadowEnabled: false })
  node.drawScene(picture)
  paint.save()
  paint.setTransform(1, 0, 0, 1, 0, 0)
  paint.globalCompositeOperation = 'source-in'
  paint.beginPath()
  paint.rect(area.x, area.y, area.width, area.height)
  paint.clip()
  paint.drawImage(graded, area.x, area.y, area.width, area.height)
  paint.restore()
  return true
}
