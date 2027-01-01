import Konva from 'konva'
import { SceneCanvas } from 'konva/lib/Canvas'
import { isOnScreen } from '../engine/animation'
import { coversCanvas, layerEnd, layerOnCanvas, proCutAt } from '../engine/layer-transitions'
import { maskPath } from '../engine/masks'
import type { LayerEffect } from '../engine/pro-effects'
import type { Layer, LayerFire, LayerMask, LayerSolid, PictureAdjust } from '../engine/types'
import { drawEffect } from './effect-card'
import { flames, tilted, turned } from './fire-and-depth'
import type { Turn } from './fire-and-depth'
import { solidified } from './solid'
import { baseAttrs, geometryAttrs } from './layer-shapes'
import { bodyOf, projectBody } from './prop-depth'
import { gradePicture } from './picture-grade'
import { drawRepeatedly } from './picture-paint'
import type { Area } from './shader-card'
import { cutOf, drawCut } from './transition-card'
import type { Cut } from './transition-card'
import { changesNothingBelow } from './transition-shaders'

/**
 * Masks, motion blur, pro effects, fire, depth and adjustment layers. They need more than setting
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
  /** Pro effects, one after the other. `whole` when they are laid over the canvas instead of the object. */
  styles: { list: readonly LayerEffect[]; whole: boolean; width: number; height: number } | null
  fire: LayerFire | null
  /** Moves the flames and the effects. */
  seconds: number
  /** Degrees, and the point it turns around, from the layer's middle in canvas pixels. */
  tilt: { body?: ReturnType<typeof bodyOf>; x: number; y: number; around: { x: number; y: number } } | null
  /** Gives it thickness, a material and light. */
  solid: LayerSolid | null
  /** The pro transition it is in, and the canvas that runs over. */
  cut: (Cut & { width: number; height: number }) | null
}

/** Flames move alike in every project, whatever its frame rate. */
const FRAMES_PER_SECOND = 30

/** Strength 50 leaves the shutter open for one whole frame. */
const OPEN_AT = 50
/** Pixels in a frame. Less than this, as when a picture slowly grows, is not seen as a blur. */
const LEAST_TRAVEL = 2
/** Powers of two, as pictures are mixed in pairs. */
const MOST_MOMENTS = 32

/** What a layer needs at a frame; null for the ordinary case. `most` keeps the live preview quick. */
export function effectsAt(source: Layer, resolved: Layer, frame: number, durationFrames: number, stage: { width: number; height: number }, most = MOST_MOMENTS): LayerEffects | null {
  if (!resolved.visible) return null
  const seconds = frame / FRAMES_PER_SECOND
  const list = resolved.effects?.length ? resolved.effects : null
  if (resolved.type === 'rectangle' && resolved.adjustment) return { adjustment: true, mask: resolved.mask ?? null, adjust: resolved.adjust, moments: [], styles: list && { list, whole: true, ...stage }, fire: null, seconds, tilt: null, solid: null, cut: null }
  const moments = source.motionBlur ? momentsAt(source, frame, durationFrames, source.motionBlur / OPEN_AT, most) : []
  const body = resolved.type === 'image' && !resolved.crop && !resolved.mask && !resolved.key && !resolved.blend && !resolved.enter && !resolved.exit
    ? bodyOf(resolved.assetId) : undefined
  const solid = resolved.solid ?? null
  const tilt = solid || resolved.tiltX || resolved.tiltY ? { body, x: resolved.tiltX ?? 0, y: resolved.tiltY ?? 0, around: resolved.tiltAround ?? { x: 0, y: 0 } } : null
  const fire = resolved.fire ?? null
  const pro = proCutAt(source, frame, durationFrames)
  const cut = pro && !(pro.transition.under && changesNothingBelow(pro.kind)) ? { ...cutOf(pro.transition, pro.kind, pro.now, pro.arriving, coversCanvas(resolved, stage, frame)), ...stage } : null
  const styles = list && { list, whole: coversCanvas(resolved, stage, frame), ...stage }
  return resolved.mask || moments.length > 0 || styles || fire || tilt || cut ? { adjustment: false, mask: resolved.mask ?? null, adjust: null, moments, styles, fire, seconds, tilt, solid, cut } : null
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
  const ghost = new (node.constructor as new (config: object) => Konva.Shape)({ ...attrs, ...(image ? { image } : {}), id: undefined, draggable: false, opacity: 1, globalCompositeOperation: 'source-over', ...(effects.solid ? { shadowEnabled: false } : {}) })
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
      if (!area || !(effects.adjust || effects.styles)) return
      picture = onto(scratch('adjust', target))
      if (!drawAdjusted(ghost, effects, picture, target, area, base)) return
      if (effects.mask) cutOut(ghost, effects.mask, onto(scratch('mask', target)), picture, area, base)
    } else {
      // While it is dragged or resized its real place is not in the project yet, so it is shown sharp.
      const moments = effects.moments.length > 0 && !node.isDragging() && settled(node, effects) ? effects.moments : []
      const poses = moments.map((moment) => {
        return { ...baseAttrs(moment), ...geometryAttrs(moment, node.getClassName() === 'Image'), visible: true, opacity: 1, globalCompositeOperation: 'source-over' as const, ...(effects.solid ? { shadowEnabled: false } : {}) }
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
    const mode = (attrs.globalCompositeOperation as GlobalCompositeOperation) ?? 'source-over'
    if (effects.styles && !effects.adjustment) area = styled(ghost, effects.styles, effects.seconds, picture, area, base)
    if (effects.fire) area = burn(picture, area, effects.fire, effects.seconds, Math.hypot(base.a, base.b) * ghost.getAbsoluteScale().y / (ghost.scaleY() || 1))
    if (effects.cut) area = passed(ghost, effects.cut, picture, area, base)
    if (!area) return
    if (effects.solid && effects.tilt && drawSolid(node, effects.tilt, effects.solid, picture, area, paint, base, mode)) return
    if (effects.tilt && drawTilted(node, effects.tilt, picture, area, paint, base, mode)) return
    if (effects.tilt) drawFolded(node, effects.tilt, effects.solid, picture, area, paint, mode)
    else copy(paint, bitmapOf(picture), area, node.getAbsoluteOpacity(), mode)
  } finally {
    ghost.parent = null
    ghost.destroy()
    Konva.autoDrawEnabled = before
  }
}

/** How many slices give an object its thickness where there is no graphics card. */
const MOST_SLICES = 48
const METALS: Partial<Record<LayerSolid['material'], readonly string[]>> = { gold: ['#fff3c4', '#e9c25a', '#a97716', '#f3d57e', '#8d5f10'], chrome: ['#ffffff', '#b9c3cf', '#4d5866', '#e8eef5', '#78838f'] }

/** Depth on devices without a graphics card: pressed together instead of in perspective, and thick by laying darker copies behind it. */
function drawFolded(node: Konva.Shape, tilt: NonNullable<LayerEffects['tilt']>, solid: LayerSolid | null, picture: SceneCanvas, area: Area, paint: Paint, mode: GlobalCompositeOperation): void {
  const matrix = new DOMMatrix(node.getAbsoluteTransform().getMatrix())
  const ratio = picture.getPixelRatio()
  const middle = matrix.transformPoint({ x: node.width() / 2 + tilt.around.x, y: node.height() / 2 + tilt.around.y })
  const [x, y] = [middle.x * ratio, middle.y * ratio]
  const [level, upright] = [(tilt.x * Math.PI) / 180, (tilt.y * Math.PI) / 180]
  const [wide, high] = [Math.max(0.02, Math.abs(Math.cos(upright))), Math.max(0.02, Math.abs(Math.cos(level)))]
  const front = cutFrom(picture, area)
  const metal = solid && METALS[solid.material]
  if (metal) {
    // The bands of light and dark that a room leaves on polished metal.
    const onto = front.getContext('2d')!
    const height = node.height() * Math.hypot(matrix.c, matrix.d) * ratio
    const shine = onto.createLinearGradient(0, y - area.y - height / 2, 0, y - area.y + height / 2)
    metal.forEach((colour, index) => shine.addColorStop(index / (metal.length - 1), colour))
    onto.globalCompositeOperation = 'source-atop'
    onto.fillStyle = shine
    onto.fillRect(0, 0, front.width, front.height)
  }
  const lay = (from: HTMLCanvasElement, dx: number, dy: number) => {
    paint.setTransform(wide, 0, 0, high, x + dx - x * wide, y + dy - y * high)
    paint.drawImage(from, area.x, area.y)
  }
  paint.save()
  paint.globalAlpha = node.getAbsoluteOpacity()
  paint.globalCompositeOperation = mode
  paint.imageSmoothingQuality = 'high'
  if (solid) {
    const depth = solid.depth * Math.hypot(matrix.a, matrix.b) * ratio
    const [dx, dy] = [-Math.sin(upright) * depth, -Math.sin(level) * depth]
    const side = document.createElement('canvas')
    Object.assign(side, { width: front.width, height: front.height })
    const shade = side.getContext('2d')!
    shade.drawImage(front, 0, 0)
    shade.globalCompositeOperation = 'source-atop'
    shade.fillStyle = 'rgb(20 14 6 / 0.3)'
    shade.fillRect(0, 0, side.width, side.height)
    const slices = Math.min(MOST_SLICES, Math.ceil(Math.hypot(dx, dy) / 1.5))
    for (let slice = slices; slice > 0; slice -= 1) lay(side, (dx * slice) / slices, (dy * slice) / slices)
  }
  lay(front, 0, 0)
  paint.restore()
}

/** What a transition or effect is laid over: the canvas, or the object by itself. */
function frameOf(node: Konva.Shape, { whole, width, height }: { whole: boolean; width: number; height: number }, base: DOMMatrix): Area {
  if (!whole || !node.parent) return boundsOf(node, base)
  const [a, , , d, e, f] = node.parent.getAbsoluteTransform().getMatrix()
  return { x: base.a * e + base.e, y: base.d * f + base.f, width: base.a * a * width, height: base.d * d * height }
}

/** How far effects may shine past the edge of an object, against its shorter side. */
const SHINE = 0.3

/** Puts the pro effects on the picture. Returns the part of the canvas it takes up now. */
function styled(node: Konva.Shape, styles: NonNullable<LayerEffects['styles']>, seconds: number, picture: SceneCanvas, area: Area, base: DOMMatrix): Area {
  const frame = frameOf(node, styles, base)
  const past = styles.whole ? 0 : Math.min(frame.width, frame.height) * SHINE
  const to = areaOf([{ x: area.x - past, y: area.y - past, width: area.width + past * 2, height: area.height + past * 2 }], picture) ?? area
  const result = restyled(cutFrom(picture, area), area, frame, to, styles.list, seconds, styles.whole)
  if (!result) return area
  const paint = paintOf(picture)
  paint.save()
  paint.setTransform(1, 0, 0, 1, 0, 0)
  paint.globalCompositeOperation = 'copy'
  paint.imageSmoothingQuality = 'high'
  paint.drawImage(result, to.x, to.y, to.width, to.height)
  paint.restore()
  return to
}

/** Largest side that is sent through the graphics card. */
const MOST_SENT = 4096

/** One effect after the other. Null when none could be drawn, as without a graphics card. */
function restyled(picture: HTMLCanvasElement, from: Area, frame: Area, to: Area, effects: readonly LayerEffect[], seconds: number, whole: boolean): HTMLCanvasElement | null {
  const scale = Math.min(1, MOST_SENT / Math.max(to.width, to.height))
  const small = ({ x, y, width, height }: Area) => ({ x: x * scale, y: y * scale, width: width * scale, height: height * scale })
  const goal = { ...small(to), width: Math.max(1, Math.round(to.width * scale)), height: Math.max(1, Math.round(to.height * scale)) }
  let [now, seen] = [picture, small(from)]
  let done: HTMLCanvasElement | null = null
  for (const effect of effects) {
    const result = drawEffect(now, seen, small(frame), goal, effect, seconds, whole)
    if (!result) continue
    // The card draws the next one, so this one moves to a canvas of its own.
    done = document.createElement('canvas')
    Object.assign(done, { width: goal.width, height: goal.height })
    done.getContext('2d')?.drawImage(result, 0, 0)
    ;[now, seen] = [done, goal]
  }
  return done
}

/** A part of the picture on a canvas of its own. */
function cutFrom(picture: SceneCanvas, area: Area): HTMLCanvasElement {
  const part = document.createElement('canvas')
  part.width = area.width
  part.height = area.height
  part.getContext('2d')?.drawImage(bitmapOf(picture), area.x, area.y, area.width, area.height, 0, 0, area.width, area.height)
  return part
}

/** Turns the picture into what a transition shows of it. Returns the part of the canvas that takes up. */
function passed(node: Konva.Shape, cut: NonNullable<LayerEffects['cut']>, picture: SceneCanvas, area: Area, base: DOMMatrix): Area | null {
  const frame = frameOf(node, cut, base)
  const to = cut.whole ? areaOf([{ x: frame.x + 2, y: frame.y + 2, width: frame.width - 4, height: frame.height - 4 }], picture) : area
  if (!to) return null
  const result = drawCut(cutFrom(picture, area), area, frame, to, cut)
  const paint = paintOf(picture)
  if (!result) {
    // Without a graphics card it is a plain dissolve.
    if (!cut.under) wash(paint, area, cut.arriving ? 1 - cut.now : cut.now)
    return area
  }
  paint.save()
  paint.setTransform(1, 0, 0, 1, 0, 0)
  paint.globalCompositeOperation = 'copy'
  paint.drawImage(result, to.x, to.y)
  paint.restore()
  return to
}

/** Longest side at which flames are worked out. They are soft, so they can be enlarged. */
const MOST_FIRE = 720

/** Adds flames to the picture and returns how much of the canvas it takes up now. */
function burn(picture: SceneCanvas, area: Area, fire: LayerFire, seconds: number, zoom: number): Area {
  const reach = fire.height * zoom
  const x = Math.max(0, Math.floor(area.x - reach * 0.4))
  const y = Math.max(0, Math.floor(fire.down ? area.y : area.y - reach * 1.7))
  const end = Math.min(picture.height, Math.ceil(area.y + area.height + (fire.down ? reach * 1.7 : 0)))
  const seen = { x, y, width: Math.min(picture.width, Math.ceil(area.x + area.width + reach * 0.4)) - x, height: end - y }
  const scale = Math.min(1, MOST_FIRE / Math.max(seen.width, seen.height))
  const part = document.createElement('canvas')
  part.width = Math.max(1, Math.round(seen.width * scale))
  part.height = Math.max(1, Math.round(seen.height * scale))
  // Only what the layer itself drew; around it may still be something from before.
  const only = part.getContext('2d')
  if (fire.down) only?.setTransform(1, 0, 0, -1, 0, part.height)
  only?.drawImage(bitmapOf(picture), area.x, area.y, area.width, area.height, (area.x - x) * scale, (area.y - y) * scale, area.width * scale, area.height * scale)
  const result = flames(part, fire, Math.max(1, reach * scale), seconds)
  if (!result) return area
  const paint = paintOf(picture)
  paint.save()
  paint.setTransform(1, 0, 0, 1, 0, 0)
  paint.globalCompositeOperation = 'destination-out'
  paint.beginPath()
  paint.rect(seen.x, seen.y, seen.width, seen.height)
  if (!fire.only) paint.rect(area.x, area.y, area.width, area.height)
  paint.fill('evenodd')
  paint.globalCompositeOperation = 'source-over'
  paint.imageSmoothingQuality = 'high'
  if (fire.down) paint.setTransform(1, 0, 0, -1, 0, 2 * seen.y + seen.height)
  paint.drawImage(result, seen.x, seen.y, seen.width, seen.height)
  paint.restore()
  return seen
}

/** Where the layer lies on the canvas, and how it is turned there. */
function turnOf(node: Konva.Shape, tilt: NonNullable<LayerEffects['tilt']>, base: DOMMatrix): { place: DOMMatrix; turn: Turn } {
  const place = localToCanvas(node, base)
  // Ellipses are drawn from their middle, everything else from the corner.
  const middle = node.getClassName() === 'Ellipse' ? { x: 0, y: 0 } : { x: node.width() / 2, y: node.height() / 2 }
  const zoom = Math.hypot(place.a, place.b) / (Math.abs(node.scaleX()) || 1)
  const around = { x: middle.x + tilt.around.x, y: middle.y + tilt.around.y }
  const at = { x: place.a * around.x + place.c * around.y + place.e, y: place.b * around.x + place.d * around.y + place.f }
  return { place, turn: { x: tilt.x, y: tilt.y, at, zoom } }
}

const boxAround = (points: readonly { x: number; y: number }[]): Area => {
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)]
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

/** Draws the layer as a solid object, with its shadow and its mirror image on the floor. */
function drawSolid(node: Konva.Shape, tilt: NonNullable<LayerEffects['tilt']>, solid: LayerSolid, picture: SceneCanvas, area: Area, paint: Paint, base: DOMMatrix, mode: GlobalCompositeOperation): boolean {
  const { place, turn } = turnOf(node, tilt, base)
  const thick = solid.depth * turn.zoom
  const corners = [area.x, area.x + area.width].flatMap((x) => [area.y, area.y + area.height].flatMap((y) => [turned(x, y, turn), turned(x, y, turn, thick)]))
  const seen = areaOf([boxAround(corners)], picture)
  if (!seen) return true
  const result = solidified(cutFrom(picture, area), area, seen, turn, solid)
  if (!result) return false
  paint.save()
  paint.setTransform(1, 0, 0, 1, 0, 0)
  paint.globalAlpha = node.getAbsoluteOpacity()
  paint.globalCompositeOperation = mode
  paint.imageSmoothingQuality = 'high'
  if (solid.floor > 0) mirrorOnFloor(node, place, turn, thick, result, seen, solid.floor / 100, paint)
  if (node.hasShadow() && node.shadowEnabled()) {
    Object.assign(paint, { shadowColor: node.getShadowRGBA(), shadowBlur: node.shadowBlur() * turn.zoom, shadowOffsetX: node.shadowOffsetX() * turn.zoom, shadowOffsetY: node.shadowOffsetY() * turn.zoom })
  }
  paint.drawImage(result, seen.x, seen.y, seen.width, seen.height)
  paint.restore()
  return true
}

/** How much of a line of text is empty below its letters. */
const BELOW_LETTERS = 0.2

function mirrorOnFloor(node: Konva.Shape, place: DOMMatrix, turn: Turn, thick: number, result: HTMLCanvasElement, seen: Area, strength: number, paint: Paint): void {
  const round = node.getClassName() === 'Ellipse'
  const [width, height] = [node.width(), node.height()]
  const low = round ? height / 2 : height - (node instanceof Konva.Text ? node.fontSize() * BELOW_LETTERS : 0)
  const feet = (round ? [0] : [0, width]).flatMap((x) => {
    const at = { x: place.a * x + place.c * low + place.e, y: place.b * x + place.d * low + place.f }
    return [turned(at.x, at.y, turn).y, turned(at.x, at.y, turn, thick).y]
  })
  const floor = Math.max(...feet)
  const reach = Math.hypot(place.c, place.d) * height * 0.62
  if (floor <= seen.y || reach < 2) return
  const part = document.createElement('canvas')
  part.width = seen.width
  part.height = Math.ceil(reach)
  const mirror = part.getContext('2d')
  if (!mirror) return
  mirror.setTransform(1, 0, 0, -1, 0, floor - seen.y)
  // A little blurred, as in a polished floor and not in a mirror: copies side by side.
  for (const [index, x] of [0, -1.5, 1.5].entries()) {
    mirror.globalAlpha = 1 / (index + 1)
    mirror.drawImage(result, x * turn.zoom, 0, seen.width, seen.height)
  }
  mirror.setTransform(1, 0, 0, 1, 0, 0)
  mirror.globalAlpha = 1
  mirror.globalCompositeOperation = 'destination-in'
  const fade = mirror.createLinearGradient(0, 0, 0, reach)
  fade.addColorStop(0, `rgba(0,0,0,${0.55 * strength})`)
  fade.addColorStop(0.4, `rgba(0,0,0,${0.16 * strength})`)
  fade.addColorStop(1, 'rgba(0,0,0,0)')
  mirror.fillStyle = fade
  mirror.fillRect(0, 0, part.width, part.height)
  paint.drawImage(part, seen.x, floor)
}

/** Draws the flat picture turned in depth. */
function drawTilted(node: Konva.Shape, tilt: NonNullable<LayerEffects['tilt']>, picture: SceneCanvas, area: Area, paint: Paint, base: DOMMatrix, mode: GlobalCompositeOperation): boolean {
  const { place, turn } = turnOf(node, tilt, base)
  const corners = [[area.x, area.y], [area.x + area.width, area.y], [area.x, area.y + area.height], [area.x + area.width, area.y + area.height]].map(([x, y]) => turned(x, y, turn))
  const box = { x: Math.min(...corners.map(({ x }) => x)), y: Math.min(...corners.map(({ y }) => y)) }
  const seen = areaOf([{ ...box, width: Math.max(...corners.map(({ x }) => x)) - box.x, height: Math.max(...corners.map(({ y }) => y)) - box.y }], picture)
  if (!seen) return true
  const result = tilted(cutFrom(picture, area), area, seen, turn)
  if (!result) return false
  paint.save()
  paint.setTransform(1, 0, 0, 1, 0, 0)
  paint.globalAlpha = node.getAbsoluteOpacity()
  paint.globalCompositeOperation = mode
  const shell = tilt.body && projectBody(tilt.body, place, turn, node.width(), node.height())
  shell?.sides(paint)
  paint.drawImage(result, seen.x, seen.y)
  shell?.glass(paint)
  paint.restore()
  return true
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

/** Everything drawn so far, with its light, colours and effects changed, in the shape of the node. */
function drawAdjusted(node: Konva.Shape, { adjust, styles, seconds }: LayerEffects, picture: SceneCanvas, below: SceneCanvas, area: Area, base: DOMMatrix): boolean {
  const scale = Math.min(1, MOST_SENT / Math.max(area.width, area.height))
  const [width, height] = [Math.max(1, Math.round(area.width * scale)), Math.max(1, Math.round(area.height * scale))]
  const part = document.createElement('canvas')
  part.width = width
  part.height = height
  part.getContext('2d')?.drawImage(bitmapOf(below), area.x, area.y, area.width, area.height, 0, 0, width, height)
  let graded = adjust ? gradePicture(part, adjust, width, height, Math.hypot(base.a, base.b) * node.getAbsoluteScale().x * scale) : null
  if (styles) {
    if (graded) {
      const paint = part.getContext('2d')
      if (paint) {
        paint.globalCompositeOperation = 'copy'
        paint.drawImage(graded, 0, 0, width, height)
      }
    }
    const here = { x: 0, y: 0, width, height }
    const { x, y, width: wide, height: high } = boundsOf(node, base)
    graded = restyled(part, here, { x: (x - area.x) * scale, y: (y - area.y) * scale, width: wide * scale, height: high * scale }, here, styles.list, seconds, true) ?? graded
  }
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
