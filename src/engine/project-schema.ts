import { z } from 'zod'
import { cubeLength, LARGEST_CUBE, MOST_CURVE_POINTS } from './colour-grade'
import { ANIMATABLE_PROPERTIES, AUDIO_MIME_TYPES, BLEND_MODES, CAPTION_MOTIONS, MASK_SHAPES, CURRENT_SCHEMA_VERSION, EASINGS, FADE_SIDES, IMAGE_MIME_TYPES, LIMITS, VIDEO_MIME_TYPES, RETOUCH_KINDS, SHAPE_IDS, SOLID_MATERIALS, SOUND_EFFECTS, TEXT_BOX_FITS, TEXT_CASES, TEXT_MOTIONS, TEXT_ORDERS, TEXT_UNITS, TRANSITION_CURVES, TRANSITION_KINDS } from './types'
import { MOST_EFFECT_SPEED, MOST_EFFECTS, PRO_EFFECT_IDS } from './pro-effects'
import { DIRECTIONS } from './pro-transitions'
import type { AudioAsset, AudioClip, ImageAsset, KeyframeTracks, Layer, Project, ProjectSummary, VideoAsset } from './types'

/**
 * Runtime validation for anything that crosses a trust boundary
 * (localStorage, imported files, and in future the network).
 * Unknown keys are stripped, so stale or hostile extra data is never kept.
 */

const id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, 'Invalid identifier')
const name = z.string().max(LIMITS.nameLength)
const coordinate = z.number().min(-LIMITS.maxCoordinate).max(LIMITS.maxCoordinate)
const size = z.number().min(LIMITS.minLayerSize).max(LIMITS.maxCoordinate)
const colour = z.string().regex(/^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'Expected a hex colour like #RRGGBB')
const fraction = z.number().min(0).max(1)
const signedPercent = z.number().min(-100).max(100)
const frameNumber = z.number().int().min(0).max(LIMITS.maxDurationFrames)
const percent = z.number().min(0).max(100)
const original = z.object({ assetId: id, offset: z.number().min(0).max(LIMITS.maxVideoSeconds) }).nullable()
const isoDate = z.iso.datetime({ offset: true })

const curve = z.array(z.tuple([fraction, fraction])).min(2).max(MOST_CURVE_POINTS).optional()
const hueChange = z.object({ hue: signedPercent, saturation: signedPercent, lightness: signedPercent }).optional()
const wheel = z.object({ x: z.number().min(-1).max(1), y: z.number().min(-1).max(1), light: signedPercent }).optional()
export const gradeSchema = z.object({
  curves: z.object({ all: curve, red: curve, green: curve, blue: curve }).optional(),
  mix: z.object({ red: hueChange, orange: hueChange, yellow: hueChange, green: hueChange, aqua: hueChange, blue: hueChange, purple: hueChange, pink: hueChange }).optional(),
  wheels: z.object({ shadows: wheel, midtones: wheel, highlights: wheel }).optional(),
  lut: z
    .object({ name: z.string().max(80), size: z.number().int().min(2).max(LARGEST_CUBE), data: z.string().max(cubeLength(LARGEST_CUBE)).regex(/^[A-Za-z0-9+/]*={0,2}$/), strength: percent })
    .refine(({ size, data }) => data.length === cubeLength(size), 'The LUT is damaged')
    .optional(),
})
export const adjustSchema = z.object({ brightness: signedPercent, contrast: signedPercent, saturation: signedPercent, warmth: signedPercent, vignette: percent, blur: percent, highlights: signedPercent.default(0), shadows: signedPercent.default(0), tint: signedPercent.default(0), tone: percent.default(0), glow: percent.default(0), fade: percent.default(0), grain: percent.default(0), skin: percent.default(0), skinLight: percent.default(0), skinTone: signedPercent.default(0), sharpness: percent.default(0), clarity: percent.default(0), denoise: percent.default(0), dehaze: signedPercent.default(0), vibrance: signedPercent.default(0), whites: signedPercent.default(0), blacks: signedPercent.default(0), grade: gradeSchema.optional() })

const keyframeSchema = z.object({
  id,
  frame: z.number().int().min(0).max(LIMITS.maxDurationFrames),
  value: z.number(),
  easing: z.enum(EASINGS),
  bezier: z
    .tuple([z.number().min(0).max(1), z.number().min(-2).max(3), z.number().min(0).max(1), z.number().min(-2).max(3)])
    .optional(),
  bendIn: coordinate.optional(),
  bendOut: coordinate.optional(),
})

const maskPlace = z.number().min(-LIMITS.maxMaskReach).max(LIMITS.maxMaskReach)
const maskSize = z.number().min(LIMITS.minMaskSize).max(LIMITS.maxMaskReach)
const maskSchema = z
  .object({
    shape: z.enum(MASK_SHAPES),
    x: maskPlace,
    y: maskPlace,
    width: maskSize,
    height: maskSize,
    rotation: z.number().min(-36_000).max(36_000),
    feather: percent,
    round: percent,
    invert: z.boolean(),
    points: z.array(z.tuple([z.number().min(-1).max(2), z.number().min(-1).max(2)])).min(3).max(LIMITS.maskPoints).optional(),
  })
  .refine((mask) => mask.shape !== 'free' || mask.points !== undefined, 'A drawn mask needs an outline')

const trackSchema = z.array(keyframeSchema).max(LIMITS.keyframesPerTrack)

const tracksSchema = z.object(
  Object.fromEntries(ANIMATABLE_PROPERTIES.map((property) => [property, trackSchema.optional()])) as Record<
    (typeof ANIMATABLE_PROPERTIES)[number],
    z.ZodOptional<typeof trackSchema>
  >,
) satisfies z.ZodType<KeyframeTracks>

const transitionSchema = z
  .object({
    kind: z.enum(TRANSITION_KINDS),
    frames: z.number().int().min(1).max(LIMITS.maxDurationFrames),
    curve: z.enum(TRANSITION_CURVES),
    state: z.object({
      x: coordinate,
      y: coordinate,
      scale: z.number().min(0).max(LIMITS.maxTransitionScale),
      rotation: z.number().min(-LIMITS.maxTransitionTurn).max(LIMITS.maxTransitionTurn),
      opacity: fraction,
    }),
    overlap: frameNumber,
    under: z.boolean().optional(),
    direction: z.enum(DIRECTIONS).optional(),
    color: colour.optional(),
  })
  .nullable()
  .default(null)

const baseLayerShape = {
  id,
  name,
  x: coordinate,
  y: coordinate,
  width: size,
  height: size,
  rotation: z.number().min(-36_000).max(36_000),
  pivot: z.enum(['center', 'topLeft']),
  groupId: id.nullable(),
  opacity: z.number().min(0).max(1),
  fill: colour,
  visible: z.boolean(),
  locked: z.boolean(),
  zIndex: z.number().int().min(0),
  scale: z.number().min(LIMITS.minScale).max(LIMITS.maxScale),
  reveal: z.number().min(0).max(1),
  strokeColor: colour,
  strokeWidth: z.number().min(0).max(LIMITS.maxStrokeWidth),
  shadow: z
    .object({
      color: colour,
      blur: z.number().min(0).max(LIMITS.maxShadowBlur),
      offsetX: z.number().min(-LIMITS.maxShadowOffset).max(LIMITS.maxShadowOffset),
      offsetY: z.number().min(-LIMITS.maxShadowOffset).max(LIMITS.maxShadowOffset),
    })
    .nullable(),
  adjust: adjustSchema.nullable(),
  crop: z
    .object({ left: fraction, top: fraction, right: fraction, bottom: fraction, radius: fraction })
    .refine((crop) => crop.left + crop.right <= LIMITS.maxCrop + 1e-6 && crop.top + crop.bottom <= LIMITS.maxCrop + 1e-6, 'Nothing is left after cropping')
    .nullable(),
  key: z.object({ color: colour, tolerance: percent, softness: percent }).nullable(),
  blend: z.object({ side: z.enum(FADE_SIDES), amount: percent, color: colour.nullable(), mode: z.enum(BLEND_MODES) }).nullable().default(null),
  gradient: z.object({ type: z.enum(['linear', 'radial']), angle: z.number().min(0).max(360), color: colour, startOpacity: fraction, endOpacity: fraction }).nullable(),
  inFrame: z.number().int().min(0).max(LIMITS.maxDurationFrames),
  outFrame: z.number().int().min(1).max(LIMITS.maxDurationFrames).nullable(),
  enter: transitionSchema,
  exit: transitionSchema,
  animation: z.object({ tracks: tracksSchema }),
  mask: maskSchema.optional(),
  motionBlur: z.number().min(1).max(100).optional(),
  followPath: z.boolean().optional(),
  tiltX: z.number().min(-36_000).max(36_000).optional(),
  tiltY: z.number().min(-36_000).max(36_000).optional(),
  tiltAround: z.object({ x: coordinate, y: coordinate }).optional(),
  effects: z
    .array(z.object({ kind: z.enum(PRO_EFFECT_IDS), strength: z.number().min(1).max(100), size: z.number().min(1).max(100).optional(), speed: z.number().min(0).max(MOST_EFFECT_SPEED).optional(), color: colour.optional(), angle: z.number().min(0).max(360).optional() }))
    .max(MOST_EFFECTS)
    .optional(),
  fire: z.object({ height: z.number().min(1).max(LIMITS.maxFireHeight), heat: z.number().min(1).max(100), color: colour, only: z.boolean().optional(), down: z.boolean().optional() }).optional(),
  solid: z.object({ depth: z.number().min(1).max(LIMITS.maxSolidDepth), edge: z.number().min(0).max(LIMITS.maxSolidDepth / 4), material: z.enum(SOLID_MATERIALS), light: z.number().min(-180).max(180), floor: percent }).optional(),
  steer: z
    .object({
      kind: z.enum(['steady', 'subject']),
      zoom: z.number().min(1).max(2),
      path: z.array(z.object({ at: z.number(), x: z.number().min(-2).max(2), y: z.number().min(-2).max(2) })).max(LIMITS.steerPoints).optional(),
      x: z.number().min(-2).max(2).optional(),
      y: z.number().min(-2).max(2).optional(),
    })
    .optional(),
  retouch: z
    .array(
      z.object({
        id,
        kind: z.enum(RETOUCH_KINDS),
        x: z.number().min(-0.5).max(1.5),
        y: z.number().min(-0.5).max(1.5),
        width: z.number().min(0.005).max(3),
        height: z.number().min(0.005).max(3),
        rotation: z.number().min(-36_000).max(36_000),
        amount: signedPercent,
        path: z.array(z.object({ at: z.number(), x: z.number().min(-10).max(10), y: z.number().min(-10).max(10), scale: z.number().min(0.05).max(20) })).max(LIMITS.retouchPoints).optional(),
      }),
    )
    .max(LIMITS.retouchSpots)
    .optional(),
}

const enhanceSchema = z.object({
  clean: percent,
  voice: z.boolean(),
  bass: z.number().min(-LIMITS.maxEqGain).max(LIMITS.maxEqGain),
  mid: z.number().min(-LIMITS.maxEqGain).max(LIMITS.maxEqGain),
  treble: z.number().min(-LIMITS.maxEqGain).max(LIMITS.maxEqGain),
  pitch: z.number().min(-LIMITS.maxPitch).max(LIMITS.maxPitch),
  level: z.number().min(-LIMITS.maxLevelGain).max(LIMITS.maxLevelGain),
  effect: z.enum(SOUND_EFFECTS).optional(),
  effectAmount: z.number().min(1).max(100).optional(),
})

export const layerSchema: z.ZodType<Layer> = z.discriminatedUnion('type', [
  z.object({ ...baseLayerShape, type: z.literal('rectangle'), cornerRadius: z.number().min(0).max(LIMITS.maxCoordinate), adjustment: z.boolean().optional() }),
  z.object({ ...baseLayerShape, type: z.literal('circle') }),
  z.object({ ...baseLayerShape, type: z.literal('shape'), shape: z.enum(SHAPE_IDS) }),
  z.object({
    ...baseLayerShape,
    type: z.literal('text'),
    text: z.string().max(LIMITS.textLength),
    fontSize: z.number().min(LIMITS.minFontSize).max(LIMITS.maxFontSize),
    // Font families are plain names; reject anything that could smuggle CSS.
    fontFamily: z.string().min(1).max(120).regex(/^[\w\s,'"-]+$/, 'Invalid font family'),
    fontStyle: z.enum(['normal', 'bold', 'italic', 'italic bold']),
    align: z.enum(['left', 'center', 'right']),
    captions: z.array(z.object({ start: frameNumber, end: frameNumber, text: z.string().max(LIMITS.captionLength), words: z.array(frameNumber).max(LIMITS.captionLength).optional() })).max(LIMITS.captionsPerLayer).nullable(),
    captionStyle: z.object({ motion: z.enum(CAPTION_MOTIONS), color: colour }).nullable(),
    letterSpacing: z.number().min(-20).max(200).optional(),
    lineHeight: z.number().min(0.6).max(4).optional(),
    textCase: z.enum(TEXT_CASES).optional(),
    bend: signedPercent.optional(),
    box: z.object({ color: colour, opacity: fraction, padding: z.number().min(0).max(200), radius: percent, fit: z.enum(TEXT_BOX_FITS) }).optional(),
    spans: z
      .array(z.object({ start: z.number().int().min(0).max(LIMITS.textLength), end: z.number().int().min(1).max(LIMITS.textLength), color: colour.optional(), fontStyle: z.enum(['normal', 'bold', 'italic', 'italic bold']).optional(), size: z.number().min(0.25).max(4).optional(), mark: colour.optional() }))
      .max(LIMITS.spansPerText)
      .optional(),
    motion: z
      .object({ kind: z.enum(TEXT_MOTIONS), by: z.enum(TEXT_UNITS), frames: z.number().min(1).max(LIMITS.maxTextMotionFrames), stagger: z.number().min(0).max(LIMITS.maxTextMotionFrames), color: colour, leave: z.boolean(), order: z.enum(TEXT_ORDERS).optional() })
      .optional(),
  }),
  z.object({ ...baseLayerShape, type: z.literal('image'), assetId: id, original }),
  z.object({
    ...baseLayerShape,
    type: z.literal('video'),
    assetId: id,
    original,
    startFrame: z.number().min(-LIMITS.maxDurationFrames * LIMITS.maxSpeed).max(LIMITS.maxDurationFrames),
    speed: z.number().min(LIMITS.minSpeed).max(LIMITS.maxSpeed),
    smooth: z.boolean().default(true),
    volume: z.number().min(0).max(LIMITS.maxVolume),
    muted: z.boolean(),
    from: z.number().min(-LIMITS.maxVideoSeconds).max(LIMITS.maxVideoSeconds * 2).optional(),
    reversed: z.boolean().optional(),
    still: z.boolean().optional(),
    ramp: z
      .object({
        frames: z.number().positive().max(LIMITS.maxDurationFrames * 40),
        points: z
          .array(z.object({ at: fraction, speed: z.number().min(LIMITS.minRampSpeed).max(LIMITS.maxRampSpeed) }))
          .min(2)
          .max(LIMITS.rampPoints)
          .refine((points) => points[0].at === 0 && points[points.length - 1].at === 1 && points.every((point, index) => index === 0 || point.at > points[index - 1].at), 'Speed points must be in order'),
      })
      .optional(),
    enhance: enhanceSchema.optional(),
  }),
])

/** Only base64 PNG/JPEG/WebP data URLs: no SVG (scriptable), no remote URLs. */
const IMAGE_DATA_URL = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/

export const imageAssetSchema: z.ZodType<ImageAsset> = z
  .object({
    id,
    name,
    mimeType: z.enum(IMAGE_MIME_TYPES),
    width: z.number().int().min(1).max(LIMITS.maxImageDimension),
    height: z.number().int().min(1).max(LIMITS.maxImageDimension),
    dataUrl: z.string().max(LIMITS.maxAssetDataUrlLength).regex(IMAGE_DATA_URL, 'Expected a base64 PNG, JPEG or WebP data URL'),
  })
  .refine((asset) => asset.dataUrl.startsWith(`data:${asset.mimeType};`), { message: 'Data URL does not match mimeType', path: ['dataUrl'] })

/**
 * Base64 audio or video of known types only. The payload is checked by scanning, not one
 * big regex, because megabytes of input can overflow a regex engine's stack.
 */
export function isMediaDataUrl(url: string, mimeType: string): boolean {
  const prefix = `data:${mimeType};base64,`
  if (!url.startsWith(prefix) || url.length === prefix.length) return false
  let end = url.length
  while (end > url.length - 2 && url.charCodeAt(end - 1) === 61) end -= 1
  for (let i = prefix.length; i < end; i += 1) {
    const code = url.charCodeAt(i)
    const valid = (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || (code >= 47 && code <= 57) || code === 43
    if (!valid) return false
  }
  return true
}

const seconds = z.number().min(0).max(LIMITS.maxAudioSeconds)

/** Shown as links, also to people opening a share link, so only the two known sites are allowed. */
const creditSchema = z.object({
  title: name,
  artist: name,
  license: z.string().max(40),
  licenseUrl: z.string().max(200).regex(/^https:\/\/creativecommons\.org\/[\w./-]+$/),
  sourceUrl: z.string().max(300).regex(/^https:\/\/archive\.org\/details\/[\w.-]+$/),
})

export const audioAssetSchema: z.ZodType<AudioAsset> = z
  .object({
    id,
    name,
    mimeType: z.enum(AUDIO_MIME_TYPES),
    durationSeconds: seconds,
    dataUrl: z.string().max(LIMITS.maxAudioDataUrlLength),
    credit: creditSchema.optional(),
  })
  .refine((asset) => isMediaDataUrl(asset.dataUrl, asset.mimeType), { message: 'Expected a base64 audio data URL', path: ['dataUrl'] })

export const videoAssetSchema: z.ZodType<VideoAsset> = z
  .object({
    id,
    name,
    mimeType: z.enum(VIDEO_MIME_TYPES),
    width: z.number().int().min(1).max(LIMITS.maxVideoDimension),
    height: z.number().int().min(1).max(LIMITS.maxVideoDimension),
    durationSeconds: z.number().min(0).max(LIMITS.maxVideoSeconds),
    hasSound: z.boolean(),
    size: z.number().int().min(0),
  })

export const audioClipSchema: z.ZodType<AudioClip> = z.object({
  id,
  name,
  assetId: id,
  startFrame: z.number().int().min(0).max(LIMITS.maxDurationFrames),
  offset: seconds,
  duration: seconds,
  volume: z.number().min(0).max(LIMITS.maxVolume),
  fadeIn: seconds,
  fadeOut: seconds,
  muted: z.boolean(),
  enhance: enhanceSchema.optional(),
  levels: z.array(z.object({ at: seconds, volume: z.number().min(0).max(LIMITS.maxVolume) })).max(LIMITS.volumePointsPerClip).optional(),
})

export const sceneSchema = z.object({
  id,
  name,
  durationFrames: z.number().int().min(1).max(LIMITS.maxDurationFrames),
  background: colour,
  layers: z.array(layerSchema).max(LIMITS.layersPerScene),
  audio: z.array(audioClipSchema).max(LIMITS.audioClipsPerScene),
  markers: z.array(frameNumber).max(LIMITS.markersPerScene),
  plan: z
    .object({
      chapters: z.array(z.object({ id, name, frame: frameNumber, aim: z.string().max(LIMITS.planTextLength).optional() })).max(LIMITS.chaptersPerScene),
      shots: z.array(z.object({ layerId: id, size: z.string().max(40), what: z.string().max(LIMITS.planTextLength) })).max(LIMITS.layersPerScene),
    })
    .optional(),
})

export const projectSchema: z.ZodType<Project> = z
  .object({
    schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
    design: z.object({ kind: z.enum(['template', 'style']), id: z.string().max(100).regex(/^[a-zA-Z0-9_-]+$/) }).optional(),
    id,
    name,
    width: z.number().int().min(LIMITS.minCanvasSize).max(LIMITS.maxCanvasSize),
    height: z.number().int().min(LIMITS.minCanvasSize).max(LIMITS.maxCanvasSize),
    fps: z.number().int().min(LIMITS.minFps).max(LIMITS.maxFps),
    createdAt: isoDate,
    updatedAt: isoDate,
    scenes: z.array(sceneSchema).min(1).max(LIMITS.scenesPerProject),
    assets: z.array(imageAssetSchema).max(LIMITS.assetsPerProject),
    audioAssets: z.array(audioAssetSchema).max(LIMITS.audioAssetsPerProject),
    mediaIds: z.array(id).max(LIMITS.assetsPerProject + LIMITS.videoAssetsPerProject + LIMITS.audioAssetsPerProject).optional(),
    videoAssets: z.array(videoAssetSchema).max(LIMITS.videoAssetsPerProject),
    guides: z.object({ x: z.array(coordinate).max(LIMITS.guidesPerAxis), y: z.array(coordinate).max(LIMITS.guidesPerAxis) }).optional(),
  })
  .superRefine((project, ctx) => {
    const assetIds = new Set(project.assets.map((asset) => asset.id))
    if (assetIds.size !== project.assets.length) ctx.addIssue({ code: 'custom', message: 'Duplicate asset id', path: ['assets'] })
    const audioIds = new Set(project.audioAssets.map((asset) => asset.id))
    if (audioIds.size !== project.audioAssets.length) ctx.addIssue({ code: 'custom', message: 'Duplicate audio asset id', path: ['audioAssets'] })
    const videoIds = new Set(project.videoAssets.map((asset) => asset.id))
    if (videoIds.size !== project.videoAssets.length) ctx.addIssue({ code: 'custom', message: 'Duplicate video asset id', path: ['videoAssets'] })
    const kept = new Set(project.mediaIds)
    if (kept.size !== (project.mediaIds?.length ?? 0) || [...kept].some((key) => !assetIds.has(key) && !audioIds.has(key) && !videoIds.has(key))) {
      ctx.addIssue({ code: 'custom', message: 'Invalid project media references', path: ['mediaIds'] })
    }
    project.scenes.forEach((scene, sceneIndex) => {
      const clipIds = new Set<string>()
      scene.audio.forEach((clip, clipIndex) => {
        const path = ['scenes', sceneIndex, 'audio', clipIndex]
        if (clipIds.has(clip.id)) ctx.addIssue({ code: 'custom', message: `Duplicate audio clip id "${clip.id}"`, path })
        clipIds.add(clip.id)
        if (!audioIds.has(clip.assetId)) ctx.addIssue({ code: 'custom', message: `Audio clip references missing sound "${clip.assetId}"`, path })
      })
      const seen = new Set<string>()
      scene.layers.forEach((layer, layerIndex) => {
        if (seen.has(layer.id)) {
          ctx.addIssue({
            code: 'custom',
            message: `Duplicate layer id "${layer.id}"`,
            path: ['scenes', sceneIndex, 'layers', layerIndex, 'id'],
          })
        }
        seen.add(layer.id)
        if (layer.type !== 'image' && layer.type !== 'video') return
        const known = layer.type === 'image' ? assetIds : videoIds
        if (!known.has(layer.assetId) || (layer.original && !known.has(layer.original.assetId))) {
          ctx.addIssue({
            code: 'custom',
            message: `Layer references missing asset "${layer.assetId}"`,
            path: ['scenes', sceneIndex, 'layers', layerIndex, 'assetId'],
          })
        }
      })
    })
  })

export const projectSummarySchema: z.ZodType<ProjectSummary> = z.object({ id, name, updatedAt: isoDate })
export const projectIndexSchema = z.array(projectSummarySchema).max(1000)
