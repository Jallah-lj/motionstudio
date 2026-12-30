import { createId } from '../../utils/id'
import { photo } from '../event-templates'
import type { Box } from '../edit-parts'
import { GLIDE } from '../edit-parts'
import { replacePicture } from '../picture-frames'
import { createImageLayer } from '../project-factory'
import { PROPS, propAsset } from '../props'
import type { FrameId, PropId } from '../props'
import { build } from '../template-parts'
import type { LayerSpec, Tracks } from '../template-parts'

import type { AnimatableProperty, EasingName, ImageLayer, Layer, LayerSolid, SolidMaterial, TextMotion, TextMotionKind, TextUnit } from '../types'
import { NEUTRAL_ADJUST as NEUTRAL } from '../layer-looks'
import type { BezierCurve } from '../../utils/bezier'
import { upsertKeyframe } from '../animation'

/** Building blocks of the pro templates. */

export const WIDE = { width: 1920, height: 1080 }
export const SQUARE = { width: 1080, height: 1080 }
export const HEAVY = 'Archivo Black, Arial Black, Arial, sans-serif'
export const TALL = 'Anton, Impact, Haettenschweiler, Arial Narrow, sans-serif'
export const DIDONE = 'Bodoni Moda Variable, Bodoni MT, Didot, Georgia, serif'
export const CLEAN = 'Geist Variable, Segoe UI, Arial, sans-serif'
export const CODE = 'Geist Mono Variable, Cascadia Code, Consolas, monospace'
export const TYPED = 'Courier New, Courier, monospace'

type Spec = LayerSpec & { radius?: number }

export const rect = (name: string, x: number, y: number, width: number, height: number, fill: string, spec: LayerSpec = {}): Layer => build('rectangle', name, { x, y, width, height, fill, ...spec })
export const circle = (name: string, x: number, y: number, size: number, fill: string, spec: LayerSpec = {}): Layer => build('circle', name, { x: x - size / 2, y: y - size / 2, width: size, height: size, fill, ...spec })
export const words = (name: string, x: number, y: number, width: number, fontSize: number, content: string, spec: LayerSpec = {}): Layer =>
  build('text', name, { x, y, width, height: Math.ceil(fontSize * (spec.lineHeight ?? 1.2) * content.split('\n').length), fontSize, text: content, align: 'left', ...spec })

/** A frame for the user's photo or video. */
export const slot = (name: string, x: number, y: number, width: number, height: number, spec: Spec = {}): Layer => photo(name, { x, y, width, height }, spec)

/** An object, as high as its shape asks for. */
export function prop(id: PropId, x: number, y: number, width: number, spec: LayerSpec = {}): Layer {
  const { animate = {}, ...props } = spec
  const size = { x, y, width, height: (width * PROPS[id].height) / PROPS[id].width }
  const { animation } = build('rectangle', id, { ...size, animate })
  return { ...createImageLayer(propAsset(id), { name: nameOf(id), ...size }), animation, ...props } as Layer
}
const nameOf = (id: PropId) => id[0].toUpperCase() + id.slice(1)

/** A material that fills a box, with what hangs over cropped. */
export function material(id: PropId, x: number, y: number, width: number, height: number, spec: Spec = {}): Layer {
  const { radius = 0, animate = {}, ...props } = spec
  const { animation } = build('rectangle', id, { x, y, width, height, animate })
  const flat = { ...createImageLayer(propAsset(id), { name: nameOf(id), x, y, width, height }), animation, crop: { left: 0, top: 0, right: 0, bottom: 0, radius } } as ImageLayer
  return { ...replacePicture(flat, propAsset(id)), name: nameOf(id), ...props } as Layer
}

/** The user's picture inside a TV, a phone or another frame. */
export function framed(id: FrameId, x: number, y: number, width: number, name = 'Photo', spec: { radius?: number; picture?: LayerSpec; frame?: LayerSpec } = {}): Layer[] {
  const k = width / PROPS[id].width
  const { hole } = PROPS[id]
  // A little larger, so that no gap shows along the edge.
  const bleed = 3
  return [slot(name, x + hole.x * k - bleed, y + hole.y * k - bleed, hole.width * k + 2 * bleed, hole.height * k + 2 * bleed, { radius: spec.radius ?? RADIUS[id], ...spec.picture }), prop(id, x, y, width, spec.frame)]
}
const RADIUS: Record<FrameId, number> = { tv: 0.42, phone: 0.28, laptop: 0.02, frame: 0, billboard: 0 }

interface Pose {
  x?: number
  y?: number
  scale?: number
  rotation?: number
  opacity?: number
  tiltX?: number
  tiltY?: number
}
export type Move = [frame: number, pose: Pose, easing?: EasingName | BezierCurve]

const REST: Required<Pose> = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, tiltX: 0, tiltY: 0 }

/** Moves several layers as one solid object. What a move leaves out stays as it was. */
export function body(layers: readonly Layer[], moves: readonly Move[], around?: { x: number; y: number }): Layer[] {
  const left = Math.min(...layers.map(({ x }) => x))
  const top = Math.min(...layers.map(({ y }) => y))
  const middle = around ?? { x: (left + Math.max(...layers.map(({ x, width }) => x + width))) / 2, y: (top + Math.max(...layers.map(({ y, height }) => y + height))) / 2 }
  let pose = REST
  const poses = moves.map(([frame, change, easing]) => ({ frame, easing, pose: (pose = { ...pose, ...change }) }))
  const groupId = layers.length > 1 ? createId() : null
  const used = (Object.keys(REST) as (keyof Pose)[]).filter((key) => poses.some((step) => step.pose[key] !== REST[key]))
  return layers.map((layer) => {
    const from = { x: layer.x + layer.width / 2 - middle.x, y: layer.y + layer.height / 2 - middle.y }
    const turn = (layer.rotation * Math.PI) / 180
    // Written down for the layer as it lies, since what it turns around lies there too.
    const own = { x: -(from.x * Math.cos(turn) + from.y * Math.sin(turn)), y: -(-from.x * Math.sin(turn) + from.y * Math.cos(turn)) }
    let next: Layer = { ...layer, groupId: layer.groupId ?? groupId }
    if (used.includes('tiltX') || used.includes('tiltY')) next = { ...next, tiltAround: { x: Math.round(own.x * 10) / 10, y: Math.round(own.y * 10) / 10 } }
    const set = (property: AnimatableProperty, value: (pose: Required<Pose>) => number) => {
      const values = poses.map((step) => value(step.pose))
      if (values.every((one) => one === values[0])) next = { ...next, [property]: values[0] } as Layer
      else poses.forEach(({ frame, easing = GLIDE }, index) => {
          const custom = Array.isArray(easing)
          next = upsertKeyframe(next, property, frame, values[index], custom ? 'custom' : easing, custom ? easing : undefined)
        })
    }
    const seen = ({ x, y, scale, rotation }: Required<Pose>) => {
      const angle = (rotation * Math.PI) / 180
      return { x: x + (from.x * Math.cos(angle) - from.y * Math.sin(angle)) * scale - from.x, y: y + (from.x * Math.sin(angle) + from.y * Math.cos(angle)) * scale - from.y }
    }
    set('x', (one) => layer.x + seen(one).x)
    set('y', (one) => layer.y + seen(one).y)
    for (const key of used) {
      if (key === 'x' || key === 'y') continue
      set(key, (one) => (key === 'rotation' ? layer.rotation + one.rotation : key === 'opacity' ? layer.opacity * one.opacity : one[key]))
    }
    return next
  })
}

/** Shows layers for a part of the video only. */
export const during = (from: number, to: number | null, layers: readonly Layer[]): Layer[] => layers.map((layer) => ({ ...layer, inFrame: from, outFrame: to }))

export const letters = (kind: TextMotionKind, by: TextUnit = 'letter', frames = 12, stagger = 2, color = '#ffd21f', leave = false): { motion: TextMotion } => ({ motion: { kind, by, frames, stagger, color, leave } })
export const glow = (color: string, blur = 40) => ({ shadow: { color, blur, offsetX: 0, offsetY: 0 } })
export const lift = (blur = 40, offsetY = 20, color = '#000000') => ({ shadow: { color, blur, offsetX: 0, offsetY } })
export const fade = (from: string, to: string, angle = 90): LayerSpec => ({ fill: from, gradient: { type: 'linear', angle, color: to, startOpacity: 1, endOpacity: 1 } })
/** The soft shadow under something that stands or floats above the floor, darkest in the middle. */
export const footprint = (x: number, y: number, width: number, height: number, color = '#000000', opacity = 0.6, spec: LayerSpec = {}): Layer =>
  circle('Contact shadow', x, y, width, color, { y: y - height / 2, height, opacity, mask: { shape: 'ellipse', x: 0.5, y: 0.5, width: 0.46, height: 0.36, rotation: 0, feather: 100, round: 0, invert: false }, ...spec })
/** A solid object: its material, thickness and rounded edges, and how much the floor mirrors it. */
export const solid = (material: SolidMaterial, depth: number, edge = 6, floor = 0, light = 0): { solid: LayerSolid } => ({ solid: { material, depth, edge, floor, light } })
/** A soft pool of light on a wall. */
export const pool = (x: number, y: number, size: number, color: string, strength: number, spec: LayerSpec = {}): Layer =>
  circle('Light', x, y, size, color, { gradient: { type: 'radial', angle: 0, color, startOpacity: strength, endOpacity: 0 }, ...spec })
/** Darkens towards one side so words can be read. */
export const shade = (x: number, y: number, width: number, height: number, angle = 90, strength = 0.85, color = '#000000'): Layer =>
  rect('Shade', x, y, width, height, color, { gradient: { type: 'linear', angle, color, startOpacity: 0, endOpacity: strength } })
export const flames = (height: number, heat = 65, color = '#ff6a14', only = false) => ({ fire: { height, heat, color, ...(only ? { only } : {}) } })
/** Fire along the bottom of the canvas. */
export const ground = (size: Pick<Box, 'width' | 'height'>, height: number, heat = 65, color = '#ff6a14', spec: LayerSpec = {}): Layer =>
  rect('Flames', -20, size.height - Math.max(24, height / 16), size.width + 40, Math.max(24, height / 16) + 20, color, { ...flames(height, heat, color, true), ...spec })

export const appear = (frame: number, length = 12): Tracks => ({ opacity: [[frame, 0], [frame + length, 1]] })
export const slide = (property: 'x' | 'y', to: number, distance: number, frame: number, length = 20): Tracks => ({ [property]: [[frame, to + distance, GLIDE], [frame + length, to]], opacity: [[frame, 0], [frame + 8, 1]] })
export const grow = (property: 'width' | 'height', to: number, frame: number, length = 20): Tracks => ({ [property]: [[frame, 1, GLIDE], [frame + length, to]], opacity: [[Math.max(0, frame - 1), frame > 0 ? 0 : 1, 'hold'], [Math.max(1, frame), 1]] })

/** Repeats something with its index. */
export const times = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => make(index))
export { NEUTRAL }

/** Puts layers written for an upright card where they lie once the card is turned. */
export function tilted<T extends { x: number; y: number; width: number; height: number }>(x: number, y: number, width: number, height: number, turn: number, layers: T[]): T[] {
  const angle = (turn * Math.PI) / 180
  const middle = { x: x + width / 2, y: y + height / 2 }
  return layers.map((layer) => {
    const from = { x: layer.x + layer.width / 2 - middle.x, y: layer.y + layer.height / 2 - middle.y }
    return { ...layer, x: middle.x + from.x * Math.cos(angle) - from.y * Math.sin(angle) - layer.width / 2, y: middle.y + from.x * Math.sin(angle) + from.y * Math.cos(angle) - layer.height / 2 }
  })
}

/** A card and what is on it, turned as one. */
export function card(x: number, y: number, width: number, height: number, turn: number, back: LayerSpec & { fill: string }, layers: Layer[]): Layer[] {
  const { fill, ...spec } = back
  return [rect('Card', x, y, width, height, fill, { rotation: turn, ...spec }), ...tilted(x, y, width, height, turn, layers).map((layer) => ({ ...layer, rotation: layer.rotation + turn }))]
}
export const SCRIPTED = 'Caveat Variable, Segoe Script, Bradley Hand, cursive'
