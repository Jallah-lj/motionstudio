import type { z } from 'zod'
import { gatherTables, spreadTables } from './colour-grade'
import { isMediaDataUrl, projectSchema } from './project-schema'
import { CURRENT_SCHEMA_VERSION } from './types'
import type { Project } from './types'
import { DEFAULT_LAYER_EFFECTS } from './project-factory'
import { normalizeZIndices } from './layer-operations'

/** `media`: videos that were embedded in the text, as checked data URLs by asset id. */
export type DeserializeResult = { ok: true; project: Project; media?: Record<string, string> } | { ok: false; error: string }

/** Longest text that is parsed. Browsers can't hold strings much longer; stored projects keep their media apart and never get near it. */
export const MAX_SERIALIZED_BYTES = 400 * 1024 * 1024

/** Maps the records of an untrusted array; anything else passes through for validation to reject. */
function mapRecords(value: unknown, map: (record: Record<string, unknown>) => Record<string, unknown>): unknown {
  return Array.isArray(value) ? value.map((item: unknown) => (isRecord(item) ? map(item) : item)) : value
}

function rotatesInV2(layer: Record<string, unknown>): boolean {
  const tracks = isRecord(layer.animation) && isRecord(layer.animation.tracks) ? layer.animation.tracks : {}
  return layer.rotation !== 0 || (Array.isArray(tracks.rotation) && tracks.rotation.length > 0)
}

/**
 * Migrations keyed by the version they upgrade *from*. Each receives untrusted
 * data of that version and returns data of the next version. Validation runs
 * only after all migrations so each step can stay simple.
 */
const MIGRATIONS: Record<number, (data: Record<string, unknown>) => Record<string, unknown>> = {
  /** v1 → v2: introduces the project-level asset library (image layers). */
  1: (data) => ({ ...data, schemaVersion: 2, assets: [] }),
  /**
   * v2 → v3: groups and a choice of rotation point. Rotation used to turn around
   * the top-left corner, so layers that rotate keep that pivot and look the same.
   */
  2: (data) => ({
    ...data,
    schemaVersion: 3,
    scenes: mapRecords(data.scenes, (scene) => ({
      ...scene,
      layers: mapRecords(scene.layers, (layer) => ({ ...layer, groupId: null, pivot: rotatesInV2(layer) ? 'topLeft' : 'center' })),
    })),
  }),
  /** v3 → v4: sounds, plus scale, typing, outline, shadow and on-screen time for layers. */
  3: (data) => ({
    ...data,
    schemaVersion: 4,
    audioAssets: [],
    scenes: mapRecords(data.scenes, (scene) => ({
      ...scene,
      audio: [],
      layers: mapRecords(scene.layers, (layer) => ({ ...layer, ...DEFAULT_LAYER_EFFECTS })),
    })),
  }),
  /** v4 → v5: video clips. */
  4: (data) => ({ ...data, schemaVersion: 5, videoAssets: [] }),
  /** v5 → v6: videos move out of the document (v5 had them inline); speed, colour, cropping, gradients, captions and markers. */
  5: (data) => {
    const media: Record<string, unknown> = {}
    const videoAssets = mapRecords(data.videoAssets, ({ dataUrl, ...asset }) => {
      media[String(asset.id)] = dataUrl
      const payload = typeof dataUrl === 'string' ? dataUrl.length - dataUrl.indexOf(',') - 1 : 0
      return { ...asset, size: Math.floor((payload * 3) / 4) }
    })
    const scenes = mapRecords(data.scenes, (scene) => ({
      ...scene,
      markers: [],
      layers: mapRecords(scene.layers, (layer) => ({
        ...layer,
        adjust: null,
        crop: null,
        gradient: null,
        ...(layer.type === 'text' ? { captions: null } : {}),
        ...(layer.type === 'video' ? { speed: 1 } : {}),
      })),
    }))
    return { ...data, schemaVersion: 6, scenes, videoAssets, media }
  },
  /** v6 → v7: green screen, removed backgrounds and captions that follow the words; blur. */
  6: (data) => ({
    ...data,
    schemaVersion: 7,
    scenes: mapRecords(data.scenes, (scene) => ({
      ...scene,
      layers: mapRecords(scene.layers, (layer) => ({
        ...layer,
        ...(isRecord(layer.adjust) ? { adjust: { ...layer.adjust, blur: 0 } } : {}),
        key: null,
        ...(layer.type === 'text' ? { captionStyle: null } : {}),
        ...(layer.type === 'image' || layer.type === 'video' ? { original: null } : {}),
      })),
    })),
  }),
}

export function serializeProject(project: Project): string {
  return JSON.stringify(gatherTables(project))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function migrateProjectData(data: unknown): { ok: true; data: unknown } | { ok: false; error: string } {
  if (!isRecord(data)) return { ok: false, error: 'Project data must be a JSON object.' }
  let version = data.schemaVersion
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: 'Project data has no valid schemaVersion.' }
  }
  if (version > CURRENT_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Project was saved by a newer version of MotionStudio (schema ${version}). Please update the app.`,
    }
  }
  let current: Record<string, unknown> = data
  while (version < CURRENT_SCHEMA_VERSION) {
    const migrate = MIGRATIONS[version]
    if (!migrate) return { ok: false, error: `No migration available from schema ${version}.` }
    current = migrate(current)
    version += 1
  }
  return { ok: true, data: current }
}

function formatZodError(error: z.ZodError): string {
  const first = error.issues.slice(0, 3).map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join('.') : '(root)'
    return `${path}: ${issue.message}`
  })
  const more = error.issues.length > 3 ? ` (+${error.issues.length - 3} more)` : ''
  return `Invalid project data. ${first.join('; ')}${more}`
}

/** Validates already-parsed data (e.g. from a store) and returns a normalized project. */
export function parseProjectData(data: unknown): DeserializeResult {
  const migrated = migrateProjectData(data)
  if (!migrated.ok) return migrated
  const result = projectSchema.safeParse(spreadTables(migrated.data))
  if (!result.success) return { ok: false, error: formatZodError(result.error) }
  const project = result.data
  const embedded = isRecord(migrated.data) && isRecord(migrated.data.media) ? migrated.data.media : {}
  const media: Record<string, string> = {}
  for (const { id, mimeType, name } of project.videoAssets) {
    const url = Object.hasOwn(embedded, id) ? embedded[id] : undefined
    if (url === undefined) continue
    if (typeof url !== 'string' || !isMediaDataUrl(url, mimeType)) return { ok: false, error: `Invalid project data. The video "${name}" is damaged.` }
    media[id] = url
  }
  return {
    ok: true,
    ...(Object.keys(media).length > 0 ? { media } : {}),
    project: { ...project, scenes: project.scenes.map((scene) => ({ ...scene, layers: normalizeZIndices(scene.layers) })) },
  }
}

/**
 * Parses untrusted JSON text into a validated Project. Never throws.
 * The JSON is only parsed (never evaluated) and every field is schema-checked.
 */
export function deserializeProject(json: string): DeserializeResult {
  if (typeof json !== 'string' || json.length === 0) return { ok: false, error: 'Project data is empty.' }
  if (json.length > MAX_SERIALIZED_BYTES) return { ok: false, error: 'Project data is too large.' }
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return { ok: false, error: 'Project data is not valid JSON.' }
  }
  return parseProjectData(parsed)
}
