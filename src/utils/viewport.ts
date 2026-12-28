import { clamp } from './math'

export interface Size {
  width: number
  height: number
}
export interface Point {
  x: number
  y: number
}

export const MIN_ZOOM = 0.05
export const MAX_ZOOM = 8
export const FIT_PADDING = 48

/** On a phone held sideways, or above an open sheet, the full margin would leave almost nothing of the canvas. */
export const isLow = (viewport: Size) => viewport.height < 300
/** Wide pictures on an upright phone keep the margin: the buttons under them have nowhere else to go. */
const fitPadding = (viewport: Size, canvas: Size) =>
  isLow(viewport) && (viewport.height < 220 || viewport.width >= 500 || canvas.height > canvas.width) ? 14 : FIT_PADDING


/** Largest scale at which the logical canvas fits inside the viewport with padding. */
export function computeFitScale(viewport: Size, canvas: Size, padding = canvas.height > canvas.width && viewport.width >= 500 ? 16 : fitPadding(viewport, canvas)): number {
  const availableWidth = Math.max(1, viewport.width - padding * 2)
  const availableHeight = Math.max(1, viewport.height - padding * 2)
  const scale = Math.min(availableWidth / canvas.width, availableHeight / canvas.height)
  return clamp(scale, MIN_ZOOM, MAX_ZOOM)
}

/**
 * Screen-space offset of the logical canvas origin: centred in the viewport,
 * then shifted by the user's pan.
 */
export function computeCanvasOrigin(viewport: Size, canvas: Size, scale: number, pan: Point): Point {
  return {
    x: (viewport.width - canvas.width * scale) / 2 + pan.x,
    y: (viewport.height - canvas.height * scale) / 2 + pan.y,
  }
}

export function screenToLogical(point: Point, origin: Point, scale: number): Point {
  return { x: (point.x - origin.x) / scale, y: (point.y - origin.y) / scale }
}

/**
 * Returns the pan that keeps the logical point under `anchor` stationary when
 * zooming from `oldScale` to `newScale` (standard zoom-to-cursor behaviour).
 */
export function panForZoomAtPoint(
  viewport: Size,
  canvas: Size,
  pan: Point,
  oldScale: number,
  newScale: number,
  anchor: Point,
): Point {
  const origin = computeCanvasOrigin(viewport, canvas, oldScale, pan)
  const logical = screenToLogical(anchor, origin, oldScale)
  const centredX = (viewport.width - canvas.width * newScale) / 2
  const centredY = (viewport.height - canvas.height * newScale) / 2
  return { x: anchor.x - logical.x * newScale - centredX, y: anchor.y - logical.y * newScale - centredY }
}
