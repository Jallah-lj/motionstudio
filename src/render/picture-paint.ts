import type Konva from 'konva'
import { keyPicture } from './chroma-key'
import { gradePicture } from './picture-grade'
import { cropBox, NEUTRAL_ADJUST } from '../engine/layer-looks'
import type { ImageLayer, PictureAdjust, PictureBlend, VideoLayer } from '../engine/types'

/**
 * Draws a cropped or colour-adjusted picture. It is prepared on a spare canvas
 * first and then drawn once, so shadows, transparency and outlines behave
 * exactly as they do for an untouched picture.
 */

let spare: HTMLCanvasElement | null = null

/** Full blur, as a share of the picture's shorter side. */
const MOST_BLUR = 0.06

function filterFor({ brightness, contrast, saturation }: PictureAdjust, blur: number): string {
  return `${blur > 0 ? `blur(${blur}px) ` : ''}brightness(${1 + brightness / 125}) contrast(${1 + contrast / 125}) saturate(${1 + saturation / 100})`
}

/** Steps of a fade: straight ones show where they begin and end. */
const STEPS = 12

/** Fades the edges of what is drawn, into nothing or into a colour. `round` follows a circle instead of the box. */
function fadeEdges(context: CanvasRenderingContext2D, { side, amount, color }: PictureBlend, round: boolean): void {
  const { width, height } = context.canvas
  const paint = (gradient: CanvasGradient, from: number, to: number) => {
    for (let i = 0; i <= STEPS; i += 1) {
      const t = i / STEPS
      const seen = t * t * (3 - 2 * t)
      const alpha = color === null ? seen : 1 - seen
      const [r, g, b] = [1, 3, 5].map((at) => parseInt((color ?? '#000000').slice(at, at + 2), 16))
      gradient.addColorStop(from + (to - from) * t, `rgba(${r}, ${g}, ${b}, ${alpha})`)
    }
    context.globalCompositeOperation = color === null ? 'destination-in' : 'source-atop'
    context.fillStyle = gradient
    context.fillRect(-width, -height, width * 3, height * 3)
  }
  if (side === 'around' && round) {
    context.save()
    context.translate(width / 2, height / 2)
    context.scale(width / 2, height / 2)
    paint(context.createRadialGradient(0, 0, 0, 0, 0, 1), 1, 1 - amount / 100)
    context.restore()
    return
  }
  const share = (side === 'around' ? 0.5 : 1) * (amount / 100)
  if (side === 'around' || side === 'left') paint(context.createLinearGradient(0, 0, width, 0), 0, share)
  if (side === 'around' || side === 'right') paint(context.createLinearGradient(0, 0, width, 0), 1, 1 - share)
  if (side === 'around' || side === 'top') paint(context.createLinearGradient(0, 0, 0, height), 0, share)
  if (side === 'around' || side === 'bottom') paint(context.createLinearGradient(0, 0, 0, height), 1, 1 - share)
}

type Picture = CanvasImageSource & TexImageSource & { width: number; height: number }

interface Held {
  source: Picture
  layer: ImageLayer | VideoLayer
  density: number
}
/** The picture that lies ready on the spare canvas while one frame of motion blur is drawn; null outside of that. */
let held: Held | 'none' | null = null

/** For motion blur the same picture is drawn many times in other places. It only has to be prepared once. */
export function drawRepeatedly(draw: () => void): void {
  held = 'none'
  try {
    draw()
  } finally {
    held = null
  }
}

const sameLook = (a: ImageLayer | VideoLayer, b: ImageLayer | VideoLayer) => a.adjust === b.adjust && a.retouch === b.retouch && a.steer === b.steer && a.crop === b.crop && a.key === b.key && a.blend === b.blend && a.width === b.width && a.height === b.height

/** `width`/`height` are the picture's size on the output, in real pixels; `density` is how many of them one project pixel gets. */
function prepare(source: Picture, layer: ImageLayer | VideoLayer, width: number, height: number, density: number): HTMLCanvasElement | null {
  const { adjust, crop, key } = layer
  const picture = key ? keyPicture(source, key, width, height) : source
  if (!picture) return null
  const box = cropBox(crop, width, height)
  spare ??= document.createElement('canvas')
  const canvas = spare
  // Setting the size also clears it.
  canvas.width = Math.max(1, Math.round(box.width))
  canvas.height = Math.max(1, Math.round(box.height))
  const context = canvas.getContext('2d')
  if (!context) return null
  const graded = adjust || layer.retouch?.length ? gradePicture(picture, adjust ?? NEUTRAL_ADJUST, width, height, density, layer.retouch) : null
  // Without a graphics card the browser's own filters have to do, with the plain settings only.
  const blur = adjust && !graded ? (adjust.blur / 100) * MOST_BLUR * Math.min(width, height) : 0
  // A blurred picture fades out at its edges, so it is drawn a little larger.
  const { zoom, x: aside, y: down } = { zoom: 1, x: 0, y: 0, ...layer.steer }
  // Larger around the middle of what is seen, then moved. What the crop hides comes into view.
  const [left, top] = [box.x + box.width / 2 - (box.x + box.width / 2) * zoom + (aside ?? 0) * width, box.y + box.height / 2 - (box.y + box.height / 2) * zoom + (down ?? 0) * height]
  const draw = () => context.drawImage(graded ?? picture, left - box.x - blur * 2, top - box.y - blur * 2, width * zoom + blur * 4, height * zoom + blur * 4)
  if (box.radius > 0) {
    context.beginPath()
    context.roundRect(0, 0, canvas.width, canvas.height, box.radius)
    context.clip()
  }
  if (adjust && !graded) context.filter = filterFor(adjust, blur)
  draw()
  context.filter = 'none'
  if (!graded && adjust?.warmth) {
    context.globalCompositeOperation = 'soft-light'
    context.globalAlpha = Math.abs(adjust.warmth) / 130
    context.fillStyle = adjust.warmth > 0 ? '#ff9a1f' : '#1f8bff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.globalAlpha = 1
    // Transparent parts must stay transparent.
    context.globalCompositeOperation = 'destination-in'
    draw()
  }
  if (!graded && adjust?.vignette) {
    const reach = Math.hypot(canvas.width, canvas.height) / 2
    const shade = context.createRadialGradient(canvas.width / 2, canvas.height / 2, reach * 0.35, canvas.width / 2, canvas.height / 2, reach)
    shade.addColorStop(0, 'rgba(0, 0, 0, 0)')
    shade.addColorStop(1, `rgba(0, 0, 0, ${adjust.vignette / 100})`)
    context.globalCompositeOperation = 'source-atop'
    context.fillStyle = shade
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  if (layer.blend && layer.blend.amount > 0) fadeEdges(context, layer.blend, box.radius >= Math.min(box.width, box.height) * 0.45)
  context.globalCompositeOperation = 'source-over'
  return canvas
}

function outline(context: Konva.Context, shape: Konva.Shape, layer: ImageLayer | VideoLayer): void {
  const box = cropBox(layer.crop, layer.width, layer.height)
  context.beginPath()
  context.roundRect(box.x, box.y, box.width, box.height, box.radius)
  context.closePath()
  context.fillStrokeShape(shape)
}

/** Largest prepared picture side; beyond this the browser may refuse the canvas. */
const MAX_SIDE = 8192

/** Konva drawing functions for a picture layer; undefined keeps Konva's own, which is faster. */
export function pictureAttrs(layer: ImageLayer | VideoLayer): Pick<Konva.ShapeConfig, 'sceneFunc' | 'hitFunc'> {
  if (!layer.crop && !layer.adjust && !layer.retouch?.length && !layer.steer && !layer.key && !layer.blend?.amount) return { sceneFunc: undefined, hitFunc: undefined }
  return {
    sceneFunc(context, shape) {
      if (shape.hasStroke()) outline(context, shape, layer)
      const picture = (shape as Konva.Image).image() as Picture | undefined
      // A video that is still loading has nothing to draw.
      if (!picture || (picture instanceof HTMLVideoElement && picture.readyState < 2)) return
      const matrix = context._context.getTransform()
      const density = Math.min(Math.hypot(matrix.a, matrix.b), MAX_SIDE / Math.max(layer.width, layer.height))
      const ready = held !== null && held !== 'none' && held.source === picture && sameLook(held.layer, layer) && density <= held.density * 1.35
      const prepared = ready ? spare : prepare(picture, layer, Math.max(1, layer.width * density), Math.max(1, layer.height * density), density)
      if (held !== null && !ready) held = prepared ? { source: picture, layer, density } : 'none'
      const box = cropBox(layer.crop, layer.width, layer.height)
      if (prepared) context.drawImage(prepared, box.x, box.y, box.width, box.height)
    },
    hitFunc: (context, shape) => outline(context, shape, layer),
  }
}
