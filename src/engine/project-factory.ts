import { createId } from '../utils/id'
import { NEUTRAL_ADJUST } from './layer-looks'
import { CURRENT_SCHEMA_VERSION, LIMITS } from './types'
import type { CircleLayer, ImageAsset, ImageLayer, Layer, OutlineLayer, Project, RectangleLayer, Scene, ShapeId, ShapeLayerType, TextLayer, VideoAsset, VideoLayer } from './types'

export const DEFAULT_PROJECT_SETTINGS = {
  name: 'Untitled Project',
  width: 1280,
  height: 720,
  fps: 30,
  durationFrames: 150,
  background: '#ffffff',
} as const

export const DEFAULT_FILLS: Record<ShapeLayerType, string> = {
  rectangle: '#4c8dff',
  circle: '#ff7a59',
  text: '#1f2330',
}

export const DEFAULT_SIZES: Record<ShapeLayerType, { width: number; height: number }> = {
  rectangle: { width: 240, height: 140 },
  circle: { width: 160, height: 160 },
  text: { width: 360, height: 60 },
}

export const DEFAULT_TEXT_SIZE = 36

/** Values that leave a layer looking plain and on screen for the whole scene. */
export const DEFAULT_LAYER_EFFECTS = {
  scale: 1,
  reveal: 1,
  strokeColor: '#000000',
  strokeWidth: 0,
  shadow: null,
  adjust: null,
  crop: null,
  key: null,
  blend: null,
  gradient: null,
  inFrame: 0,
  outFrame: null,
  enter: null,
  exit: null,
} as const

export interface CreateProjectOptions {
  name?: string
  width?: number
  height?: number
  fps?: number
  durationFrames?: number
  background?: string
  now?: Date
}

export function createScene(name = 'Scene 1', durationFrames: number = DEFAULT_PROJECT_SETTINGS.durationFrames, background: string = DEFAULT_PROJECT_SETTINGS.background): Scene {
  return { id: createId(), name, durationFrames, background, layers: [], audio: [], markers: [] }
}

export function createProject(options: CreateProjectOptions = {}): Project {
  const timestamp = (options.now ?? new Date()).toISOString()
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: createId(),
    name: options.name?.trim() || DEFAULT_PROJECT_SETTINGS.name,
    width: options.width ?? DEFAULT_PROJECT_SETTINGS.width,
    height: options.height ?? DEFAULT_PROJECT_SETTINGS.height,
    fps: options.fps ?? DEFAULT_PROJECT_SETTINGS.fps,
    createdAt: timestamp,
    updatedAt: timestamp,
    scenes: [
      createScene('Scene 1', options.durationFrames ?? DEFAULT_PROJECT_SETTINGS.durationFrames, options.background ?? DEFAULT_PROJECT_SETTINGS.background),
    ],
    assets: [],
    audioAssets: [],
    videoAssets: [],
  }
}

export interface CreateLayerOptions {
  name: string
  x: number
  y: number
  width?: number
  height?: number
  fill?: string
}

/** Builds a new layer of the given type with sensible defaults. zIndex is assigned by addLayer. */
export function createLayer(type: ShapeLayerType, options: CreateLayerOptions): Layer {
  const size = DEFAULT_SIZES[type]
  const base = {
    ...baseLayerFields(options),
    fill: options.fill ?? DEFAULT_FILLS[type],
    width: Math.max(1, options.width ?? size.width),
    height: Math.max(1, options.height ?? size.height),
  }
  switch (type) {
    case 'rectangle':
      return { ...base, type, cornerRadius: 0 } satisfies RectangleLayer
    case 'circle':
      return { ...base, type } satisfies CircleLayer
    case 'text':
      return {
        ...base,
        type,
        text: 'Your text here',
        fontSize: DEFAULT_TEXT_SIZE,
        fontFamily: 'Inter, Segoe UI, sans-serif',
        fontStyle: 'normal',
        align: 'left',
        captions: null,
        captionStyle: null,
      } satisfies TextLayer
  }
}

/** Covers the canvas and changes the light and colours of everything below it. */
export function createAdjustmentLayer(canvas: { width: number; height: number }): RectangleLayer {
  const layer = createLayer('rectangle', { name: 'Adjustment', x: 0, y: 0, width: canvas.width, height: canvas.height, fill: '#8c8c8c' }) as RectangleLayer
  return { ...layer, adjustment: true, adjust: { ...NEUTRAL_ADJUST, contrast: 12, saturation: 14, warmth: 10, tone: 20 } }
}

export function createShapeLayer(shape: ShapeId, options: Required<CreateLayerOptions>): OutlineLayer {
  return { ...baseLayerFields(options), type: 'shape', shape, fill: options.fill, width: Math.max(1, options.width), height: Math.max(1, options.height) }
}

function baseLayerFields(options: CreateLayerOptions) {
  return {
    id: createId(),
    name: options.name,
    x: options.x,
    y: options.y,
    rotation: 0,
    pivot: 'center' as const,
    groupId: null,
    opacity: 1,
    visible: true,
    locked: false,
    zIndex: 0,
    ...DEFAULT_LAYER_EFFECTS,
    animation: { tracks: {} },
  }
}

/** Builds an image layer showing `asset`, sized to `width`/`height` (defaults to the asset's pixel size). */
export function createImageLayer(asset: ImageAsset, options: CreateLayerOptions): ImageLayer {
  return {
    ...baseLayerFields(options),
    type: 'image',
    assetId: asset.id,
    original: null,
    fill: '#808080',
    width: Math.max(1, options.width ?? asset.width),
    height: Math.max(1, options.height ?? asset.height),
  }
}

/** Builds a video layer that fills the canvas and starts at `startFrame`. */
/** The canvas for a video as it was shot: its exact shape, with at least the detail of Full HD. */
export function canvasForVideo({ width, height }: Pick<VideoAsset, 'width' | 'height'>): { width: number; height: number } {
  const scale = Math.min(1080 / Math.min(width, height), LIMITS.maxCanvasSize / Math.max(width, height))
  // Video files need even sizes.
  const even = (side: number) => Math.max(2, Math.round((side * scale) / 2) * 2)
  return { width: even(width), height: even(height) }
}

/** `fit`: 'fill' covers the canvas and cuts off what is over; 'whole' shows all of the video. */
export function createVideoLayer(asset: VideoAsset, name: string, startFrame: number, canvas: Pick<Project, 'width' | 'height' | 'fps'>, fit: 'fill' | 'whole' = 'fill'): VideoLayer {
  const ratio = canvas.width / canvas.height / (asset.width / asset.height)
  // Nearly the same shape: no hairlines at the edges for the sake of a few pixels.
  const fills = fit === 'fill' || Math.abs(ratio - 1) < 0.01
  const size = (fills ? Math.max : Math.min)(canvas.width / asset.width, canvas.height / asset.height)
  const width = Math.round(asset.width * size)
  const height = Math.round(asset.height * size)
  return {
    ...baseLayerFields({ name, x: Math.round((canvas.width - width) / 2), y: Math.round((canvas.height - height) / 2) }),
    type: 'video',
    assetId: asset.id,
    original: null,
    fill: '#808080',
    width,
    height,
    startFrame,
    speed: 1,
    smooth: true,
    inFrame: startFrame,
    outFrame: startFrame + Math.max(1, Math.round(asset.durationSeconds * canvas.fps)),
    volume: 1,
    muted: false,
  }
}
