import { gatherTables } from './colour-grade'
import type { Project } from './types'

/**
 * Pictures and sounds are text inside the document. For storage they are taken
 * out, so saving an edit writes a few kilobytes instead of every picture again,
 * and no project is ever too long for one string.
 */
const REFERENCE = 'media:'

export interface DetachedProject {
  /** The document, with references in place of picture and sound data. */
  json: string
  /** The data by key. Assets never change, so a key that is already stored can be skipped. */
  parts: Map<string, string>
}

export function detachAssets(project: Project): DetachedProject {
  const parts = new Map<string, string>()
  const detach = <T extends { id: string; dataUrl: string }>(asset: T): T => {
    const key = `inline-${asset.id}`
    parts.set(key, asset.dataUrl)
    return { ...asset, dataUrl: REFERENCE + key }
  }
  const json = JSON.stringify({ ...gatherTables(project), assets: project.assets.map(detach), audioAssets: project.audioAssets.map(detach) })
  return { json, parts }
}

type Unknown = Record<string, unknown>
const isRecord = (value: unknown): value is Unknown => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Keys a stored document needs. The input is untrusted. */
export function referencedParts(data: unknown): string[] {
  if (!isRecord(data)) return []
  return [data.assets, data.audioAssets].flatMap((list) =>
    Array.isArray(list)
      ? list.flatMap((asset: unknown) => (isRecord(asset) && typeof asset.dataUrl === 'string' && asset.dataUrl.startsWith(REFERENCE) ? [asset.dataUrl.slice(REFERENCE.length)] : []))
      : [],
  )
}

/** Puts the data back. Anything missing stays a reference, which validation then rejects. */
export function attachAssets(data: unknown, parts: ReadonlyMap<string, string>): unknown {
  if (!isRecord(data)) return data
  const attach = (list: unknown) =>
    Array.isArray(list)
      ? list.map((asset: unknown) => {
          const part = isRecord(asset) && typeof asset.dataUrl === 'string' && asset.dataUrl.startsWith(REFERENCE) ? parts.get(asset.dataUrl.slice(REFERENCE.length)) : undefined
          return part === undefined ? asset : { ...(asset as Unknown), dataUrl: part }
        })
      : list
  return { ...data, assets: attach(data.assets), audioAssets: attach(data.audioAssets) }
}
