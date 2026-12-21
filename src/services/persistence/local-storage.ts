import { projectIndexSchema } from '../../engine/project-schema'
import { deserializeProject, serializeProject } from '../../engine/project-serializer'
import type { Project, ProjectSummary } from '../../engine/types'
import { PersistenceError } from './project-repository'
import type { LoadResult, ProjectRepository } from './project-repository'

const DEFAULT_PREFIX = 'motionstudio.v1'

function isQuotaError(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED' || error.code === 22)
  )
}

/**
 * Persists projects in Web Storage. Layout:
 *   <prefix>.project.<id>   serialized project JSON
 *   <prefix>.index          JSON array of ProjectSummary (validated on read)
 *   <prefix>.last           id of the last opened project
 *   <prefix>.recovery.<id>  raw copy of data that failed validation
 *
 * All reads are defensive: malformed or tampered data never throws out of
 * this class; it is reported as `invalid` and preserved for manual recovery.
 */
export class LocalStorageProjectRepository implements ProjectRepository {
  private readonly storage: Storage
  private readonly prefix: string

  constructor(storage: Storage = window.localStorage, prefix = DEFAULT_PREFIX) {
    this.storage = storage
    this.prefix = prefix
  }

  private projectKey(id: string): string {
    return `${this.prefix}.project.${id}`
  }
  private get indexKey(): string {
    return `${this.prefix}.index`
  }
  private get lastKey(): string {
    return `${this.prefix}.last`
  }

  private read(key: string): string | null {
    try {
      return this.storage.getItem(key)
    } catch (error) {
      throw new PersistenceError('Browser storage is unavailable.', 'unavailable', { cause: error })
    }
  }

  private write(key: string, value: string): void {
    try {
      this.storage.setItem(key, value)
    } catch (error) {
      if (isQuotaError(error)) {
        throw new PersistenceError('Browser storage is full. Export your project to keep a copy.', 'quota', { cause: error })
      }
      throw new PersistenceError('Could not write to browser storage.', 'unknown', { cause: error })
    }
  }

  private readIndex(): ProjectSummary[] {
    const raw = this.read(this.indexKey)
    if (!raw) return []
    try {
      const parsed = projectIndexSchema.safeParse(JSON.parse(raw))
      return parsed.success ? parsed.data : []
    } catch {
      return []
    }
  }

  private preserveCorrupt(id: string, raw: string): string | undefined {
    const recoveryKey = `${this.prefix}.recovery.${id}`
    try {
      this.storage.setItem(recoveryKey, raw)
      return recoveryKey
    } catch {
      return undefined
    }
  }

  async load(id: string): Promise<LoadResult> {
    const raw = this.read(this.projectKey(id))
    if (raw === null) return { status: 'not-found' }
    const result = deserializeProject(raw)
    if (result.ok) {
      this.write(this.lastKey, result.project.id)
      return { status: 'ok', project: result.project }
    }
    const recoveryKey = this.preserveCorrupt(id, raw)
    // Remove the broken entry so it can't keep failing on every launch.
    this.storage.removeItem(this.projectKey(id))
    this.writeIndex(this.readIndex().filter((entry) => entry.id !== id))
    return { status: 'invalid', error: result.error, recoveryKey }
  }

  async loadLast(): Promise<LoadResult> {
    const lastId = this.read(this.lastKey)
    if (lastId && /^[A-Za-z0-9_-]{1,64}$/.test(lastId)) {
      const result = await this.load(lastId)
      if (result.status !== 'not-found') return result
    }
    // Fall back to the most recently updated project in the index.
    const [mostRecent] = this.readIndex().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    return mostRecent ? this.load(mostRecent.id) : { status: 'not-found' }
  }

  async save(project: Project): Promise<void> {
    this.write(this.projectKey(project.id), serializeProject(project))
    const summary: ProjectSummary = { id: project.id, name: project.name, updatedAt: project.updatedAt }
    this.writeIndex([summary, ...this.readIndex().filter((entry) => entry.id !== project.id)])
    this.write(this.lastKey, project.id)
  }

  async list(): Promise<ProjectSummary[]> {
    return this.readIndex().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async remove(id: string): Promise<void> {
    this.storage.removeItem(this.projectKey(id))
    this.writeIndex(this.readIndex().filter((entry) => entry.id !== id))
    if (this.read(this.lastKey) === id) this.storage.removeItem(this.lastKey)
  }

  private writeIndex(entries: ProjectSummary[]): void {
    this.write(this.indexKey, JSON.stringify(entries))
  }
}
