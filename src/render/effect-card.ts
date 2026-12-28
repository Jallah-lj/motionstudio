import { MOST_EFFECT_SPEED, proEffect } from '../engine/pro-effects'
import type { LayerEffect, ProEffectId } from '../engine/pro-effects'
import { effectShader, needsSoftCopy } from './effect-shaders'
import { cardFor, programFor } from './shader-card'
import type { Area } from './shader-card'
import { TRANSITION_VERTEX } from './transition-shaders'

/** Draws pro effects on the graphics card. Used by the editor, previews and every export alike. */

/** Shorter side of the soft copy. Wide glows are the same whatever the size of the export. */
const SOFT = 128

const copies = [0, 1].map(() => document.createElement('canvas'))

/** The picture made small in halves, so that no bright dot gets lost or flickers. */
function softCopy(picture: HTMLCanvasElement | HTMLImageElement, frame: Area, from: Area): HTMLCanvasElement {
  const goal = Math.min(1, SOFT / Math.max(1, Math.min(frame.width, frame.height)))
  let source: HTMLCanvasElement | HTMLImageElement = picture
  let [width, height] = [from.width, from.height]
  let turn = 0
  do {
    const share = Math.max(0.5, (goal * from.width) / width)
    const [w, h] = [Math.max(1, Math.round(width * share)), Math.max(1, Math.round(height * share))]
    const canvas = copies[turn]
    turn = 1 - turn
    Object.assign(canvas, { width: w, height: h })
    const paint = canvas.getContext('2d')
    if (paint) {
      paint.imageSmoothingQuality = 'high'
      paint.drawImage(source, 0, 0, w, h)
    }
    source = canvas
    ;[width, height] = [w, h]
  } while (width > goal * from.width * 1.05 && width > 1 && height > 1)
  return source as HTMLCanvasElement
}

const prefixed = (kind: ProEffectId) => `effect-${kind}`

/**
 * `picture` shows the part `from` of the canvas; the result shows the part `to`.
 * `frame` is what the effect is laid over: the whole canvas, or the object.
 * Null where there is no graphics card.
 */
export function drawEffect(picture: HTMLCanvasElement | HTMLImageElement, from: Area, frame: Area, to: Area, effect: LayerEffect, seconds: number, whole: boolean): HTMLCanvasElement | null {
  const card = cardFor(to)
  const program = card && programFor(card, prefixed(effect.kind), TRANSITION_VERTEX, () => effectShader(effect.kind))
  if (!card || !program) return null
  const { canvas, gl } = card
  const entry = proEffect(effect.kind)
  gl.useProgram(program)
  const at = (name: string) => gl.getUniformLocation(program, name)
  if (needsSoftCopy(effect.kind)) {
    gl.activeTexture(gl.TEXTURE1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, softCopy(picture, frame, from))
  }
  gl.activeTexture(gl.TEXTURE0)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture)
  gl.uniform1i(at('picture'), 0)
  gl.uniform1i(at('small'), 1)
  gl.uniform4f(at('place'), (frame.x - from.x) / from.width, (frame.y - from.y) / from.height, frame.width / from.width, frame.height / from.height)
  gl.uniform4f(at('view'), (to.x - frame.x) / frame.width, (to.y - frame.y) / frame.height, to.width / frame.width, to.height / frame.height)
  gl.uniform1f(at('ratio'), frame.width / frame.height)
  gl.uniform1f(at('whole'), whole ? 1 : 0)
  gl.uniform1f(at('now'), (seconds * Math.min(MOST_EFFECT_SPEED, effect.speed ?? 100)) / 100)
  gl.uniform1f(at('amt'), effect.strength / 100)
  gl.uniform1f(at('siz'), (effect.size ?? 50) / 100)
  const angle = ((effect.angle ?? entry.angle ?? 0) * Math.PI) / 180
  gl.uniform2f(at('dir'), Math.cos(angle), Math.sin(angle))
  const color = effect.color ?? entry.color ?? '#ffffff'
  gl.uniform3f(at('tint'), ...([1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16) / 255) as [number, number, number]))
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  return canvas
}
