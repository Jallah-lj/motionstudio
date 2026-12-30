import { shapeVertices } from '../engine/shapes'
import { keyframeValueOf, resolveLayerAtFrame, sampleTrack } from '../engine/animation'
import { bakeTransitions } from '../engine/layer-transitions'
import { isPro } from '../engine/pro-transitions'
import { sortByZIndex } from '../engine/layer-operations'
import { DEFAULT_BEZIER } from '../engine/types'
import { DEFAULT_LINE_HEIGHT, inCase, needsRichText } from '../engine/text-format'
import { revealedText } from '../render/layer-shapes'
import type { BezierCurve } from '../utils/bezier'
import { numberToColor } from '../utils/color'
import type { AnimatableProperty, EasingName, ImageAsset, Keyframe, Layer, Project, Scene, TextLayer } from '../engine/types'

/**
 * Converts a scene to Lottie JSON (bodymovin schema v5.7), playable in
 * lottie-web, LottieFiles and the official mobile players.
 *
 * Mapping:
 *  - Layer transform: anchor = the rotation pivot, position (split X/Y),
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

const EASING_BEZIER: Record<Exclude<EasingName, 'hold' | 'custom'>, BezierCurve> = {
  linear: [0.333, 0.333, 0.667, 0.667],
  easeIn: [0.32, 0, 0.67, 0],
  easeOut: [0.33, 1, 0.68, 1],
  easeInOut: [0.65, 0, 0.35, 1],
}

function handles(key: Pick<KeySpec, 'easing' | 'bezier'>, dims: number): BezierHandles {
  const [x1, y1, x2, y2] =
    key.easing === 'custom' || key.easing === 'hold' ? (key.bezier ?? DEFAULT_BEZIER) : EASING_BEZIER[key.easing]
  const fill = (value: number) => Array.from({ length: dims }, () => value)
  return { o: { x: fill(x1), y: fill(y1) }, i: { x: fill(x2), y: fill(y2) } }
}

const round = (value: number) => Math.round(value * 1000) / 1000

interface KeySpec {
  frame: number
  value: Vec
  easing: EasingName
  bezier?: BezierCurve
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
        else Object.assign(entry, handles(key, key.value.length))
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
  return lottieProperty(track ? track.map((key) => ({ frame: key.frame, value: [map(key.value)], easing: key.easing, bezier: key.bezier })) : null, [
    map(keyframeValueOf(layer, property)),
  ])
}

/**
 * Keyframes for a value derived from several properties together (box size, image
 * scale, pivot position). Exact keys when the tracks line up; otherwise baked.
 */
function jointKeys(layer: Layer, properties: readonly AnimatableProperty[], map: (...values: number[]) => Vec): KeySpec[] | null {
  const tracks = properties.map((property) => trackOf(layer, property))
  const present = tracks.filter((track) => track !== null)
  if (present.length === 0) return null
  const valueAt = (property: AnimatableProperty, track: readonly Keyframe[] | null, frame: number) => {
    const value = sampleTrack(track ?? undefined, frame) ?? keyframeValueOf(layer, property)
    return property === 'width' || property === 'height' ? Math.max(1, value) : value
  }
  const at = (frame: number) => map(...properties.map((property, index) => valueAt(property, tracks[index], frame)))
  const exact = (track: readonly Keyframe[]) =>
    track.map((key) => ({ frame: key.frame, value: at(key.frame), easing: key.easing, bezier: key.bezier }))
  const [a, ...others] = present
  const aligned = others.every(
    (b) =>
      a.length === b.length &&
      a.every((key, index) => key.frame === b[index].frame && key.easing === b[index].easing && String(key.bezier) === String(b[index].bezier)),
  )
  if (aligned) return exact(a)
  const start = Math.min(...present.map((track) => track[0].frame))
  const end = Math.max(...present.map((track) => track[track.length - 1].frame))
  const baked: KeySpec[] = []
  for (let frame = start; frame <= end; frame += 1) baked.push({ frame, value: at(frame), easing: 'linear' })
  return baked
}

function sizeKeys(layer: Layer, map: (width: number, height: number) => Vec): KeySpec[] | null {
  return jointKeys(layer, ['width', 'height'], map)
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '')
  const full = value.length === 3 ? value.split('').map((char) => char + char).join('') : value.slice(0, 6)
  const number = Number.parseInt(full, 16)
  return [((number >> 16) & 255) / 255, ((number >> 8) & 255) / 255, (number & 255) / 255].map(round) as [number, number, number]
}

/** Layers that never rotate or scale can keep a corner anchor, which keeps their keyframes simple. */
function rotatesAroundCentre(layer: Layer): boolean {
  return layer.pivot === 'center' && (layer.rotation !== 0 || layer.scale !== 1 || trackOf(layer, 'rotation') !== null || trackOf(layer, 'scale') !== null)
}

/** `anchorSize` is the unscaled content size when it differs from the box (images). */
function transform(layer: Layer, extra: Record<string, unknown> = {}, anchorSize?: { width: number; height: number }) {
  const centred = rotatesAroundCentre(layer)
  const half = (w: number, h: number) => [w / 2, h / 2, 0]
  const anchor = !centred
    ? { a: 0, k: [0, 0, 0] }
    : anchorSize
      ? { a: 0, k: half(anchorSize.width, anchorSize.height).map(round) }
      : lottieProperty(sizeKeys(layer, half), half(layer.width, layer.height))
  const centreOf = (position: 'x' | 'y', size: 'width' | 'height') => {
    const map = (value: number, length: number) => [value + length / 2]
    return lottieProperty(jointKeys(layer, [position, size], map), map(layer[position], layer[size]))
  }
  return {
    a: anchor,
    p: centred
      ? { s: true, x: centreOf('x', 'width'), y: centreOf('y', 'height') }
      : { s: true, x: oneDimensional(layer, 'x'), y: oneDimensional(layer, 'y') },
    s: lottieProperty(jointKeys(layer, ['scale'], (scale) => [scale * 100, scale * 100, 100]), [layer.scale * 100, layer.scale * 100, 100]),
    r: oneDimensional(layer, 'rotation'),
    o: oneDimensional(layer, 'opacity', (value) => Math.min(100, Math.max(0, value * 100))),
    ...extra,
  }
}

function fillColor(layer: Layer) {
  const track = trackOf(layer, 'fill')
  const keys = track?.map((key) => ({ frame: key.frame, value: [...hexToRgb(numberToColor(key.value)), 1], easing: key.easing, bezier: key.bezier })) ?? null
  return lottieProperty(keys, [...hexToRgb(layer.fill), 1])
}

function baseLayer(layer: Layer, index: number, scene: Scene) {
  return { ddd: 0, ind: index, nm: layer.name, sr: 1, ao: 0, ip: layer.inFrame, op: Math.max(layer.inFrame + 1, layer.outFrame ?? scene.durationFrames), st: 0, bm: 0, ...(layer.visible ? {} : { hd: true }) }
}

const single = ({ o, i }: BezierHandles) => ({ o: { x: o.x[0], y: o.y[0] }, i: { x: i.x[0], y: i.y[0] } })

/** The outline at one size or, when the size is animated, at every size keyframe. */
function outlineProperty(layer: Extract<Layer, { type: 'shape' }>) {
  const at = (width: number, height: number) => {
    const vertices = shapeVertices(layer.shape, width, height)
    return { c: true, v: vertices.map(({ v }) => v), i: vertices.map(({ i }) => i), o: vertices.map(({ o }) => o) }
  }
  const keys = sizeKeys(layer, (width, height) => [width, height])
  if (!keys) return { a: 0, k: at(layer.width, layer.height) }
  return {
    a: 1,
    k: keys.map((key, index) => ({
      t: key.frame,
      s: [at(key.value[0], key.value[1])],
      // Outlines have one timing curve, not one for each side.
      ...(index === keys.length - 1 ? {} : key.easing === 'hold' ? { h: 1 } : single(handles(key, 1))),
    })),
  }
}

function shapeLayer(layer: Extract<Layer, { type: 'rectangle' | 'circle' | 'shape' }>, index: number, scene: Scene) {
  const size = lottieProperty(sizeKeys(layer, (w, h) => [w, h]), [layer.width, layer.height])
  const centre = lottieProperty(sizeKeys(layer, (w, h) => [w / 2, h / 2]), [layer.width / 2, layer.height / 2])
  const geometry =
    layer.type === 'rectangle'
      ? { ty: 'rc', nm: 'Rectangle', d: 1, s: size, p: centre, r: { a: 0, k: layer.cornerRadius } }
      : layer.type === 'circle'
        ? { ty: 'el', nm: 'Ellipse', d: 1, s: size, p: centre }
        : { ty: 'sh', nm: 'Shape', d: 1, ks: outlineProperty(layer) }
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
          ...(layer.strokeWidth > 0
            ? [{ ty: 'st', nm: 'Outline', c: { a: 0, k: [...hexToRgb(layer.strokeColor), 1] }, o: { a: 0, k: 100 }, w: { a: 0, k: layer.strokeWidth }, lc: 2, lj: 2 }]
            : []),
          { ty: 'fl', nm: 'Fill', c: fillColor(layer), o: { a: 0, k: 100 }, r: 1 },
          { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
        ],
      },
    ],
  }
}

function imageLayer(layer: Extract<Layer, { type: 'image' }>, asset: ImageAsset, index: number, scene: Scene) {
  const toScale = (w: number, h: number, scale: number) => [(w / asset.width) * scale * 100, (h / asset.height) * scale * 100, 100]
  return {
    ...baseLayer(layer, index, scene),
    ty: 2,
    refId: asset.id,
    ks: transform(layer, { s: lottieProperty(jointKeys(layer, ['width', 'height', 'scale'], toScale), toScale(layer.width, layer.height, layer.scale)) }, asset),
  }
}

const JUSTIFY = { left: 0, right: 1, center: 2 } as const

function fontName(layer: TextLayer): string {
  return `${layer.fontFamily.replace(/[^A-Za-z0-9]/g, '')}-${layer.fontStyle.replace(/\s+/g, '')}`
}

function fontStyleLabel(style: TextLayer['fontStyle']): string {
  return { normal: 'Regular', bold: 'Bold', italic: 'Italic', 'italic bold': 'Bold Italic' }[style]
}

/** Text at each frame where the typing effect shows something new. */
function typedText(layer: TextLayer, scene: Scene): { frame: number; text: string }[] {
  const steps = [{ frame: 0, text: revealedText(resolveLayerAtFrame(layer, 0)) }]
  if (!trackOf(layer, 'reveal') && !layer.captions) return steps
  for (let frame = 1; frame < scene.durationFrames; frame += 1) {
    const text = revealedText(resolveLayerAtFrame(layer, frame))
    if (text !== steps[steps.length - 1].text) steps.push({ frame, text })
  }
  return steps
}

function textLayer(layer: TextLayer, index: number, scene: Scene) {
  return {
    ...baseLayer(layer, index, scene),
    ty: 5,
    ks: transform(layer),
    t: {
      d: {
        k: typedText(layer, scene).map(({ frame, text }) => ({
            t: frame,
            s: {
              s: layer.fontSize,
              f: fontName(layer),
              t: inCase(text, layer.textCase).replace(/\r?\n/g, '\r'),
              j: JUSTIFY[layer.align],
              // In thousandths of the font size.
              tr: round((layer.letterSpacing ?? 0) * 10),
              lh: round(layer.fontSize * (layer.lineHeight ?? DEFAULT_LINE_HEIGHT)),
              ls: 0,
              fc: hexToRgb(resolveLayerAtFrame(layer, 0).fill),
              sz: [layer.width, layer.height],
              ps: [0, 0],
              ...(layer.strokeWidth > 0 ? { sc: hexToRgb(layer.strokeColor), sw: layer.strokeWidth * 2, of: false } : {}),
            },
        })),
      },
      p: {},
      m: { g: 1, a: { a: 0, k: [0, 0] } },
      a: [],
    },
  }
}

/** Text boxes can't resize in Lottie, so their size (and pivot) must be constant. */
function withoutSizeTracks(layer: TextLayer): TextLayer['animation'] {
  const tracks = { ...layer.animation.tracks }
  delete tracks.width
  delete tracks.height
  return { tracks }
}

export interface LottieExportResult {
  json: Record<string, unknown>
  warnings: string[]
}

export function projectToLottie(project: Project, sceneIndex = 0, speed = 1): LottieExportResult {
  const scene = project.scenes[sceneIndex]
  if (!scene) throw new Error('Scene not found.')
  const warnings: string[] = []
  const assetsById = new Map(project.assets.map((asset) => [asset.id, asset]))
  const usedAssets = new Map<string, ImageAsset>()
  const fonts = new Map<string, { fName: string; fFamily: string; fStyle: string; ascent: number }>()
  const layers: Record<string, unknown>[] = []

  // Lottie draws the first layer on top; our highest zIndex is on top.
  const ordered = sortByZIndex(scene.layers)
    .map((layer) => bakeTransitions(layer, scene.durationFrames))
    .reverse()
  ordered.forEach((layer, position) => {
    const index = position + 1
    if (layer.type === 'rectangle' && layer.adjustment) {
      warnings.push(`"${layer.name}" was skipped: Lottie files have no adjustment layers.`)
      return
    }
    if (layer.type === 'rectangle' || layer.type === 'circle' || layer.type === 'shape') layers.push(shapeLayer(layer, index, scene))
    else if (layer.type === 'video') warnings.push(`"${layer.name}" was skipped: Lottie files can't hold video. Export an MP4 to keep it.`)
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
      if (trackOf(layer, 'fill')) warnings.push(`"${layer.name}": text colour animation is not supported in Lottie; its first colour is used.`)
      layers.push(textLayer({ ...layer, width: resolveLayerAtFrame(layer, 0).width, animation: withoutSizeTracks(layer) }, index, scene))
    }
  })
  if (scene.layers.some((layer) => layer.mask)) warnings.push('Masks are not included in Lottie files; the whole layer shows.')
  if (scene.layers.some((layer) => layer.effects)) warnings.push('Pro effects are not included in Lottie files.')
  if (scene.layers.some((layer) => layer.fire)) warnings.push('Fire is not included in Lottie files.')
  if (scene.layers.some((layer) => layer.solid)) warnings.push('3D objects are flat in Lottie files.')
  if (scene.layers.some((layer) => layer.tiltX || layer.tiltY || layer.animation.tracks.tiltX || layer.animation.tracks.tiltY)) warnings.push('3D tilt is not included in Lottie files.')
  if (scene.layers.some((layer) => [layer.enter, layer.exit].some((transition) => transition && isPro(transition.kind)))) warnings.push('Pro transitions become a plain fade in Lottie files.')
  if (scene.layers.some((layer) => layer.motionBlur)) warnings.push('Motion blur is not included in Lottie files.')
  if (scene.layers.some((layer) => layer.shadow)) warnings.push('Shadows and glows are not included in Lottie files.')
  if (scene.layers.some((layer) => layer.type === 'image' && layer.strokeWidth > 0)) warnings.push('Image outlines are not included in Lottie files.')
  if (scene.layers.some((layer) => layer.gradient)) warnings.push('Gradients are not included in Lottie files; the first colour is used.')
  if (scene.layers.some((layer) => layer.type === 'image' && (layer.adjust || layer.crop || layer.key || layer.blend))) warnings.push('Colour changes, blending, green screen and cropping of images are not included in Lottie files.')
  if (scene.layers.some((layer) => layer.type === 'text' && needsRichText(layer))) warnings.push('Bent text, text panels, formatted words and letter animation are left out of Lottie files.')
  if (scene.layers.some((layer) => layer.type === 'text' && layer.captions && layer.captionStyle)) warnings.push('Captions don’t follow the spoken word in Lottie files.')
  if (scene.audio.length > 0) warnings.push('Lottie files have no sound. Export an MP4 to keep it.')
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
      fr: project.fps * speed,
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
