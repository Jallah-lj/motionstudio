import type { BezierCurve } from '../utils/bezier'

/**
 * Core document model for MotionStudio.
 *
 * These types are framework-agnostic: nothing here knows about React, Konva or
 * storage. Rendering, persistence and the future timeline engine all depend on
 * this module, never the other way around.
 */

/** Bump when the persisted shape changes; add a migration in project-serializer.ts. */
export const CURRENT_SCHEMA_VERSION = 4

export type LayerType = 'rectangle' | 'circle' | 'text' | 'image'
/** Layer types that the drawing tools create directly. */
export type ShapeLayerType = Exclude<LayerType, 'image'>

/** Layer properties that the animation engine can interpolate. `fill` keys hold colours as numbers (utils/color.ts). */
export const ANIMATABLE_PROPERTIES = ['x', 'y', 'width', 'height', 'rotation', 'opacity', 'fill', 'scale', 'reveal'] as const
export type AnimatableProperty = (typeof ANIMATABLE_PROPERTIES)[number]

export const EASINGS = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'hold', 'custom'] as const
export type EasingName = (typeof EASINGS)[number]

/** A value of one property at one frame. `easing` shapes the segment *leaving* this keyframe. */
export interface Keyframe {
  id: string
  frame: number
  value: number
  easing: EasingName
  /** Timing curve, used when `easing` is 'custom'. */
  bezier?: BezierCurve
}

export type KeyframeTracks = Partial<Record<AnimatableProperty, Keyframe[]>>

/** Curve used by 'custom' easing until the user edits it (a gentle ease-in-out). */
export const DEFAULT_BEZIER: BezierCurve = [0.42, 0, 0.58, 1]

/** Point that rotation turns around. */
export type Pivot = 'center' | 'topLeft'

/** Soft copy of the object drawn behind it. With no offset it reads as a glow. */
export interface LayerShadow {
  /** #RRGGBB */
  color: string
  blur: number
  offsetX: number
  offsetY: number
}

export interface LayerAnimation {
  tracks: KeyframeTracks
}

/**
 * Properties shared by every layer. `x`/`y` are the top-left of the unrotated
 * bounding box in logical canvas pixels; rotation (degrees) turns around `pivot`.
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
  /** New layers use 'center'; layers rotated before schema v3 keep 'topLeft' so they don't move. */
  pivot: Pivot
  /** Layers sharing a group id are selected together. */
  groupId: string | null
  /** 0..1 */
  opacity: number
  /** #RRGGBB or #RRGGBBAA */
  fill: string
  visible: boolean
  locked: boolean
  /** Stacking order within the scene. 0 is the bottom-most layer. */
  zIndex: number
  /** Size multiplier around `pivot`, on top of width/height. Lets text zoom too. */
  scale: number
  /** 0..1: how much of a text layer's content is typed out. Other layers ignore it. */
  reveal: number
  /** Outline colour (#RRGGBB) and width; 0 means no outline. */
  strokeColor: string
  strokeWidth: number
  shadow: LayerShadow | null
  /** First frame the layer is on screen. */
  inFrame: number
  /** Frame at which the layer leaves the screen (exclusive); null = until the scene ends. */
  outFrame: number | null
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

/** A bitmap placed on the canvas. Pixels live in `Project.assets`, referenced by id. */
export interface ImageLayer extends BaseLayer {
  type: 'image'
  assetId: string
}

export type Layer = RectangleLayer | CircleLayer | TextLayer | ImageLayer

export const IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const
export type ImageMimeType = (typeof IMAGE_MIME_TYPES)[number]

/**
 * An imported image. Stored as a base64 data URL produced by our own
 * re-encoder (never the raw uploaded bytes), so it is always a plain bitmap.
 */
export interface ImageAsset {
  id: string
  name: string
  mimeType: ImageMimeType
  width: number
  height: number
  dataUrl: string
}

export const AUDIO_MIME_TYPES = ['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp4', 'audio/flac', 'audio/webm'] as const
export type AudioMimeType = (typeof AUDIO_MIME_TYPES)[number]

/** A sound file, stored as a base64 data URL. Only ever handed to the browser's audio decoder. */
/** Who made a song and on what terms it may be used. */
export interface AudioCredit {
  title: string
  artist: string
  license: string
  licenseUrl: string
  sourceUrl: string
}

export interface AudioAsset {
  id: string
  name: string
  mimeType: AudioMimeType
  durationSeconds: number
  dataUrl: string
  /** Set for songs found with the music search. */
  credit?: AudioCredit
}

/** A piece of an audio asset placed on the scene's timeline. */
export interface AudioClip {
  id: string
  name: string
  assetId: string
  startFrame: number
  /** Seconds skipped at the start of the asset. */
  offset: number
  /** Seconds played. */
  duration: number
  /** Loudness multiplier, 0..2. */
  volume: number
  /** Seconds. */
  fadeIn: number
  fadeOut: number
  muted: boolean
}
export type AudioClipPatch = Partial<Omit<AudioClip, 'id' | 'assetId'>>

/** Identifies one keyframe within a project scene. */
export interface KeyframeRef {
  layerId: string
  property: AnimatableProperty
  keyframeId: string
}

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
  audio: AudioClip[]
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
  /** Shared media referenced by layers (images). */
  assets: ImageAsset[]
  /** Sounds referenced by audio clips. */
  audioAssets: AudioAsset[]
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
  assetsPerProject: 200,
  /** Max length of an encoded image data URL (~1.5 MB of image data). */
  maxAssetDataUrlLength: 2_100_000,
  maxImageDimension: 2048,
  maxImportImageBytes: 15 * 1024 * 1024,
  minScale: 0.01,
  maxScale: 50,
  maxStrokeWidth: 200,
  maxShadowBlur: 300,
  maxShadowOffset: 1000,
  audioClipsPerScene: 200,
  audioAssetsPerProject: 100,
  maxImportAudioBytes: 10 * 1024 * 1024,
  maxAudioDataUrlLength: 14_000_000,
  maxAudioSeconds: 1800,
  minClipSeconds: 0.05,
  maxVolume: 2,
} as const
