import Konva from 'konva'
import { layerOnCanvas } from '../engine/layer-transitions'
import { sortByZIndex } from '../engine/layer-operations'
import type { Layer, Project, Scene } from '../engine/types'
import { effectsAt, setEffects } from './layer-effects'
import { baseAttrs, geometryAttrs, shapeKind } from './layer-shapes'

/**
 * Draws a scene at any frame without React or editor state. Used by video/GIF
 * export (offscreen) and the read-only share viewer (on screen). It builds
 * Konva nodes from the same attribute helpers as the editor canvas.
 */
export interface SceneRendererOptions {
  /** Output scale relative to the project resolution (1 = full size). */
  scale?: number
  /** Mount into this element (viewer); omit for an offscreen renderer (export). */
  container?: HTMLDivElement
  images: ReadonlyMap<string, CanvasImageSource>
  /** Current picture of each video layer, by layer id. The caller keeps it up to date. */
  videos?: ReadonlyMap<string, CanvasImageSource>
  /** Most pictures mixed into one for motion blur. Fewer are quicker, for small previews. */
  mostMoments?: number
}

export class SceneRenderer {
  readonly width: number
  readonly height: number
  private readonly stage: Konva.Stage
  private readonly layer: Konva.Layer
  private readonly content: Konva.Group
  private readonly nodes = new Map<string, Konva.Shape>()
  private readonly ordered: Layer[]
  private readonly durationFrames: number
  private readonly size: { width: number; height: number }
  private readonly images: ReadonlyMap<string, CanvasImageSource>
  private readonly videos: ReadonlyMap<string, CanvasImageSource>
  private readonly detachedContainer: HTMLDivElement | null
  private readonly mostMoments: number | undefined

  constructor(project: Project, scene: Scene, options: SceneRendererOptions) {
    const scale = options.scale ?? 1
    // Encoders (H.264 especially) need even dimensions.
    this.width = Math.max(2, Math.round((project.width * scale) / 2) * 2)
    this.height = Math.max(2, Math.round((project.height * scale) / 2) * 2)
    this.images = options.images
    this.videos = options.videos ?? new Map()
    this.mostMoments = options.mostMoments
    this.detachedContainer = options.container ? null : document.createElement('div')
    this.stage = new Konva.Stage({
      container: options.container ?? this.detachedContainer!,
      width: this.width,
      height: this.height,
      listening: false,
    })
    this.layer = new Konva.Layer({ listening: false })
    // Output pixels must match the requested size exactly, whatever the screen density.
    this.layer.getCanvas().setPixelRatio(1)
    this.stage.add(this.layer)
    this.layer.add(
      new Konva.Rect({ x: 0, y: 0, width: this.width, height: this.height, fill: scene.background, listening: false }),
    )
    this.content = new Konva.Group({ scaleX: this.width / project.width, scaleY: this.height / project.height })
    this.layer.add(this.content)
    this.durationFrames = scene.durationFrames
    this.size = { width: project.width, height: project.height }
    this.ordered = sortByZIndex(scene.layers)
    for (const layer of this.ordered) {
      // A video has no picture yet; it draws nothing until it gets one.
      const imageReady = layer.type === 'video' || (layer.type === 'image' && this.images.has(layer.assetId))
      const kind = shapeKind(layer, imageReady)
      const attrs = { ...baseAttrs(layer), ...geometryAttrs(layer, imageReady), listening: false }
      const node =
        kind === 'Rect'
          ? new Konva.Rect(attrs)
          : kind === 'Ellipse'
            ? new Konva.Ellipse(attrs as Konva.EllipseConfig)
            : kind === 'Path'
              ? new Konva.Path(attrs)
              : kind === 'Text'
              ? new Konva.Text(attrs)
              : new Konva.Image({ ...attrs, image: this.pictureOf(layer) })
      this.nodes.set(layer.id, node)
      this.content.add(node)
    }
  }

  /** Draws the scene at `frame` (fractional frames interpolate) and returns the drawing canvas. */
  renderFrame(frame: number): HTMLCanvasElement {
    for (const layer of this.ordered) {
      const node = this.nodes.get(layer.id)
      if (!node) continue
      const resolved = layerOnCanvas(layer, frame, this.durationFrames)
      const imageReady = resolved.type === 'video' || (resolved.type === 'image' && this.images.has(resolved.assetId))
      if (resolved.type === 'video') (node as Konva.Image).image(this.pictureOf(resolved))
      node.setAttrs({ ...baseAttrs(resolved), ...geometryAttrs(resolved, imageReady) })
      setEffects(node, effectsAt(layer, resolved, frame, this.durationFrames, this.size, this.mostMoments))
    }
    this.layer.draw()
    return this.layer.getNativeCanvasElement()
  }

  /** Draws the same frame again, for when a video picture arrives late. */
  redraw(): void {
    this.layer.batchDraw()
  }

  private pictureOf(layer: Layer): Konva.ImageConfig['image'] {
    const source = layer.type === 'video' ? this.videos.get(layer.id) : layer.type === 'image' ? this.images.get(layer.assetId) : undefined
    return source as Konva.ImageConfig['image']
  }

  destroy(): void {
    this.stage.destroy()
    this.detachedContainer?.remove()
  }
}

/** Decodes every image asset of a project (bad/missing images are skipped and drawn as placeholders). */
export async function loadProjectImages(project: Project): Promise<Map<string, HTMLImageElement>> {
  const entries = await Promise.all(
    project.assets.map(
      (asset) =>
        new Promise<[string, HTMLImageElement] | null>((resolve) => {
          const image = new Image()
          image.onload = () => resolve([asset.id, image])
          image.onerror = () => resolve(null)
          image.src = asset.dataUrl
        }),
    ),
  )
  return new Map(entries.filter((entry): entry is [string, HTMLImageElement] => entry !== null))
}
