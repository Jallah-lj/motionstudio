import { projectIndexSchema } from '../../engine/project-schema'
import { deserializeProject, MAX_SERIALIZED_BYTES, serializeProject } from '../../engine/project-serializer'
import type { Project, ProjectSummary } from '../../engine/types'
import type { LocalStorageProjectRepository } from './local-storage'
import { PersistenceError } from './project-repository'
import type { LoadResult, ProjectRepository } from './project-repository'

const DEFAULT_NAME = 'motionstudio'
const VERSION = 1
/** Project JSON by id, apart from the summaries so listing never reads the (large) projects. */
const PROJECTS = 'projects'
const SUMMARIES = 'summaries'
/** Raw text of projects that failed validation, by id. */
const RECOVERY = 'recovery'
/** Holds the id of the last opened project under LAST. */
const META = 'meta'
const LAST = 'last'

type StoreName = typeof PROJECTS | typeof SUMMARIES | typeof RECOVERY | typeof META

function toPersistenceError(error: unknown): PersistenceError {
  if (error instanceof PersistenceError) return error
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return new PersistenceError('This device is out of storage space. Export your project to keep a copy.', 'quota', { cause: error })
  }
  return new PersistenceError('Could not access browser storage.', 'unknown', { cause: error })
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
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
export class IndexedDbProjectRepository implements ProjectRepository {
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
        for (const store of [PROJECTS, SUMMARIES, RECOVERY, META]) request.result.createObjectStore(store)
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
      const transaction = database.transaction([PROJECTS, SUMMARIES, RECOVERY, META], mode, { durability: mode === 'readwrite' ? 'strict' : 'default' })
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
    const result = typeof raw === 'string' ? deserializeProject(raw) : ({ ok: false, error: 'Project data is not text.' } as const)
    if (result.ok) {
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
    const serialized = serializeProject(project)
    // Refuse what could not be read back later.
    if (serialized.length > MAX_SERIALIZED_BYTES) {
      throw new PersistenceError(`This project is over the ${MAX_SERIALIZED_BYTES / 1024 / 1024} MB limit. Remove some images to save it.`, 'quota')
    }
    const summary: ProjectSummary = { id: project.id, name: project.name, updatedAt: project.updatedAt }
    await this.transact('readwrite', async (store) => {
      store(PROJECTS).put(serialized, project.id)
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
      if ((await requestResult(store(META).get(LAST))) === id) store(META).delete(LAST)
    })
  }
}
