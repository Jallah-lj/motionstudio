import { setMediaStore } from '../../media/media-library'
import { IndexedDbProjectRepository } from './indexed-db'
import { LocalStorageProjectRepository } from './local-storage'
import type { ProjectRepository } from './project-repository'

export interface OpenedRepository {
  repository: ProjectRepository
  /** True when only localStorage (about 5 MB) could be used. */
  limited: boolean
}

/** Reading `window.localStorage` or `window.indexedDB` throws when storage is blocked (e.g. some privacy modes). */
function attempt<T>(read: () => T): T | null {
  try {
    return read()
  } catch {
    return null
  }
}

/**
 * Opens the best storage this browser allows: IndexedDB, else localStorage,
 * else null. Projects saved by earlier versions are moved to IndexedDB first.
 */
export async function openLocalRepository(
  getStorage: () => Storage = () => window.localStorage,
  getFactory: () => IDBFactory | undefined = () => window.indexedDB,
): Promise<OpenedRepository | null> {
  const storage = attempt(getStorage)
  const legacy = storage ? new LocalStorageProjectRepository(storage) : null
  const fallback = legacy ? { repository: legacy, limited: true } : null
  const factory = attempt(getFactory)
  if (!factory) return fallback
  const repository = new IndexedDbProjectRepository(factory, legacy)
  try {
    await repository.open()
  } catch (error) {
    console.warn('IndexedDB is unavailable', error)
    return fallback
  }
  setMediaStore(repository)
  void repository.removeUnusedMedia().catch((error: unknown) => console.warn('Could not tidy up unused media', error))
  try {
    await repository.importLegacy()
  } catch (error) {
    // The originals are still in localStorage and the move is retried next time.
    console.warn('Could not move projects to IndexedDB', error)
    if (fallback && (await repository.list().catch(() => [])).length === 0) return fallback
  }
  return { repository, limited: false }
}
