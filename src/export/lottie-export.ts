import { sampleTrack } from '../engine/animation'
import { sortByZIndex } from '../engine/layer-operations'
import type { AnimatableProperty, EasingName, ImageAsset, Keyframe, Layer, Project, Scene, TextLayer } from '../engine/types'

/**
 * Converts a scene to Lottie JSON (bodymovin schema v5.7), playable in
 * lottie-web, LottieFiles and the official mobile players.
 *
 * Mapping:
 *  - Layer transform: anchor [0,0] = our top-left pivot, position (split X/Y),
 *    rotation, opacity. Keyframes keep their frames and easing; our cubic
 *    easings map to their standard cubic-bezier equivalents, "hold" to hold keys.
 *  - Rectangles/ellipses become shape layers whose size is the box size.
 *  - Images become image layers with the asset embedded; width/height become scale.
 *  - Text becomes a point-free box text layer. Players render it with the named
 *    font family if installed, so it may look different; text box size can't animate.
 *  - When width and height have keyframes at different frames or with different
 *    easing, the combined size is baked to one linear keyframe per frame (exact at
 *    every frame).
 */

type Vec = number[]

interface BezierHandles {
  o: { x: Vec; y: Vec }
  i: { x: Vec; y: Vec }
}

const EASING_BEZIER: Record<Exclude<EasingName, 'hold'>, [number, number, number, number]> = {
  linear: [0.333, 0.333, 0.667, 0.667],
  easeIn: [0.32, 0, 0.67, 0],
  easeOut: [0.33, 1, 0.68, 1],
  easeInOut: [0.65, 0, 0.35, 1],
}

function handles(easing: Exclude<EasingName, 'hold'>, dims: number): BezierHandles {
  const [x1, y1, x2, y2] = EASING_BEZIER[easing]
  const fill = (value: number) => Array.from({ length: dims }, () => value)
  return { o: { x: fill(x1), y: fill(y1) }, i: { x: fill(x2), y: fill(y2) } }
}

const round = (value: number) => Math.round(value * 1000) / 1000

interface KeySpec {
  frame: number
  value: Vec
  easing: EasingName
}

/** Static value or keyframed property in Lottie's format. */
function lottieProperty(keys: KeySpec[] | null, staticValue: Vec) {
  if (!keys || keys.length === 0) return { a: 0, k: staticValue.length === 1 ? round(staticValue[0]) : staticValue.map(round) }
  if (keys.length === 1) return { a: 0, k: keys[0].value.length === 1 ? round(keys[0].value[0]) : keys[0].value.map(round) }
  return {
    a: 1,
    k: keys.map((key, index) => {
      const entry: Record<string, unknown> = { t: key.frame, s: key.value.map(round) }
      if (index < keys.length - 1) {
        if (key.easing === 'hold') entry.h = 1
        else Object.assign(entry, handles(key.easing, key.value.length))
      }
      return entry
    }),
  }
}

function trackOf(layer: Layer, property: AnimatableProperty): readonly Keyframe[] | null {
  const track = layer.animation.tracks[property]
  return track && track.length > 0 ? [...track].sort((a, b) => a.frame - b.frame) : null
}

function oneDimensional(layer: Layer, property: AnimatableProperty, map: (value: number) => number = (value) => value) {
  const track = trackOf(layer, property)
  return lottieProperty(track ? track.map((key) => ({ frame: key.frame, value: [map(key.value)], easing: key.easing })) : null, [map(layer[property])])
}

/**
 * Keyframes for a value derived from width and height together (size, half
 * size, image scale). Exact keys when the tracks line up; otherwise baked.
 */
function sizeKeys(layer: Layer, map: (width: number, height: number) => Vec): KeySpec[] | null {
  const width = trackOf(layer, 'width')
  const height = trackOf(layer, 'height')
  if (!width && !height) return null
  const at = (frame: number) =>
    map(Math.max(1, sampleTrack(width ?? undefined, frame) ?? layer.width), Math.max(1, sampleTrack(height ?? undefined, frame) ?? layer.height))
  const single = width && height ? null : (width ?? height)!
  if (single) return single.map((key) => ({ frame: key.frame, value: at(key.frame), easing: key.easing }))
  const aligned =
    width!.length === height!.length && width!.every((key, index) => key.frame === height![index].frame && key.easing === height![index].easing)
  if (aligned) return width!.map((key) => ({ frame: key.frame, value: at(key.frame), easing: key.easing }))
  const start = Math.min(width![0].frame, height![0].frame)
  const end = Math.max(width![width!.length - 1].frame, height![height!.length - 1].frame)
  const baked: KeySpec[] = []
  for (let frame = start; frame <= end; frame += 1) baked.push({ frame, value: at(frame), easing: 'linear' })
  return baked
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '')
  const full = value.length === 3 ? value.split('').map((char) => char + char).join('') : value.slice(0, 6)
  const number = Number.parseInt(full, 16)
  return [((number >> 16) & 255) / 255, ((number >> 8) & 255) / 255, (number & 255) / 255].map(round) as [number, number, number]
}

function transform(layer: Layer, extra: Record<string, unknown> = {}) {
  return {
    a: { a: 0, k: [0, 0, 0] },
    p: { s: true, x: oneDimensional(layer, 'x'), y: oneDimensional(layer, 'y') },
    s: { a: 0, k: [100, 100, 100] },
    r: oneDimensional(layer, 'rotation'),
    o: oneDimensional(layer, 'opacity', (value) => Math.min(100, Math.max(0, value * 100))),
    ...extra,
  }
}

function baseLayer(layer: Layer, index: number, scene: Scene) {
  return { ddd: 0, ind: index, nm: layer.name, sr: 1, ao: 0, ip: 0, op: scene.durationFrames, st: 0, bm: 0, ...(layer.visible ? {} : { hd: true }) }
}

function shapeLayer(layer: Extract<Layer, { type: 'rectangle' | 'circle' }>, index: number, scene: Scene) {
  const size = lottieProperty(sizeKeys(layer, (w, h) => [w, h]), [layer.width, layer.height])
  const centre = lottieProperty(sizeKeys(layer, (w, h) => [w / 2, h / 2]), [layer.width / 2, layer.height / 2])
  const geometry =
    layer.type === 'rectangle'
      ? { ty: 'rc', nm: 'Rectangle', d: 1, s: size, p: centre, r: { a: 0, k: layer.cornerRadius } }
      : { ty: 'el', nm: 'Ellipse', d: 1, s: size, p: centre }
  return {
    ...baseLayer(layer, index, scene),
    ty: 4,
    ks: transform(layer),
    shapes: [
      {
        ty: 'gr',
        nm: layer.name,
        it: [
          geometry,
          { ty: 'fl', nm: 'Fill', c: { a: 0, k: [...hexToRgb(layer.fill), 1] }, o: { a: 0, k: 100 }, r: 1 },
          { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
        ],
      },
    ],
  }
}

function imageLayer(layer: Extract<Layer, { type: 'image' }>, asset: ImageAsset, index: number, scene: Scene) {
  const toScale = (w: number, h: number) => [(w / asset.width) * 100, (h / asset.height) * 100, 100]
  return {
    ...baseLayer(layer, index, scene),
    ty: 2,
    refId: asset.id,
    ks: transform(layer, { s: lottieProperty(sizeKeys(layer, toScale), toScale(layer.width, layer.height)) }),
  }
}

const JUSTIFY = { left: 0, right: 1, center: 2 } as const

function fontName(layer: TextLayer): string {
  return `${layer.fontFamily.replace(/[^A-Za-z0-9]/g, '')}-${layer.fontStyle.replace(/\s+/g, '')}`
}

function fontStyleLabel(style: TextLayer['fontStyle']): string {
  return { normal: 'Regular', bold: 'Bold', italic: 'Italic', 'italic bold': 'Bold Italic' }[style]
}

function textLayer(layer: TextLayer, index: number, scene: Scene) {
  return {
    ...baseLayer(layer, index, scene),
    ty: 5,
    ks: transform(layer),
    t: {
      d: {
        k: [
          {
            t: 0,
            s: {
              s: layer.fontSize,
              f: fontName(layer),
              t: layer.text.replace(/\r?\n/g, '\r'),
              j: JUSTIFY[layer.align],
              tr: 0,
              lh: round(layer.fontSize * 1.2),
              ls: 0,
              fc: hexToRgb(layer.fill),
              sz: [layer.width, layer.height],
              ps: [0, 0],
            },
          },
        ],
      },
      p: {},
      m: { g: 1, a: { a: 0, k: [0, 0] } },
      a: [],
    },
  }
}

export interface LottieExportResult {
  json: Record<string, unknown>
  warnings: string[]
}

export function projectToLottie(project: Project, sceneIndex = 0): LottieExportResult {
  const scene = project.scenes[sceneIndex]
  if (!scene) throw new Error('Scene not found.')
  const warnings: string[] = []
  const assetsById = new Map(project.assets.map((asset) => [asset.id, asset]))
  const usedAssets = new Map<string, ImageAsset>()
  const fonts = new Map<string, { fName: string; fFamily: string; fStyle: string; ascent: number }>()
  const layers: Record<string, unknown>[] = []

  // Lottie draws the first layer on top; our highest zIndex is on top.
  const ordered = [...sortByZIndex(scene.layers)].reverse()
  ordered.forEach((layer, position) => {
    const index = position + 1
    if (layer.type === 'rectangle' || layer.type === 'circle') layers.push(shapeLayer(layer, index, scene))
    else if (layer.type === 'image') {
      const asset = assetsById.get(layer.assetId)
      if (!asset) {
        warnings.push(`"${layer.name}" was skipped: its image is missing.`)
        return
      }
      usedAssets.set(asset.id, asset)
      layers.push(imageLayer(layer, asset, index, scene))
    } else {
      const name = fontName(layer)
      fonts.set(name, { fName: name, fFamily: layer.fontFamily, fStyle: fontStyleLabel(layer.fontStyle), ascent: 75 })
      if (trackOf(layer, 'width') || trackOf(layer, 'height')) warnings.push(`"${layer.name}": text box size animation is not supported in Lottie and was dropped.`)
      layers.push(textLayer(layer, index, scene))
    }
  })
  if (fonts.size > 0) warnings.push('Text uses the viewer’s installed fonts, so it may look slightly different in other players.')

  layers.push({
    ddd: 0,
    ind: ordered.length + 1,
    ty: 1,
    nm: 'Background',
    sr: 1,
    ks: { a: { a: 0, k: [0, 0, 0] }, p: { a: 0, k: [0, 0, 0] }, s: { a: 0, k: [100, 100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
    ao: 0,
    sw: project.width,
    sh: project.height,
    sc: scene.background.slice(0, 7).toLowerCase(),
    ip: 0,
    op: scene.durationFrames,
    st: 0,
    bm: 0,
  })

  return {
    json: {
      v: '5.7.4',
      fr: project.fps,
      ip: 0,
      op: scene.durationFrames,
      w: project.width,
      h: project.height,
      nm: project.name,
      ddd: 0,
      assets: [...usedAssets.values()].map((asset) => ({ id: asset.id, w: asset.width, h: asset.height, u: '', p: asset.dataUrl, e: 1 })),
      ...(fonts.size > 0 ? { fonts: { list: [...fonts.values()] } } : {}),
      layers,
      markers: [],
    },
    warnings,
  }
}
