import type { LayerTransition } from '../engine/types'
import { proTransition } from '../engine/pro-transitions'
import type { Direction, ProTransitionId } from '../engine/pro-transitions'
import { cardFor, programFor } from './shader-card'
import type { Area } from './shader-card'
import { TRANSITION_VERTEX, transitionShader } from './transition-shaders'

/** Draws one side of a pro transition on the graphics card. Used by the editor, previews and every export alike. */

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

const HEADING: Record<Direction, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }

/**
 * One clip in the middle of a transition. `picture` shows the part `from` of the
 * canvas; the result shows the part `to`. `frame` is what the transition runs
 * over: the whole canvas, or the object. Null where there is no graphics card.
 */
export function drawCut(picture: HTMLCanvasElement | HTMLImageElement, from: Area, frame: Area, to: Area, cut: Cut): HTMLCanvasElement | null {
  const card = cardFor(to)
  const program = card && programFor(card, cut.kind, TRANSITION_VERTEX, () => transitionShader(cut.kind))
  if (!card || !program) return null
  const { canvas, gl } = card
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
