import { layerEnd } from '../engine/layer-transitions'
import { maskFromOutline } from '../engine/masks'
import { simplifyLine, withPath } from '../engine/motion-path'
import { pivotOffset } from '../engine/geometry'
import type { Layer } from '../engine/types'
import { useEditorStore } from '../stores/editor-store'
import { selectActiveScene, selectLayers, useProjectStore } from '../stores/project-store'
import { useStageStore } from '../stores/stage-store'
import type { Point } from '../utils/viewport'

/** Frames a new path takes: three seconds from the playhead, or as much of that as the layer is there for. */
export function pathSpan(layer: Layer): { from: number; to: number } {
  const state = useProjectStore.getState()
  const { fps } = state.project
  const end = layerEnd(layer, selectActiveScene(state).durationFrames) - 1
  const { currentFrame } = useEditorStore.getState()
  const from = currentFrame >= layer.inFrame && end - currentFrame >= fps / 2 ? currentFrame : layer.inFrame
  return { from, to: Math.max(from + 1, Math.min(end, from + fps * 3)) }
}

/** Plays the part of the scene in which a path was just made. */
export function playPath(from: number, to: number): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const { playPart, currentFrame, showPart } = useEditorStore.getState()
  showPart(from, to + 1, playPart?.back ?? currentFrame)
}

const layerWith = (id: string) => selectLayers(useProjectStore.getState()).find((layer) => layer.id === id)

/** Turns a line drawn on the canvas into the way a layer moves. */
export function finishDrawnPath(id: string, line: readonly Point[], pixel: number): void {
  useStageStore.getState().setTool(null)
  const layer = layerWith(id)
  if (!layer) return
  let points = simplifyLine(line, 2.5 * pixel)
  for (let tolerance = 5; points.length > 24; tolerance *= 1.6) points = simplifyLine(line, tolerance * pixel)
  const reach = Math.max(...line.map((point) => Math.hypot(point.x - line[0].x, point.y - line[0].y)), 0)
  if (points.length < 2 || reach < 12 * pixel) {
    useEditorStore.getState().notify('info', 'That was too short for a path. Hold the button down and draw a longer line.')
    return
  }
  const pivot = pivotOffset(layer)
  const { from, to } = pathSpan(layer)
  useProjectStore.getState().changeLayer(id, (current) => withPath(current, points.map((point) => ({ x: point.x - pivot.x, y: point.y - pivot.y })), from, to))
  playPath(from, to)
}

/** Turns an outline, in shares of the layer's box, into its mask. */
export function finishDrawnMask(id: string, outline: readonly Point[], pixel: Point): void {
  const { setTool, setEditingMask } = useStageStore.getState()
  setTool(null)
  let points = simplifyLine(outline, 2.5 * Math.min(pixel.x, pixel.y))
  for (let tolerance = 4; points.length > 40; tolerance *= 1.6) points = simplifyLine(outline, tolerance * Math.min(pixel.x, pixel.y))
  const mask = maskFromOutline(points.slice(0, -1).length >= 3 ? points.slice(0, -1).map(({ x, y }) => [x, y]) : points.map(({ x, y }) => [x, y]))
  if (!mask) {
    useEditorStore.getState().notify('info', 'Draw all the way around what should stay visible.')
    return
  }
  setEditingMask(true)
  useProjectStore.getState().updateLayer(id, { mask })
}
