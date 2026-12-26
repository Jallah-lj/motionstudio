import { bytesToBase64, dataUrlToBytes } from '../audio/audio-data'
import { gatherTables } from '../engine/colour-grade'
import type { DeserializeResult } from '../engine/project-serializer'
import { deserializeProject, serializeProject } from '../engine/project-serializer'
import type { Project } from '../engine/types'
import { addMedia, holdMedia, mediaBlob } from '../media/media-library'

/** One piece of text holding a project and its videos, for the cloud and share links. */

/** Resolves to null when the text would be longer than `maxLength`; found out before reading any video. */
export async function serializePortable(project: Project, maxLength: number): Promise<string | null> {
  const files = project.videoAssets.flatMap((asset) => {
    const blob = mediaBlob(asset.id)
    return blob ? [{ asset, blob }] : []
  })
  const json = serializeProject(project)
  const estimate = files.reduce((total, { blob }) => total + Math.ceil(blob.size / 3) * 4 + 120, json.length)
  if (estimate > maxLength) return null
  if (files.length === 0) return json
  const media: Record<string, string> = {}
  for (const { asset, blob } of files) {
    media[asset.id] = `data:${asset.mimeType};base64,${bytesToBase64(new Uint8Array(await blob.arrayBuffer()))}`
  }
  return JSON.stringify({ ...gatherTables(project), media })
}

type Loaded = Extract<DeserializeResult, { ok: true }>

/** Moves videos that came inside a project's text into the media library. `keep` stores them on this device. */
export async function adoptEmbeddedMedia({ project, media }: Loaded, keep: boolean): Promise<void> {
  for (const asset of project.videoAssets) {
    const url = media?.[asset.id]
    if (!url) continue
    const blob = new Blob([dataUrlToBytes(url)], { type: asset.mimeType })
    if (keep) await addMedia(asset.id, blob)
    else holdMedia(asset.id, blob)
  }
}

/** Reads project text and makes any videos inside it available. */
export async function loadPortable(text: string, keep: boolean): Promise<DeserializeResult> {
  const result = deserializeProject(text)
  if (result.ok) await adoptEmbeddedMedia(result, keep)
  return result
}
