import { KEY_SHADER, keyPixels, keySettings } from '../engine/chroma'
import type { ChromaKey } from '../engine/types'

/** Takes the green screen out of a picture: on the graphics card, or pixel by pixel without one. */

type Picture = CanvasImageSource & TexImageSource

interface Card {
  canvas: HTMLCanvasElement
  gl: WebGLRenderingContext
  uniform: (name: string) => WebGLUniformLocation | null
}

const VERTEX = 'attribute vec2 corner; varying vec2 at; void main() { at = vec2(corner.x, -corner.y) * 0.5 + 0.5; gl_Position = vec4(corner, 0.0, 1.0); }'

let card: Card | null | undefined
let plain: HTMLCanvasElement | null = null

function openCard(): Card | null {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true })
  const program = gl?.createProgram()
  if (!gl || !program) return null
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, KEY_SHADER]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const corner = gl.getAttribLocation(program, 'corner')
  gl.enableVertexAttribArray(corner)
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  for (const [name, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, value)
  // The card can be taken away, for example when the computer sleeps; the next picture opens it again.
  canvas.addEventListener('webglcontextlost', () => (card = undefined), { once: true })
  return { canvas, gl, uniform: (name) => gl.getUniformLocation(program, name) }
}

/** The result is only valid until the next call. */
export function keyPicture(picture: Picture, key: ChromaKey, width: number, height: number): HTMLCanvasElement | null {
  const settings = keySettings(key)
  const size = { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) }
  if (card === undefined) card = openCard()
  if (card && Math.max(size.width, size.height) <= card.gl.getParameter(card.gl.MAX_TEXTURE_SIZE)) {
    const { canvas, gl, uniform } = card
    if (canvas.width !== size.width || canvas.height !== size.height) Object.assign(canvas, size)
    gl.viewport(0, 0, size.width, size.height)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture)
    gl.uniform2f(uniform('target'), ...settings.chroma)
    gl.uniform2f(uniform('range'), settings.clear, settings.solid)
    gl.uniform3f(uniform('channel'), Number(settings.channel === 0), Number(settings.channel === 1), Number(settings.channel === 2))
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    if (gl.getError() === gl.NO_ERROR) return canvas
  }
  plain ??= document.createElement('canvas')
  Object.assign(plain, size)
  const context = plain.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  context.drawImage(picture, 0, 0, size.width, size.height)
  const pixels = context.getImageData(0, 0, size.width, size.height)
  keyPixels(pixels.data, settings)
  context.putImageData(pixels, 0, 0)
  return plain
}
