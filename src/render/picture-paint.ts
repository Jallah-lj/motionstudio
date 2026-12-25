import type Konva from 'konva'
import { keyPicture } from './chroma-key'
import { gradePicture } from './picture-grade'
import { cropBox } from '../engine/layer-looks'
import type { ImageLayer, PictureAdjust, VideoLayer } from '../engine/types'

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

type Picture = CanvasImageSource & TexImageSource & { width: number; height: number }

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
  const graded = adjust && gradePicture(picture, adjust, width, height, density)
  // Without a graphics card the browser's own filters have to do, with the plain settings only.
  const blur = adjust && !graded ? (adjust.blur / 100) * MOST_BLUR * Math.min(width, height) : 0
  // A blurred picture fades out at its edges, so it is drawn a little larger.
  const draw = () => context.drawImage(graded ?? picture, -box.x - blur * 2, -box.y - blur * 2, width + blur * 4, height + blur * 4)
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
  if (!layer.crop && !layer.adjust && !layer.key) return { sceneFunc: undefined, hitFunc: undefined }
  return {
    sceneFunc(context, shape) {
      if (shape.hasStroke()) outline(context, shape, layer)
      const picture = (shape as Konva.Image).image() as Picture | undefined
      // A video that is still loading has nothing to draw.
      if (!picture || (picture instanceof HTMLVideoElement && picture.readyState < 2)) return
      const matrix = context._context.getTransform()
      const density = Math.min(Math.hypot(matrix.a, matrix.b), MAX_SIDE / Math.max(layer.width, layer.height))
      const prepared = prepare(picture, layer, Math.max(1, layer.width * density), Math.max(1, layer.height * density), density)
      const box = cropBox(layer.crop, layer.width, layer.height)
      if (prepared) context.drawImage(prepared, box.x, box.y, box.width, box.height)
    },
    hitFunc: (context, shape) => outline(context, shape, layer),
  }
}
