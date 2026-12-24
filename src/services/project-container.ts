import { z } from 'zod'
import { attachAssets, detachAssets } from '../engine/detached-assets'
import { deserializeProject, parseProjectData, serializeProject } from '../engine/project-serializer'
import type { DeserializeResult } from '../engine/project-serializer'
import type { Project } from '../engine/types'
import { addMedia, mediaBlob } from '../media/media-library'
import { adoptEmbeddedMedia } from './portable-project'

/**
 * Project files. A project without videos is plain JSON, as it always was. With
 * videos the file is: 8 bytes "MSTUDIO2", the header's length (32-bit, little
 * endian), a JSON header, then every part one after another. Parts are never
 * read into memory as a whole, so files can be as large as the disk allows.
 */
const MAGIC = 'MSTUDIO2'
const PREFIX_BYTES = 12
/** Header only: the document without media. */
const MAX_HEADER_BYTES = 200 * 1024 * 1024

const headerSchema = z.object({
  project: z.unknown(),
  parts: z.array(z.object({ key: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/), size: z.number().int().min(0) })).max(10_000),
})

export function needsContainer(project: Project): boolean {
  return project.videoAssets.some((asset) => mediaBlob(asset.id))
}

export function packProject(project: Project): Blob {
  if (!needsContainer(project)) return new Blob([serializeProject(project)], { type: 'application/json' })
  const { json, parts } = detachAssets(project)
  const blobs: [string, Blob][] = [...parts].map(([key, text]) => [key, new Blob([text])])
  for (const { id } of project.videoAssets) {
    const blob = mediaBlob(id)
    if (blob) blobs.push([id, blob])
  }
  const list = blobs.map(([key, blob]) => ({ key, size: blob.size }))
  const header = new TextEncoder().encode(`{"project":${json},"parts":${JSON.stringify(list)}}`)
  const prefix = new Uint8Array(PREFIX_BYTES)
  prefix.set(new TextEncoder().encode(MAGIC))
  new DataView(prefix.buffer).setUint32(8, header.length, true)
  return new Blob([prefix, header, ...blobs.map(([, blob]) => blob)], { type: 'application/octet-stream' })
}

const damaged = { ok: false, error: 'The project file is damaged or incomplete.' } as const

/** Reads a project file of either kind and stores its videos on this device. Everything in it is untrusted. */
export async function unpackProject(file: Blob): Promise<DeserializeResult> {
  const prefix = await file.slice(0, PREFIX_BYTES).arrayBuffer()
  if (new TextDecoder().decode(prefix.slice(0, 8)) !== MAGIC) {
    if (file.size > MAX_HEADER_BYTES) return { ok: false, error: 'This is not a MotionStudio project file.' }
    const result = deserializeProject(await file.text())
    if (result.ok) await adoptEmbeddedMedia(result, true)
    return result
  }
  if (prefix.byteLength < PREFIX_BYTES) return damaged
  const headerLength = new DataView(prefix).getUint32(8, true)
  if (headerLength > MAX_HEADER_BYTES || PREFIX_BYTES + headerLength > file.size) return damaged
  let data: unknown
  try {
    data = JSON.parse(await file.slice(PREFIX_BYTES, PREFIX_BYTES + headerLength).text())
  } catch {
    return damaged
  }
  const header = headerSchema.safeParse(data)
  if (!header.success) return damaged
  const slices = new Map<string, Blob>()
  let position = PREFIX_BYTES + headerLength
  for (const { key, size } of header.data.parts) {
    slices.set(key, file.slice(position, position + size))
    position += size
  }
  if (position !== file.size) return damaged
  const texts = new Map<string, string>()
  for (const [key, blob] of slices) if (key.startsWith('inline-')) texts.set(key, await blob.text())
  const result = parseProjectData(attachAssets(header.data.project, texts))
  if (!result.ok) return result
  for (const { id, mimeType } of result.project.videoAssets) {
    const slice = slices.get(id)
    if (slice) await addMedia(id, slice.slice(0, slice.size, mimeType))
  }
  return result
}
