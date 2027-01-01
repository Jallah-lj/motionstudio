import type { LayerEffect } from './pro-effects'
import type { ColourGrade } from './colour-grade'
import type { BezierCurve } from '../utils/bezier'
import { PRO_TRANSITION_IDS } from './pro-transitions'
import type { Direction } from './pro-transitions'

/**
 * Core document model for MotionStudio.
 *
 * These types are framework-agnostic: nothing here knows about React, Konva or
 * storage. Rendering, persistence and the future timeline engine all depend on
 * this module, never the other way around.
 */

/** Bump when the persisted shape changes; add a migration in project-serializer.ts. */
export const CURRENT_SCHEMA_VERSION = 7

export type LayerType = 'rectangle' | 'circle' | 'shape' | 'text' | 'image' | 'video'
/** Layer types that the drawing tools create directly. */
export type ShapeLayerType = Exclude<LayerType, 'shape' | 'image' | 'video'>

/** Layer properties that the animation engine can interpolate. `fill` keys hold colours as numbers (utils/color.ts). */
export const ANIMATABLE_PROPERTIES = [
  'x', 'y', 'width', 'height', 'rotation', 'opacity', 'fill', 'scale', 'reveal',
  'maskX', 'maskY', 'maskWidth', 'maskHeight', 'maskRotation', 'maskFeather', 'tiltX', 'tiltY',
] as const
export type AnimatableProperty = (typeof ANIMATABLE_PROPERTIES)[number]
export type MaskProperty = Extract<AnimatableProperty, `mask${string}`>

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
  /**
   * Position keys only: where the handles of a curved path lie, measured from
   * `value`. x and y each hold their half of the same handle.
   */
  bendIn?: number
  bendOut?: number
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

/** Colour changes to a photo or video, each -100..100 with 0 as it was filmed; vignette and blur are 0..100. */
/** Light and colours of a picture. */
export interface PictureAdjust {
  brightness: number
  contrast: number
  saturation: number
  /** Below 0 is cooler, above 0 warmer. */
  warmth: number
  vignette: number
  blur: number
  /** Only the bright parts. */
  highlights: number
  /** Only the dark parts; above 0 brings out what is in them. */
  shadows: number
  /** Below 0 is greener, above 0 pinker. */
  tint: number
  /** Film colours: teal in the shadows, orange in the light. */
  tone: number
  /** Soft light around bright parts. */
  glow: number
  /** Lifts black to a soft grey. */
  fade: number
  grain: number
  /** Evens out skin on faces and bodies; everything else stays sharp. */
  skin: number
  /** Light on skin only. */
  skinLight: number
  /** Warmer or cooler skin, with everything else left as it is. */
  skinTone: number
  /** Crisper edges. */
  sharpness: number
  /** Depth in the middle tones: texture of cloth, clouds and faces. */
  clarity: number
  /** Takes away the speckles of dark pictures. */
  denoise: number
  /** Clears mist and flat light; below 0 adds some. */
  dehaze: number
  /** Stronger pale colours, with skin and strong colours left alone. */
  vibrance: number
  /** The very brightest and the very darkest parts. */
  whites: number
  blacks: number
  /** Curves, single colours, colour wheels and a LUT. Absent when none is used. */
  grade?: ColourGrade
}
/** The settings that are plain sliders. */
export type AdjustAmount = Exclude<keyof PictureAdjust, 'grade'>

export const FADE_SIDES = ['around', 'left', 'right', 'top', 'bottom'] as const
export type FadeSide = (typeof FADE_SIDES)[number]

/** Named like the canvas and CSS name them. */
export const BLEND_MODES = ['normal', 'multiply', 'screen', 'overlay', 'soft-light'] as const
export type BlendMode = (typeof BLEND_MODES)[number]

/** How a picture goes over into what is behind it. */
export interface PictureBlend {
  /** Which edges fade out. */
  side: FadeSide
  /** How far the fade reaches in, 0..100. */
  amount: number
  /** What the edges fade into (#RRGGBB); null lets what is behind show. */
  color: string | null
  mode: BlendMode
}

/** How much of each side is hidden, as fractions of the layer's box; radius 1 rounds the corners fully. */
export interface PictureCrop {
  left: number
  top: number
  right: number
  bottom: number
  radius: number
}

/** Makes one colour of a photo or video see-through, as with a green screen. */
export interface ChromaKey {
  /** #RRGGBB */
  color: string
  /** 0..100: how different a shade may be and still disappear. */
  tolerance: number
  /** 0..100: how gradually the edge fades. */
  softness: number
}

/** The picture as it was before its background was removed. */
export interface OriginalPicture {
  assetId: string
  /** Seconds of the original video skipped at the start of the cut-out one; 0 for photos. */
  offset: number
}

/** Runs from the layer's fill colour to `color`. */
export interface Gradient {
  type: 'linear' | 'radial'
  /** Direction in degrees for linear gradients: 0 is left to right, 90 top to bottom. */
  angle: number
  /** #RRGGBB */
  color: string
  startOpacity: number
  endOpacity: number
}

/** One caption, on screen from `start` until before `end` (scene frames). */
export interface CaptionCue {
  start: number
  end: number
  text: string
  /** Frame at which each word is spoken. Without it, or after the wording changed, it is estimated. */
  words?: number[]
}

/** How the word being spoken stands out: `color` recolours it, `box` puts it on a colour, `pop` enlarges it, `build` adds words as they come, `single` shows one word at a time. */
export const CAPTION_MOTIONS = ['color', 'box', 'pop', 'build', 'single'] as const
export type CaptionMotion = (typeof CAPTION_MOTIONS)[number]

export interface CaptionStyle {
  motion: CaptionMotion
  /** #RRGGBB */
  color: string
}

export const TRANSITION_KINDS = ['fade', 'crossfade', 'slideLeft', 'slideRight', 'slideUp', 'slideDown', 'zoomIn', 'zoomOut', 'scale', 'rotate', ...PRO_TRANSITION_IDS] as const
export type TransitionKind = (typeof TRANSITION_KINDS)[number]

export const TRANSITION_CURVES = ['smooth', 'gentle', 'snappy', 'spring', 'even'] as const
export type TransitionCurve = (typeof TRANSITION_CURVES)[number]

/** How a layer looks at the hidden end of a transition, compared with how it looks in place. */
export interface HiddenState {
  /** Canvas pixels away from its place. */
  x: number
  y: number
  /** Times its size. */
  scale: number
  /** Degrees. */
  rotation: number
  /** 0..1, times its own opacity. */
  opacity: number
}

/** How a layer arrives or leaves; see layer-transitions.ts. */
export interface LayerTransition {
  kind: TransitionKind
  frames: number
  curve: TransitionCurve
  state: HiddenState
  /** Frames by which the earlier of two clips was lengthened to stay under this transition. */
  overlap: number
  /** For pro transitions between two clips: this is the lower one, which is not cut out. */
  under?: boolean
  /** For pro transitions that go somewhere, or have a colour of their own. */
  direction?: Direction
  color?: string
}

export const MASK_SHAPES = ['rectangle', 'ellipse', 'heart', 'star', 'diamond', 'hexagon', 'cloud', 'free'] as const
export type MaskShape = (typeof MASK_SHAPES)[number]

/** Shows only part of a layer. Places and sizes are shares of the layer's box, so the mask moves and grows with it. */
export interface LayerMask {
  shape: MaskShape
  /** Middle of the mask. */
  x: number
  y: number
  width: number
  height: number
  /** Degrees. */
  rotation: number
  /** 0 is a sharp edge, 100 as soft as it gets. */
  feather: number
  /** Rounds the corners of a rectangle, 0..100. */
  round: number
  /** Hides what is inside instead. */
  invert: boolean
  /** Outline of a drawn mask, as shares of the mask's own box. */
  points?: [number, number][]
}

/** Flames that rise from whatever the layer shows. */
export interface LayerFire {
  /** How far they reach, in canvas pixels. */
  height: number
  /** How dense and bright they are, 1..100. */
  heat: number
  /** Middle of the flames, #RRGGBB; their core is lighter and their tips are darker. */
  color: string
  /** Shows the flames without the layer they come from. */
  only?: boolean
  /** Burns downwards, as under a rocket. */
  down?: boolean
}

export const SOLID_MATERIALS = ['matte', 'gloss', 'metal', 'chrome', 'gold'] as const
export type SolidMaterial = (typeof SOLID_MATERIALS)[number]

/** Makes a layer a solid object with thickness, a material and light; see render/solid.ts. */
export interface LayerSolid {
  /** How thick it is, in canvas pixels. */
  depth: number
  /** How far its edges are rounded, in canvas pixels. */
  edge: number
  /** `metal` keeps the layer's own colours; `chrome` and `gold` replace them. */
  material: SolidMaterial
  /** Degrees the studio lights are turned around it; 0 has the main light at the top left. */
  light: number
  /** How strongly the floor under it mirrors it, 0..100. */
  floor: number
}

export const RETOUCH_KINDS = ['smooth', 'heal', 'light', 'tone', 'eyes', 'teeth', 'slim', 'size', 'length', 'detail', 'blur'] as const
export type RetouchKind = (typeof RETOUCH_KINDS)[number]

/** Where a retouched place is at a moment: frames since the clip's first picture, shares of the layer's box and size against the start. */
export interface RetouchPoint {
  at: number
  x: number
  y: number
  scale: number
}

/** One retouched place of a photo or video, see retouch.ts. */
export interface RetouchSpot {
  id: string
  kind: RetouchKind
  /** Middle and size, as shares of the layer's box. */
  x: number
  y: number
  width: number
  height: number
  /** Degrees. */
  rotation: number
  /** 0..100, or from -100 for those that go both ways. */
  amount: number
  /** Follows something in the video. */
  path?: RetouchPoint[]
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
  /** Photos and videos only. */
  adjust: PictureAdjust | null
  crop: PictureCrop | null
  key: ChromaKey | null
  blend: PictureBlend | null
  /** Shapes and text only. */
  gradient: Gradient | null
  /** First frame the layer is on screen. */
  inFrame: number
  /** Frame at which the layer leaves the screen (exclusive); null = until the scene ends. */
  outFrame: number | null
  enter: LayerTransition | null
  exit: LayerTransition | null
  animation: LayerAnimation
  mask?: LayerMask
  /** Smears fast movement as a camera would, 1..100. Absent means sharp. */
  motionBlur?: number
  /** Turns to face the direction it moves in. */
  followPath?: boolean
  /** Turned in depth, in degrees: over its level axis and around its upright one. */
  tiltX?: number
  tiltY?: number
  /** What it turns around in depth, in canvas pixels from its middle, so that several layers can turn as one object. */
  tiltAround?: { x: number; y: number }
  /** Pro effects, drawn one after the other. On an adjustment layer they change everything below it. */
  effects?: LayerEffect[]
  fire?: LayerFire
  /** Thickness and material; absent for flat layers. */
  solid?: LayerSolid
  /** Retouched places. Photos and videos only. */
  retouch?: RetouchSpot[]
  /** Moves a video inside its own frame: against the shaking of the camera, or so that somebody stays in view. */
  steer?: PictureSteer
}

/** The frame on the canvas stays where it is; only the picture in it moves. */
export interface PictureSteer {
  kind: 'steady' | 'subject'
  /** How much larger the picture is drawn, so that no edge comes into view. */
  zoom: number
  /** Shares of the layer's box, by frames since the video's first picture. */
  path?: { at: number; x: number; y: number }[]
  /** Where it is at one frame, once the path has been read. */
  x?: number
  y?: number
}

export interface RectangleLayer extends BaseLayer {
  type: 'rectangle'
  cornerRadius: number
  /** An adjustment layer: instead of being painted itself, it changes the light and colours (`adjust`) of everything below it. */
  adjustment?: boolean
}

export interface CircleLayer extends BaseLayer {
  type: 'circle'
}

/** Outlines drawn by shapes.ts. Saved in projects, so names must stay. */
export const SHAPE_IDS = [
  'triangle', 'right-triangle', 'diamond', 'pentagon', 'hexagon', 'octagon', 'parallelogram', 'star', 'sparkle', 'burst', 'heart', 'arrow', 'double-arrow',
  'chevron', 'plus', 'check', 'speech', 'cloud', 'half-circle', 'drop', 'moon', 'bolt', 'ribbon', 'flower',
  'play', 'trapezoid', 'shield', 'house', 'crown', 'gem', 'tag', 'leaf', 'egg', 'cross', 'star-4', 'star-6', 'gear', 'seal', 'clover', 'pin', 'hourglass', 'banner', 'flag', 'tooltip',
] as const
export type ShapeId = (typeof SHAPE_IDS)[number]

/** Any other outline, stretched to fill the layer's box. */
export interface OutlineLayer extends BaseLayer {
  type: 'shape'
  shape: ShapeId
}

export type TextAlign = 'left' | 'center' | 'right'

export interface TextLayer extends BaseLayer {
  type: 'text'
  text: string
  fontSize: number
  fontFamily: string
  fontStyle: 'normal' | 'bold' | 'italic' | 'italic bold'
  align: TextAlign
  /** Set for captions: what is shown then comes from here instead of `text`. */
  captions: CaptionCue[] | null
  /** Null shows whole captions without marking the spoken word. */
  captionStyle: CaptionStyle | null
  /** Only on layers resolved for a frame, never stored: the word being spoken and for how many frames. */
  spoken?: { word: number; since: number }
  /** Extra room between letters, in percent of the font size. Absent means none. */
  letterSpacing?: number
  /** Distance between lines as a multiple of the font size. Absent means 1.2. */
  lineHeight?: number
  /** How the text is shown; what was typed stays as it is. */
  textCase?: TextCase
  /** Bends the text along a circle: 100 is a full circle upwards, -100 downwards. */
  bend?: number
  /** A coloured panel behind the text. */
  box?: TextBox
  /** Parts of the text that look different, in order and without overlaps. */
  spans?: TextSpan[]
  /** Letters, words or lines moving one after another. */
  motion?: TextMotion
  /** Only on layers resolved for a frame, never stored: frames since the layer appeared, and until it leaves. */
  played?: { since: number; left: number | null }
}

export const TEXT_CASES = ['upper', 'lower', 'title'] as const
export type TextCase = (typeof TEXT_CASES)[number]

export const TEXT_BOX_FITS = ['text', 'lines'] as const
export interface TextBox {
  /** #RRGGBB */
  color: string
  opacity: number
  /** Percent of the font size. */
  padding: number
  /** 0 is square, 100 as round as it gets. */
  radius: number
  /** One panel around everything, or one behind each line. */
  fit: (typeof TEXT_BOX_FITS)[number]
}

/** Characters `start` up to `end` of the typed text, counted like JavaScript strings. */
export interface TextSpan {
  start: number
  end: number
  /** #RRGGBB */
  color?: string
  fontStyle?: TextLayer['fontStyle']
  /** Multiple of the layer's font size. */
  size?: number
  /** Colour of a marker pen behind the words, #RRGGBB. */
  mark?: string
}
export type TextLook = Omit<TextSpan, 'start' | 'end'>

export const TEXT_MOTIONS = ['fade', 'rise', 'drop', 'pop', 'slide', 'spin', 'marker', 'wave', 'bounce', 'pulse', 'stamp', 'whip', 'swing', 'scatter', 'flicker', 'shake'] as const
export type TextMotionKind = (typeof TEXT_MOTIONS)[number]
/** Which letters or words come first. */
export const TEXT_ORDERS = ['forward', 'backward', 'middle', 'random'] as const
export type TextOrder = (typeof TEXT_ORDERS)[number]
export const TEXT_UNITS = ['letter', 'word', 'line'] as const
export type TextUnit = (typeof TEXT_UNITS)[number]
export interface TextMotion {
  kind: TextMotionKind
  by: TextUnit
  /** Frames one letter, word or line takes. For repeating motions, one round. */
  frames: number
  /** Frames between one and the next. */
  stagger: number
  /** Forward when missing. */
  order?: TextOrder
  /** Colour of the marker pen, #RRGGBB. */
  color: string
  /** Leaves the same way, in reverse. */
  leave: boolean
}

/** A bitmap placed on the canvas. Pixels live in `Project.assets`, referenced by id. */
export interface ImageLayer extends BaseLayer {
  type: 'image'
  assetId: string
  /** Set once the background was removed. */
  original: OriginalPicture | null
}

/** A video clip on the canvas. The file lives in `Project.videoAssets`; its sound plays with the scene. */
export interface VideoLayer extends BaseLayer {
  type: 'video'
  assetId: string
  /** Set once the background was removed. */
  original: OriginalPicture | null
  /**
   * Scene frame at which the video's first moment falls; may be negative. Trimming
   * and splitting only change inFrame/outFrame, so what is left never shifts.
   * Can be a fraction when the speed isn't 1.
   */
  startFrame: number
  /** 1 is normal, 0.5 half as fast. */
  speed: number
  /** Blends neighbouring pictures in slow motion. */
  smooth: boolean
  /** Loudness multiplier, 0..2. */
  volume: number
  muted: boolean
  /** Second of the video shown at `startFrame`. Absent means its beginning. */
  from?: number
  /** Plays backwards from `from`. */
  reversed?: boolean
  /** Holds the picture at `from`: a freeze frame. */
  still?: boolean
  /** Speeds up and slows down along the way, on top of `speed`. */
  ramp?: SpeedRamp
  enhance?: SoundEnhance
}

export interface SpeedRamp {
  /** Scene frames the curve covers, from `startFrame`. Before and after, the speed at its ends holds. */
  frames: number
  /** At least two, in order; the first at 0 and the last at 1. */
  points: SpeedPoint[]
}

export interface SpeedPoint {
  /** 0..1 along the curve. */
  at: number
  /** 1 is normal. */
  speed: number
}

/** Improvements to a sound, made while it is decoded so playback and export are the same. */
export const SOUND_EFFECTS = ['room', 'hall', 'echo', 'phone', 'radio', 'megaphone', 'robot', 'underwater', 'double', 'karaoke'] as const
export type SoundEffect = (typeof SOUND_EFFECTS)[number]

export interface SoundEnhance {
  /** How much background noise is removed, 0..100. */
  clean: number
  /** Clearer, more even speech. */
  voice: boolean
  /** Decibels. */
  bass: number
  mid: number
  treble: number
  /** Semitones, without changing the length. */
  pitch: number
  /** Decibels added so that sounds are equally loud. */
  level: number
  /** Makes it sound as if heard somewhere else. Absent means none. */
  effect?: SoundEffect
  /** How much of the effect, 1..100. */
  effectAmount?: number
}

export type Layer = RectangleLayer | CircleLayer | OutlineLayer | TextLayer | ImageLayer | VideoLayer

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

/** Who made a song and on what terms it may be used. */
export interface AudioCredit {
  title: string
  artist: string
  license: string
  licenseUrl: string
  sourceUrl: string
}

export const VIDEO_MIME_TYPES = ['video/mp4', 'video/webm'] as const
export type VideoMimeType = (typeof VIDEO_MIME_TYPES)[number]

/** Describes a video file. The file itself is in the media library (media/media-library.ts) under the same id. */
export interface VideoAsset {
  id: string
  name: string
  mimeType: VideoMimeType
  width: number
  height: number
  durationSeconds: number
  hasSound: boolean
  /** Bytes. */
  size: number
}

/** A sound file, stored as a base64 data URL. Only ever handed to the browser's audio decoder. */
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
  enhance?: SoundEnhance
  /** Volume that changes along the way, in order. */
  levels?: VolumePoint[]
}

export interface VolumePoint {
  /** Second in the sound itself, so trimming and splitting leave the volume where it was. */
  at: number
  /** Multiplies the clip's volume, 0..2. */
  volume: number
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
export type TextLayerPatch = Partial<Pick<TextLayer, 'text' | 'fontSize' | 'fontFamily' | 'fontStyle' | 'align' | 'captions' | 'captionStyle' | 'letterSpacing' | 'lineHeight' | 'textCase' | 'bend' | 'box' | 'spans' | 'motion'>>
export type RectangleLayerPatch = Partial<Pick<RectangleLayer, 'cornerRadius'>>
export type VideoLayerPatch = Partial<Pick<VideoLayer, 'volume' | 'muted' | 'speed' | 'smooth' | 'enhance'>>
export type LayerPatch = BaseLayerPatch & TextLayerPatch & RectangleLayerPatch & VideoLayerPatch

/** A part of a film, from its frame until the next part begins. */
export interface Chapter {
  id: string
  name: string
  frame: number
  /** What it has to do for the person watching. */
  aim?: string
}

export interface PlannedShot {
  /** The layer that shows it; the shot is gone when the layer is. */
  layerId: string
  size: string
  what: string
}

export interface ScenePlan {
  /** In order. */
  chapters: Chapter[]
  shots: PlannedShot[]
}

export interface Scene {
  id: string
  name: string
  durationFrames: number
  /** Canvas background colour, #RRGGBB */
  background: string
  layers: Layer[]
  audio: AudioClip[]
  /** Frames marked on the ruler, usually the beats of the music. In order, without repeats. */
  markers: number[]
  /** What was planned for this film: its parts and the shots that tell them. */
  plan?: ScenePlan
}

export interface Project {
  /** A public gallery design, never a link to another person's project. */
  design?: { kind: 'template' | 'style'; id: string }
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
  /** Videos referenced by video layers. */
  videoAssets: VideoAsset[]
  /** Media explicitly kept in the project even without a timeline clip. */
  mediaIds?: string[]
  /** Lines to align things with while editing. Never part of the finished video. */
  guides?: CanvasGuides
}

export interface CanvasGuides {
  /** Positions of upright lines and of level ones, in canvas pixels. */
  x: number[]
  y: number[]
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
  maxDurationFrames: 1_000_000,
  minLayerSize: 1,
  maxCoordinate: 1_000_000,
  minFontSize: 1,
  maxFontSize: 1000,
  assetsPerProject: 2000,
  /** Max length of an encoded image data URL (~1.5 MB of image data). */
  maxAssetDataUrlLength: 2_100_000,
  maxImageDimension: 2048,
  maxImportImageBytes: 15 * 1024 * 1024,
  maxTransitionScale: 10,
  maxTransitionTurn: 1080,
  minScale: 0.01,
  maxScale: 50,
  maxStrokeWidth: 200,
  maxShadowBlur: 300,
  maxShadowOffset: 1000,
  audioClipsPerScene: 1000,
  audioAssetsPerProject: 1000,
  retouchSpots: 16,
  retouchPoints: 6000,
  steerPoints: 40_000,
  maxImportAudioBytes: 100 * 1024 * 1024,
  maxAudioDataUrlLength: 140_000_000,
  maxAudioSeconds: 4 * 3600,
  videoAssetsPerProject: 2000,
  maxVideoSeconds: 24 * 3600,
  maxVideoDimension: 8192,
  minClipSeconds: 0.05,
  maxVolume: 2,
  minSpeed: 0.25,
  maxSpeed: 4,
  /** Most that cropping can hide of the width or height. */
  maxCrop: 0.95,
  captionLength: 500,
  captionsPerLayer: 20_000,
  markersPerScene: 20_000,
  chaptersPerScene: 200,
  planTextLength: 300,
  guidesPerAxis: 50,
  minRampSpeed: 0.1,
  maxRampSpeed: 8,
  rampPoints: 12,
  spansPerText: 500,
  volumePointsPerClip: 5000,
  maxEqGain: 12,
  maxPitch: 12,
  maxLevelGain: 24,
  maxFireHeight: 2000,
  /** Thickest a solid object can be, in canvas pixels. */
  maxSolidDepth: 600,
  /** Most a text motion or its stagger can take, in frames. */
  maxTextMotionFrames: 600,
  maskPoints: 200,
  /** Farthest a mask may lie from its layer and how large it may be, in layer sizes. */
  maxMaskReach: 10,
  minMaskSize: 0.01,
} as const
