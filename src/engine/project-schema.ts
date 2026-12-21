import { z } from 'zod'
import { ANIMATABLE_PROPERTIES, CURRENT_SCHEMA_VERSION, EASINGS, LIMITS } from './types'
import type { KeyframeTracks, Layer, Project, ProjectSummary } from './types'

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
  opacity: z.number().min(0).max(1),
  fill: colour,
  visible: z.boolean(),
  locked: z.boolean(),
  zIndex: z.number().int().min(0),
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
])

export const sceneSchema = z.object({
  id,
  name,
  durationFrames: z.number().int().min(1).max(LIMITS.maxDurationFrames),
  background: colour,
  layers: z.array(layerSchema).max(LIMITS.layersPerScene),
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
  })
  .superRefine((project, ctx) => {
    project.scenes.forEach((scene, sceneIndex) => {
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
      })
    })
  })

export const projectSummarySchema: z.ZodType<ProjectSummary> = z.object({ id, name, updatedAt: isoDate })
export const projectIndexSchema = z.array(projectSummarySchema).max(1000)
