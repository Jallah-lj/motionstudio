import type { Project } from '../engine/types'

/**
 * Video files, kept outside the project document so its size never limits them.
 * The project only refers to a file by its asset id. Files live on disk (in
 * IndexedDB); what is held here are handles, which the browser reads from disk
 * piece by piece, so a video of several gigabytes needs hardly any memory.
 */
export interface MediaStore {
  /** Keeps a file unless one with this id exists: ids are never reused for other content. */
  putMedia(id: string, data: Blob): Promise<void>
  getMedia(id: string): Promise<Blob | null>
}

const handles = new Map<string, Blob>()
let store: MediaStore | null = null

export function setMediaStore(next: MediaStore | null): void {
  store = next
}

/** The file behind a video asset, if it is available. */
export function mediaBlob(id: string): Blob | undefined {
  return handles.get(id)
}

/** Makes a file available for this visit only (e.g. in the share viewer). */
export function holdMedia(id: string, blob: Blob): void {
  if (!handles.has(id)) handles.set(id, blob)
}

/**
 * Stores a file and makes it available. Resolves to false when it could only be
 * kept for this visit. Afterwards the stored copy is used, so moving or editing
 * the original file does no harm.
 */
export async function addMedia(id: string, blob: Blob): Promise<boolean> {
  if (!store) {
    holdMedia(id, blob)
    return false
  }
  await store.putMedia(id, blob)
  handles.set(id, (await store.getMedia(id)) ?? blob)
  return true
}

/** Looks up the files of a project that was just loaded. Missing ones are skipped and drawn as empty. */
export async function ensureMedia(project: Project): Promise<void> {
  await Promise.all(
    project.videoAssets.map(async ({ id }) => {
      if (handles.has(id)) return
      const blob = await store?.getMedia(id)
      if (blob) handles.set(id, blob)
    }),
  )
}
