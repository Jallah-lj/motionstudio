import { projectIndexSchema } from '../../engine/project-schema'
import { attachAssets, detachAssets, referencedParts } from '../../engine/detached-assets'
import { parseProjectData } from '../../engine/project-serializer'
import type { DeserializeResult } from '../../engine/project-serializer'
import { ensureMedia, mediaBlob } from '../../media/media-library'
import type { MediaStore } from '../../media/media-library'
import { adoptEmbeddedMedia } from '../portable-project'
import type { Project, ProjectSummary } from '../../engine/types'
import type { LocalStorageProjectRepository } from './local-storage'
import { PersistenceError } from './project-repository'
import type { LoadResult, ProjectRepository } from './project-repository'

const DEFAULT_NAME = 'motionstudio'
const VERSION = 2
/** Project JSON by id, apart from the summaries so listing never reads the (large) projects. */
const PROJECTS = 'projects'
const SUMMARIES = 'summaries'
/** Raw text of projects that failed validation, by id. */
const RECOVERY = 'recovery'
/** Videos, pictures and sounds: { data, addedAt } by key, shared between projects. */
const MEDIA = 'media'
/** Media keys each project uses, by project id. */
const MEDIA_USE = 'media-use'
/** Holds the id of the last opened project under LAST. */
const META = 'meta'
const LAST = 'last'

const STORES = [PROJECTS, SUMMARIES, RECOVERY, META, MEDIA, MEDIA_USE] as const
type StoreName = (typeof STORES)[number]

interface StoredMedia {
  data: Blob | string
  addedAt: number
}

/** Unused media is kept this long: another tab may have added it and not saved its project yet. */
const MEDIA_GRACE_MS = 24 * 60 * 60 * 1000

function toPersistenceError(error: unknown): PersistenceError {
  if (error instanceof PersistenceError) return error
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return new PersistenceError('This device is out of storage space. Free some space, or delete projects you no longer need.', 'quota', { cause: error })
  }
  return new PersistenceError('Could not access browser storage.', 'unknown', { cause: error })
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function putIfMissing(store: IDBObjectStore, key: string, data: Blob | string): Promise<void> {
  if ((await requestResult(store.getKey(key))) === undefined) store.put({ data, addedAt: Date.now() } satisfies StoredMedia, key)
}

/**
 * Persists projects in IndexedDB, which allows far more than the ~5 MB of
 * localStorage. Malformed data never throws out of this class; it is reported
 * as `invalid` and moved to the recovery store.
 *
 * `legacy` is the localStorage repository used by earlier versions. It has two
 * jobs: its projects are moved here by `importLegacy`, and it takes a last
 * copy in `saveOnExit`, because IndexedDB can't write synchronously.
 */
export class IndexedDbProjectRepository implements ProjectRepository, MediaStore {
  private database: Promise<IDBDatabase> | null = null
  private readonly factory: IDBFactory
  private readonly legacy: LocalStorageProjectRepository | null
  private readonly name: string

  constructor(factory: IDBFactory, legacy: LocalStorageProjectRepository | null = null, name = DEFAULT_NAME) {
    this.factory = factory
    this.legacy = legacy
    this.name = name
  }

  /** Opens the database; throws a PersistenceError if the browser refuses. */
  async open(): Promise<void> {
    await this.connect()
  }

  close(): void {
    void this.database?.then((database) => database.close()).catch(() => undefined)
    this.database = null
  }

  private connect(): Promise<IDBDatabase> {
    if (this.database) return this.database
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = this.factory.open(this.name, VERSION)
      request.onupgradeneeded = () => {
        for (const store of STORES) if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store)
      }
      request.onsuccess = () => {
        const database = request.result
        // Reconnect on the next call if the browser or a newer version closes the connection.
        const forget = () => {
          if (this.database === opening) this.database = null
        }
        database.onclose = forget
        database.onversionchange = () => {
          database.close()
          forget()
        }
        resolve(database)
      }
      request.onerror = () => reject(new PersistenceError('Browser storage is unavailable.', 'unavailable', { cause: request.error }))
    })
    this.database = opening
    opening.catch(() => {
      if (this.database === opening) this.database = null
    })
    return opening
  }

  /** Runs `work` in one transaction and resolves once it is committed, so all its writes land or none do. */
  private async transact<T>(mode: IDBTransactionMode, work: (store: (name: StoreName) => IDBObjectStore) => Promise<T>): Promise<T> {
    const database = await this.connect()
    try {
      const transaction = database.transaction([...STORES], mode, { durability: mode === 'readwrite' ? 'strict' : 'default' })
      const committed = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve()
        transaction.onabort = () => reject(transaction.error ?? new Error('Transaction aborted'))
      })
      // `work` may fail first; its error is the one to report.
      committed.catch(() => undefined)
      let result: T
      try {
        result = await work((name) => transaction.objectStore(name))
      } catch (error) {
        try {
          transaction.abort()
        } catch {
          // Already aborted by the failure itself.
        }
        throw error
      }
      await committed
      return result
    } catch (error) {
      throw toPersistenceError(error)
    }
  }

  /**
   * Moves projects out of localStorage. A copy is only taken when it is newer
   * than the one here, and the originals are deleted only after the new ones
   * are committed. Safe to run on every start.
   */
  async importLegacy(): Promise<number> {
    const entries = this.legacy?.exportRaw()
    if (!this.legacy || !entries || entries.projects.length === 0) return 0
    const imported = await this.transact('readwrite', async (store) => {
      const newer: string[] = []
      for (const { id, raw, summary } of entries.projects) {
        const existing = (await requestResult(store(SUMMARIES).get(id))) as ProjectSummary | undefined
        if (existing && !summary) store(RECOVERY).put(raw, id)
        if (existing && !(summary && summary.updatedAt > existing.updatedAt)) continue
        store(PROJECTS).put(raw, id)
        if (summary) store(SUMMARIES).put(summary, id)
        newer.push(id)
      }
      const last = await requestResult(store(META).get(LAST))
      if (entries.lastId && (last === undefined || newer.includes(entries.lastId))) store(META).put(entries.lastId, LAST)
      return newer.length
    })
    this.legacy.removeRaw(entries)
    return imported
  }

  async load(id: string): Promise<LoadResult> {
    const raw: unknown = await this.transact('readonly', (store) => requestResult(store(PROJECTS).get(id)))
    if (raw === undefined) return { status: 'not-found' }
    const result = await this.parse(raw)
    if (result.ok) {
      await adoptEmbeddedMedia(result, true)
      await ensureMedia(result.project)
      await this.transact('readwrite', async (store) => store(META).put(id, LAST))
      return { status: 'ok', project: result.project }
    }
    // Set the broken entry aside so it can't keep failing on every launch.
    await this.transact('readwrite', async (store) => {
      store(RECOVERY).put(raw, id)
      store(PROJECTS).delete(id)
      store(SUMMARIES).delete(id)
    })
    return { status: 'invalid', error: result.error, recoveryKey: `${RECOVERY}/${id}` }
  }

  /** Reads a stored document and puts its pictures and sounds back. */
  private async parse(raw: unknown): Promise<DeserializeResult> {
    if (typeof raw !== 'string') return { ok: false, error: 'Project data is not text.' }
    let data: unknown
    try {
      data = JSON.parse(raw)
    } catch {
      return { ok: false, error: 'Project data is not valid JSON.' }
    }
    const keys = referencedParts(data)
    if (keys.length === 0) return parseProjectData(data)
    const parts = await this.transact('readonly', async (store) => {
      const found = await Promise.all(keys.map((key) => requestResult(store(MEDIA).get(key)) as Promise<StoredMedia | undefined>))
      return new Map(found.flatMap((media, index) => (typeof media?.data === 'string' ? [[keys[index], media.data] as const] : [])))
    })
    return parseProjectData(attachAssets(data, parts))
  }

  async putMedia(id: string, data: Blob): Promise<void> {
    await this.transact('readwrite', (store) => putIfMissing(store(MEDIA), id, data))
  }

  async getMedia(id: string): Promise<Blob | null> {
    const media = (await this.transact('readonly', (store) => requestResult(store(MEDIA).get(id)))) as StoredMedia | undefined
    return media && typeof media.data !== 'string' ? media.data : null
  }

  /** Frees the space of media that no saved project uses any more. */
  async removeUnusedMedia(now = Date.now()): Promise<number> {
    return this.transact('readwrite', async (store) => {
      const used = new Set(((await requestResult(store(MEDIA_USE).getAll())) as string[][]).flat())
      let removed = 0
      for (const key of await requestResult(store(MEDIA).getAllKeys())) {
        if (used.has(String(key))) continue
        const media = (await requestResult(store(MEDIA).get(key))) as StoredMedia
        if (now - media.addedAt < MEDIA_GRACE_MS) continue
        store(MEDIA).delete(key)
        removed += 1
      }
      return removed
    })
  }

  async loadLast(): Promise<LoadResult> {
    const lastId: unknown = await this.transact('readonly', (store) => requestResult(store(META).get(LAST)))
    if (typeof lastId === 'string') {
      const result = await this.load(lastId)
      if (result.status !== 'not-found') return result
    }
    const [mostRecent] = await this.list()
    return mostRecent ? this.load(mostRecent.id) : { status: 'not-found' }
  }

  async save(project: Project): Promise<void> {
    const { json, parts } = detachAssets(project)
    const summary: ProjectSummary = { id: project.id, name: project.name, updatedAt: project.updatedAt }
    await this.transact('readwrite', async (store) => {
      for (const [key, data] of parts) await putIfMissing(store(MEDIA), key, data)
      // Normally stored on import already; this covers videos pasted from a project that was deleted since.
      for (const { id } of project.videoAssets) {
        const blob = mediaBlob(id)
        if (blob) await putIfMissing(store(MEDIA), id, blob)
      }
      store(PROJECTS).put(json, project.id)
      store(MEDIA_USE).put([...parts.keys(), ...project.videoAssets.map((asset) => asset.id)], project.id)
      store(SUMMARIES).put(summary, project.id)
      store(META).put(project.id, LAST)
    })
  }

  /** Best effort: the next start picks this copy up through `importLegacy` if it is the newest. */
  saveOnExit(project: Project): void {
    this.legacy?.saveOnExit(project)
  }

  async list(): Promise<ProjectSummary[]> {
    const entries: unknown[] = await this.transact('readonly', (store) => requestResult(store(SUMMARIES).getAll()))
    return entries
      .flatMap((entry) => projectIndexSchema.safeParse([entry]).data ?? [])
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async remove(id: string): Promise<void> {
    await this.legacy?.remove(id)
    await this.transact('readwrite', async (store) => {
      store(PROJECTS).delete(id)
      store(SUMMARIES).delete(id)
      // Give the space back straight away, except for what copies of the project still use.
      const own = ((await requestResult(store(MEDIA_USE).get(id))) as string[] | undefined) ?? []
      store(MEDIA_USE).delete(id)
      const used = new Set(((await requestResult(store(MEDIA_USE).getAll())) as string[][]).flat())
      for (const key of own) if (!used.has(key)) store(MEDIA).delete(key)
      if ((await requestResult(store(META).get(LAST))) === id) store(META).delete(LAST)
    })
  }
}
