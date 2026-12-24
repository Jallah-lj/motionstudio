import { createId } from '../utils/id'
import { CURRENT_SCHEMA_VERSION } from './types'
import type { CircleLayer, ImageAsset, ImageLayer, Layer, Project, RectangleLayer, Scene, ShapeLayerType, TextLayer } from './types'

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

/** Values that leave a layer looking plain and on screen for the whole scene. */
export const DEFAULT_LAYER_EFFECTS = {
  scale: 1,
  reveal: 1,
  strokeColor: '#000000',
  strokeWidth: 0,
  shadow: null,
  inFrame: 0,
  outFrame: null,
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
  return { id: createId(), name, durationFrames, background, layers: [], audio: [] }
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
        fontSize: 36,
        fontFamily: 'Inter, Segoe UI, sans-serif',
        fontStyle: 'normal',
        align: 'left',
      } satisfies TextLayer
  }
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
    fill: '#808080',
    width: Math.max(1, options.width ?? asset.width),
    height: Math.max(1, options.height ?? asset.height),
  }
}
