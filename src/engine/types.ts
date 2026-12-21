/**
 * Core document model for MotionStudio.
 *
 * These types are framework-agnostic: nothing here knows about React, Konva or
 * storage. Rendering, persistence and the future timeline engine all depend on
 * this module, never the other way around.
 */

/** Bump when the persisted shape changes; add a migration in project-serializer.ts. */
export const CURRENT_SCHEMA_VERSION = 1

export type LayerType = 'rectangle' | 'circle' | 'text'

/** Numeric layer properties that the animation engine can interpolate. */
export const ANIMATABLE_PROPERTIES = ['x', 'y', 'width', 'height', 'rotation', 'opacity'] as const
export type AnimatableProperty = (typeof ANIMATABLE_PROPERTIES)[number]

export const EASINGS = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'hold'] as const
export type EasingName = (typeof EASINGS)[number]

/** A value of one property at one frame. `easing` shapes the segment *leaving* this keyframe. */
export interface Keyframe {
  id: string
  frame: number
  value: number
  easing: EasingName
}

export type KeyframeTracks = Partial<Record<AnimatableProperty, Keyframe[]>>

export interface LayerAnimation {
  tracks: KeyframeTracks
}

/**
 * Properties shared by every layer. `x`/`y` are the top-left of the unrotated
 * bounding box in logical canvas pixels; rotation (degrees) pivots on that point.
 */
export interface BaseLayer {
  id: string
  name: string
  type: LayerType
  x: number
  y: number
  width: number
  height: number
  rotation: number
  /** 0..1 */
  opacity: number
  /** #RRGGBB or #RRGGBBAA */
  fill: string
  visible: boolean
  locked: boolean
  /** Stacking order within the scene. 0 is the bottom-most layer. */
  zIndex: number
  animation: LayerAnimation
}

export interface RectangleLayer extends BaseLayer {
  type: 'rectangle'
  cornerRadius: number
}

export interface CircleLayer extends BaseLayer {
  type: 'circle'
}

export type TextAlign = 'left' | 'center' | 'right'

export interface TextLayer extends BaseLayer {
  type: 'text'
  text: string
  fontSize: number
  fontFamily: string
  fontStyle: 'normal' | 'bold' | 'italic' | 'italic bold'
  align: TextAlign
}

export type Layer = RectangleLayer | CircleLayer | TextLayer

/** Editable fields common to all layers. */
export type BaseLayerPatch = Partial<Omit<BaseLayer, 'id' | 'type' | 'animation'>>
export type TextLayerPatch = Partial<Pick<TextLayer, 'text' | 'fontSize' | 'fontFamily' | 'fontStyle' | 'align'>>
export type RectangleLayerPatch = Partial<Pick<RectangleLayer, 'cornerRadius'>>
export type LayerPatch = BaseLayerPatch & TextLayerPatch & RectangleLayerPatch

export interface Scene {
  id: string
  name: string
  durationFrames: number
  /** Canvas background colour, #RRGGBB */
  background: string
  layers: Layer[]
}

export interface Project {
  schemaVersion: typeof CURRENT_SCHEMA_VERSION
  id: string
  name: string
  /** Logical canvas resolution in pixels. */
  width: number
  height: number
  fps: number
  /** ISO-8601 timestamps */
  createdAt: string
  updatedAt: string
  scenes: Scene[]
}

export interface ProjectSummary {
  id: string
  name: string
  updatedAt: string
}

/** Limits shared by the schema and the UI so they never disagree. */
export const LIMITS = {
  nameLength: 120,
  textLength: 5000,
  layersPerScene: 2000,
  scenesPerProject: 100,
  keyframesPerTrack: 10_000,
  minCanvasSize: 16,
  maxCanvasSize: 8192,
  minFps: 1,
  maxFps: 120,
  maxDurationFrames: 100_000,
  minLayerSize: 1,
  maxCoordinate: 1_000_000,
  minFontSize: 1,
  maxFontSize: 1000,
} as const
