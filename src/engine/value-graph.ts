import type { BezierCurve } from '../utils/bezier'
import { clamp, roundTo } from '../utils/math'
import { moveKeyframesInLayer, setKeyframesEasingInLayer, setKeyframeValues } from './keyframe-operations'
import { DEFAULT_BEZIER } from './types'
import type { AnimatableProperty, EasingName, Keyframe, KeyframeRef, Layer } from './types'

/** Rules of the graph editor: what a value looks like as a height, and what dragging does to keyframes. */

export type GraphProperty = Exclude<AnimatableProperty, 'fill'>

export const GRAPH_COLORS: Record<GraphProperty, string> = {
  x: '#f0716a', y: '#57b56b', width: '#e08a3c', height: '#4aa3df', rotation: '#a985ee', opacity: '#d9b13b', scale: '#e36fb0', reveal: '#35b3a6',
  maskX: '#f29a8e', maskY: '#8fcf83', maskWidth: '#e6ac73', maskHeight: '#7fc0ea', maskRotation: '#c5abf5', maskFeather: '#b9b9c6', tiltX: '#ff9f6e', tiltY: '#6ed0ff',
}

/** How values are shown: shares as percent, the rest as they are. */
export function graphUnit(property: GraphProperty): { factor: number; unit: string; decimals: number } {
  if (property === 'rotation' || property === 'maskRotation' || property === 'tiltX' || property === 'tiltY') return { factor: 1, unit: '°', decimals: 1 }
  if (property === 'maskFeather') return { factor: 1, unit: '%', decimals: 0 }
  if (property === 'x' || property === 'y' || property === 'width' || property === 'height') return { factor: 1, unit: '', decimals: 0 }
  return { factor: 100, unit: '%', decimals: 0 }
}
export function formatGraphValue(property: GraphProperty, value: number): string {
  const { factor, unit, decimals } = graphUnit(property)
  return `${roundTo(value * factor, decimals)}${unit}`
}

/** Curves that look like the named easings, to start bending from. */
const LIKE: Record<Exclude<EasingName, 'custom'>, BezierCurve> = {
  linear: [1 / 3, 1 / 3, 2 / 3, 2 / 3],
  easeIn: [0.32, 0, 0.67, 0],
  easeOut: [0.33, 1, 0.68, 1],
  easeInOut: [0.65, 0, 0.35, 1],
  hold: [1 / 3, 0, 2 / 3, 0],
}
export const curveOf = (key: Pick<Keyframe, 'easing' | 'bezier'>): BezierCurve => (key.easing === 'custom' ? (key.bezier ?? DEFAULT_BEZIER) : LIKE[key.easing])

/** Lowest and highest value to show, with room above and below. */
export function graphRange(values: readonly number[]): { low: number; high: number } {
  const low = Math.min(...values)
  const high = Math.max(...values)
  const span = high - low
  const room = span > 1e-6 ? span * 0.12 : Math.max(Math.abs(high) * 0.2, 0.5)
  return { low: low - room, high: high + room }
}

/** Round numbers between two values, about `count` of them. */
export function graphTicks(low: number, high: number, count: number): number[] {
  const rough = (high - low) / Math.max(1, count)
  if (!(rough > 0)) return []
  const size = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 5, 10].map((factor) => factor * size).find((candidate) => candidate >= rough) ?? rough
  return Array.from({ length: Math.floor(high / step) - Math.ceil(low / step) + 1 }, (_, index) => roundTo((Math.ceil(low / step) + index) * step, 6))
}

type Ref = Pick<KeyframeRef, 'property' | 'keyframeId'>

/** Moves keys in time, and in value where one is given. */
export function dragGraphKeys<T extends Layer>(layer: T, refs: readonly Ref[], frames: number, values: ReadonlyMap<string, number>, lastFrame: number): T {
  return setKeyframeValues(moveKeyframesInLayer(layer, refs, frames, lastFrame), values)
}

/** Pulls a handle of the curve between two keys. Its place is given as shares of the way between them. */
export function dragGraphHandle<T extends Layer>(layer: T, property: AnimatableProperty, keyframeId: string, end: 'start' | 'end', to: { x: number; y: number }): T {
  const key = layer.animation.tracks[property]?.find((candidate) => candidate.id === keyframeId)
  if (!key) return layer
  const curve: BezierCurve = [...curveOf(key)]
  const at = end === 'start' ? 0 : 2
  curve[at] = roundTo(clamp(to.x, 0, 1), 3)
  curve[at + 1] = roundTo(clamp(to.y, -2, 3), 3)
  return setKeyframesEasingInLayer(layer, [{ property, keyframeId }], 'custom', curve)
}
