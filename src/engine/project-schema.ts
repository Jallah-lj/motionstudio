import { z } from 'zod'
import { ANIMATABLE_PROPERTIES, AUDIO_MIME_TYPES, CURRENT_SCHEMA_VERSION, EASINGS, IMAGE_MIME_TYPES, LIMITS } from './types'
import type { AudioAsset, AudioClip, ImageAsset, KeyframeTracks, Layer, Project, ProjectSummary } from './types'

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
const isoDate = z.iso.datetime({ offset: true })

const keyframeSchema = z.object({
  id,
  frame: z.number().int().min(0).max(LIMITS.maxDurationFrames),
  value: z.number(),
  easing: z.enum(EASINGS),
  bezier: z
    .tuple([z.number().min(0).max(1), z.number().min(-2).max(3), z.number().min(0).max(1), z.number().min(-2).max(3)])
    .optional(),
})

const trackSchema = z.array(keyframeSchema).max(LIMITS.keyframesPerTrack)

const tracksSchema = z.object(
  Object.fromEntries(ANIMATABLE_PROPERTIES.map((property) => [property, trackSchema.optional()])) as Record<
    (typeof ANIMATABLE_PROPERTIES)[number],
    z.ZodOptional<typeof trackSchema>
  >,
) satisfies z.ZodType<KeyframeTracks>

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
  inFrame: z.number().int().min(0).max(LIMITS.maxDurationFrames),
  outFrame: z.number().int().min(1).max(LIMITS.maxDurationFrames).nullable(),
  animation: z.object({ tracks: tracksSchema }),
}

export const layerSchema: z.ZodType<Layer> = z.discriminatedUnion('type', [
  z.object({ ...baseLayerShape, type: z.literal('rectangle'), cornerRadius: z.number().min(0).max(LIMITS.maxCoordinate) }),
  z.object({ ...baseLayerShape, type: z.literal('circle') }),
  z.object({
    ...baseLayerShape,
    type: z.literal('text'),
    text: z.string().max(LIMITS.textLength),
    fontSize: z.number().min(LIMITS.minFontSize).max(LIMITS.maxFontSize),
    // Font families are plain names; reject anything that could smuggle CSS.
    fontFamily: z.string().min(1).max(120).regex(/^[\w\s,'"-]+$/, 'Invalid font family'),
    fontStyle: z.enum(['normal', 'bold', 'italic', 'italic bold']),
    align: z.enum(['left', 'center', 'right']),
  }),
  z.object({ ...baseLayerShape, type: z.literal('image'), assetId: id }),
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
 * Base64 audio of known types only. The payload is checked by scanning, not one
 * big regex, because megabytes of input can overflow a regex engine's stack.
 */
function isAudioDataUrl(url: string, mimeType: string): boolean {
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
  .refine((asset) => isAudioDataUrl(asset.dataUrl, asset.mimeType), { message: 'Expected a base64 audio data URL', path: ['dataUrl'] })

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
})

export const sceneSchema = z.object({
  id,
  name,
  durationFrames: z.number().int().min(1).max(LIMITS.maxDurationFrames),
  background: colour,
  layers: z.array(layerSchema).max(LIMITS.layersPerScene),
  audio: z.array(audioClipSchema).max(LIMITS.audioClipsPerScene),
})

export const projectSchema: z.ZodType<Project> = z
  .object({
    schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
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
  })
  .superRefine((project, ctx) => {
    const assetIds = new Set(project.assets.map((asset) => asset.id))
    if (assetIds.size !== project.assets.length) ctx.addIssue({ code: 'custom', message: 'Duplicate asset id', path: ['assets'] })
    const audioIds = new Set(project.audioAssets.map((asset) => asset.id))
    if (audioIds.size !== project.audioAssets.length) ctx.addIssue({ code: 'custom', message: 'Duplicate audio asset id', path: ['audioAssets'] })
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
        if (layer.type === 'image' && !assetIds.has(layer.assetId)) {
          ctx.addIssue({
            code: 'custom',
            message: `Image layer references missing asset "${layer.assetId}"`,
            path: ['scenes', sceneIndex, 'layers', layerIndex, 'assetId'],
          })
        }
      })
    })
  })

export const projectSummarySchema: z.ZodType<ProjectSummary> = z.object({ id, name, updatedAt: isoDate })
export const projectIndexSchema = z.array(projectSummarySchema).max(1000)
