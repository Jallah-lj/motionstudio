import type { LayerTransition } from '../engine/types'
import { proTransition } from '../engine/pro-transitions'
import type { Direction, ProTransitionId } from '../engine/pro-transitions'
import { TRANSITION_VERTEX, transitionShader } from './transition-shaders'

/** Draws one side of a pro transition on the graphics card. Used by the editor, previews and every export alike. */

export interface Area {
  x: number
  y: number
  width: number
  height: number
}

export interface Cut {
  kind: ProTransitionId
  /** 0: only the old picture, 1: only the new one. */
  now: number
  arriving: boolean
  /** Lies below the other clip, which is the one that is cut out. */
  under: boolean
  /** Fills the canvas, rather than being an object on it. */
  whole: boolean
  direction?: Direction
  color?: string
}

export const cutOf = (transition: LayerTransition, kind: ProTransitionId, now: number, arriving: boolean, whole: boolean): Cut => {
  const { direction, color } = proTransition(kind)
  return { kind, now, arriving, under: transition.under ?? false, whole, direction: transition.direction ?? direction, color: transition.color ?? color }
}

interface Card {
  canvas: HTMLCanvasElement
  gl: WebGLRenderingContext
  programs: Map<ProTransitionId, WebGLProgram | null>
}

/** The library's small previews play while the canvas does. One card for both would change its size several times a frame. */
const SMALL = 256
const cards = new Map<'small' | 'large', Card | null>()

function open(size: 'small' | 'large'): Card | null {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, depth: false })
  if (!gl) return null
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  for (const [name, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, value)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 1, 1, -1, 0, 1, -1, 1, 0, 1, 1, 1, 0, 1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0)
  canvas.addEventListener('webglcontextlost', () => cards.delete(size), { once: true })
  return { canvas, gl, programs: new Map() }
}

function programFor({ gl, programs }: Card, kind: ProTransitionId): WebGLProgram | null {
  const known = programs.get(kind)
  if (known !== undefined) return known
  const program = gl.createProgram()
  if (!program) return null
  for (const [type, source] of [[gl.VERTEX_SHADER, TRANSITION_VERTEX], [gl.FRAGMENT_SHADER, transitionShader(kind)]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (import.meta.env.DEV && !gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(`Transition ${kind}: ${gl.getShaderInfoLog(shader)}`)
    gl.attachShader(program, shader)
  }
  gl.bindAttribLocation(program, 0, 'corner')
  gl.linkProgram(program)
  const ready = gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null
  programs.set(kind, ready)
  return ready
}

const HEADING: Record<Direction, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }

/**
 * One clip in the middle of a transition. `picture` shows the part `from` of the
 * canvas; the result shows the part `to`. `frame` is what the transition runs
 * over: the whole canvas, or the object. Null where there is no graphics card.
 */
export function drawCut(picture: HTMLCanvasElement | HTMLImageElement, from: Area, frame: Area, to: Area, cut: Cut): HTMLCanvasElement | null {
  const size = to.width <= SMALL && to.height <= SMALL ? 'small' : 'large'
  let card = cards.get(size)
  if (card === undefined) cards.set(size, (card = open(size)))
  if (!card) return null
  const { canvas, gl } = card
  const program = programFor(card, cut.kind)
  if (!program) return null
  if (canvas.width !== to.width || canvas.height !== to.height) Object.assign(canvas, { width: to.width, height: to.height })
  gl.viewport(0, 0, to.width, to.height)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  gl.useProgram(program)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture)
  const at = (name: string) => gl.getUniformLocation(program, name)
  const color = cut.color ?? '#000000'
  gl.uniform4f(at('place'), (frame.x - from.x) / from.width, (frame.y - from.y) / from.height, frame.width / from.width, frame.height / from.height)
  gl.uniform4f(at('view'), (to.x - frame.x) / frame.width, (to.y - frame.y) / frame.height, to.width / frame.width, to.height / frame.height)
  gl.uniform2f(at('pixels'), frame.width, frame.height)
  gl.uniform1f(at('ratio'), frame.width / frame.height)
  gl.uniform1f(at('now'), cut.now)
  gl.uniform1f(at('side'), cut.arriving ? 1 : 0)
  gl.uniform1f(at('under'), cut.under ? 1 : 0)
  gl.uniform1f(at('whole'), cut.whole ? 1 : 0)
  gl.uniform2f(at('dir'), ...HEADING[cut.direction ?? 'left'])
  gl.uniform3f(at('tint'), ...([1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16) / 255) as [number, number, number]))
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  return canvas
}
