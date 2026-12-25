import type Konva from 'konva'
import { captionWords } from '../engine/layer-looks'
import type { CaptionStyle, TextLayer } from '../engine/types'
import { readableOn } from '../utils/color'

/** Frames a word takes to reach its full size. */
const POP_FRAMES = 4

/**
 * Draws a caption word by word so the one being spoken can stand out. Konva has
 * already broken the text into lines; each line is walked through again with the
 * same font, so words sit exactly where ordinary text would put them.
 */
export function captionScene(layer: TextLayer, style: CaptionStyle): Konva.ShapeConfig['sceneFunc'] {
  return (konvaContext, shape) => {
    const { word: spoken, since } = layer.spoken ?? { word: -1, since: 0 }
    const context = konvaContext._context as CanvasRenderingContext2D
    const { fontSize, fontFamily, fontStyle, align } = layer
    const lines = (shape as Konva.Text).textArr.map((line) => line.text)
    const lineHeight = fontSize * 1.2
    context.font = `${fontStyle} ${fontSize}px ${fontFamily}`
    context.textAlign = 'left'
    context.textBaseline = 'middle'
    context.lineJoin = 'round'
    const space = context.measureText(' ').width
    const arrive = Math.min(1, (since + 1) / POP_FRAMES)

    const placed: { text: string; x: number; y: number; width: number; index: number }[] = []
    let index = 0
    lines.forEach((line, row) => {
      const words = captionWords(line).map((text) => ({ text, width: context.measureText(text).width }))
      const lineWidth = words.reduce((total, { width }) => total + width + space, -space)
      let x = align === 'left' ? 0 : align === 'right' ? layer.width - lineWidth : (layer.width - lineWidth) / 2
      const y = layer.height - (lines.length - row - 0.5) * lineHeight
      for (const { text, width } of words) {
        placed.push({ text, x, y, width, index })
        x += width + space
        index += 1
      }
    })
    const shown = style.motion === 'build' ? placed.filter((word) => word.index <= spoken) : placed
    // The spoken word goes last, on top of its neighbours when it grows.
    shown.sort((a, b) => Number(a.index === spoken) - Number(b.index === spoken))
    for (const { text, x, y, width, index: position } of shown) {
      const active = position === spoken
      const boxed = active && style.motion === 'box'
      const size = !active ? 1 : style.motion === 'pop' ? 1 + 0.16 * arrive : style.motion === 'single' ? 0.8 + 0.2 * arrive : 1
      context.save()
      context.translate(x + width / 2, y)
      context.scale(size, size)
      if (boxed) {
        const pad = fontSize * 0.16
        context.fillStyle = style.color
        context.beginPath()
        context.roundRect(-width / 2 - pad, -lineHeight / 2, width + pad * 2, lineHeight, fontSize * 0.2)
        context.fill()
      }
      if (layer.strokeWidth > 0 && !boxed) {
        context.strokeStyle = layer.strokeColor
        context.lineWidth = layer.strokeWidth * 2
        context.strokeText(text, -width / 2, 0)
      }
      context.fillStyle = boxed ? readableOn(style.color) : active ? style.color : layer.fill
      context.fillText(text, -width / 2, 0)
      context.restore()
    }
  }
}
