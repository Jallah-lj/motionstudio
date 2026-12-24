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

export interface RawProjects {
  projects: { id: string; raw: string; summary: ProjectSummary | null }[]
  lastId: string | null
}

/** Summary taken from the project text itself, for projects missing from the index. */
function readSummary(id: string, raw: string): ProjectSummary | null {
  const result = deserializeProject(raw)
  return result.ok ? { id, name: result.project.name, updatedAt: result.project.updatedAt } : null
}

/**
 * Persists projects in Web Storage. Used by earlier versions, and still the
 * fallback where IndexedDB is blocked. Layout:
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
    this.writeProject(project)
  }

  saveOnExit(project: Project): void {
    try {
      this.writeProject(project)
    } catch (error) {
      console.warn('Could not keep a copy while closing', error)
    }
  }

  /** Every stored project as unvalidated text, for moving it to another repository. */
  exportRaw(): RawProjects {
    const prefix = this.projectKey('')
    const index = new Map(this.readIndex().map((entry) => [entry.id, entry]))
    const projects: RawProjects['projects'] = []
    for (let position = 0; position < this.storage.length; position += 1) {
      const key = this.storage.key(position)
      const raw = key?.startsWith(prefix) ? this.read(key) : null
      if (!key || raw === null) continue
      const id = key.slice(prefix.length)
      projects.push({ id, raw, summary: index.get(id) ?? readSummary(id, raw) })
    }
    return { projects, lastId: this.read(this.lastKey) }
  }

  /** Deletes what `exportRaw` returned, except projects written again since. */
  removeRaw({ projects }: RawProjects): void {
    const moved = new Set(projects.filter(({ id, raw }) => this.read(this.projectKey(id)) === raw).map(({ id }) => id))
    for (const id of moved) this.storage.removeItem(this.projectKey(id))
    const rest = this.readIndex().filter((entry) => !moved.has(entry.id))
    if (rest.length > 0) return this.writeIndex(rest)
    this.storage.removeItem(this.indexKey)
    this.storage.removeItem(this.lastKey)
  }

  private writeProject(project: Project): void {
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
