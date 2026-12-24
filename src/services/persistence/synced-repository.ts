import type { Project, ProjectSummary } from '../../engine/types'
import { loadPortable, serializePortable } from '../portable-project'
import { CloudError, MAX_CLOUD_LENGTH, SyncConflictError } from '../cloud/cloud-backend'
import type { CloudBackend } from '../cloud/cloud-backend'
import type { LoadResult, ProjectRepository } from './project-repository'
import { SyncBaseStore } from './sync-base-store'

export interface CloudTarget {
  backend: CloudBackend
  uid: string
}

export interface SyncListener {
  onSyncStart: () => void
  onSyncSuccess: () => void
  onSyncError: (message: string) => void
  /** The cloud holds changes from another device that this copy doesn't have. */
  onConflict: (remote: ProjectSummary) => void
}

export type SummaryWithLocation = ProjectSummary & { location: 'local' | 'cloud' | 'both' }

/**
 * Local-first repository with optional cloud sync.
 *
 * - The browser copy is always written first, so editing works offline and a
 *   cloud outage never loses work. Cloud failures are reported through the
 *   sync listener, not as save failures.
 * - When signed in, saves are mirrored to the cloud, unless the cloud copy was
 *   changed elsewhere since this device last synced. That is a conflict:
 *   nothing is overwritten and syncing the project pauses until the user picks
 *   a version (`keepMine` / `takeTheirs`).
 * - Cloud data is deserialized and schema-validated exactly like local data.
 */
export class SyncedProjectRepository implements ProjectRepository {
  private readonly local: ProjectRepository
  private readonly getCloud: () => CloudTarget | null
  private readonly listener: SyncListener
  private readonly bases: SyncBaseStore
  /** Projects waiting for the user to resolve a conflict. */
  private readonly conflicts = new Map<string, ProjectSummary>()
  /** Versions sent to the cloud whose outcome is unknown (e.g. the reply was lost): they are ours, not a conflict. */
  private readonly attempted = new Map<string, Set<string>>()
  /** Cloud writes run one at a time so overlapping saves can't conflict with each other. */
  private queue: Promise<unknown> = Promise.resolve()

  constructor(local: ProjectRepository, getCloud: () => CloudTarget | null, listener: SyncListener, bases = new SyncBaseStore()) {
    this.local = local
    this.getCloud = getCloud
    this.listener = listener
    this.bases = bases
  }

  async save(project: Project): Promise<void> {
    await this.local.save(project)
    await this.pushToCloud(project)
  }

  saveOnExit(project: Project): void {
    this.local.saveOnExit?.(project)
  }

  /** Mirrors a project to the cloud. Never throws; returns whether it synced. */
  pushToCloud(project: Project): Promise<boolean> {
    return this.enqueue(async () => {
      const cloud = this.getCloud()
      if (!cloud || this.conflicts.has(project.id)) return false
      this.listener.onSyncStart()
      const attempted = this.attempted.get(project.id) ?? new Set<string>()
      const base = this.bases.get(cloud.uid, project.id)
      try {
        const serialized = await serializePortable(project, MAX_CLOUD_LENGTH)
        if (serialized === null) throw new CloudError('This project is too large for the cloud (9 MB limit). It is saved on this device.', 'too-large')
        const summary = { id: project.id, name: project.name, updatedAt: project.updatedAt }
        const expected = base === null ? null : [base, ...attempted]
        this.attempted.set(project.id, attempted.add(project.updatedAt))
        await cloud.backend.saveProject(cloud.uid, summary, serialized, expected)
        this.markSynced(cloud.uid, project.id, project.updatedAt)
        this.listener.onSyncSuccess()
        return true
      } catch (error) {
        if (error instanceof SyncConflictError) this.reportConflict(error.remote)
        else this.listener.onSyncError(error instanceof CloudError ? error.message : 'Cloud sync failed.')
        return false
      }
    })
  }

  async load(id: string): Promise<LoadResult> {
    const localResult = await this.local.load(id)
    const cloud = this.getCloud()
    if (!cloud) return localResult
    let record
    try {
      record = await cloud.backend.loadProject(cloud.uid, id)
    } catch (error) {
      this.listener.onSyncError(error instanceof CloudError ? error.message : 'Could not reach the cloud.')
      return localResult
    }
    this.conflicts.delete(id)
    if (!record) return localResult
    const remoteVersion = record.summary.updatedAt
    if (localResult.status === 'ok') {
      const localVersion = localResult.project.updatedAt
      const base = this.bases.get(cloud.uid, id)
      if (localVersion === remoteVersion) {
        this.markSynced(cloud.uid, id, remoteVersion)
        return localResult
      }
      // Only this device changed since the last sync; the next save uploads it.
      if (base === remoteVersion) return localResult
      // Both changed: keep showing the local copy and let the user choose.
      if (base !== null && base !== localVersion) {
        this.reportConflict(record.summary)
        return localResult
      }
      // Never synced from here before: fall back to the newer copy.
      if (base === null && localVersion > remoteVersion) return localResult
    }
    const parsed = await loadPortable(record.serialized, true)
    if (!parsed.ok) {
      this.listener.onSyncError('The cloud copy of this project is damaged; using the local copy.')
      return localResult.status === 'not-found' ? { status: 'invalid', error: parsed.error } : localResult
    }
    // Keep a local copy so the project also opens offline.
    await this.local.save(parsed.project)
    this.markSynced(cloud.uid, id, remoteVersion)
    return { status: 'ok', project: parsed.project }
  }

  async loadLast(): Promise<LoadResult> {
    const result = await this.local.loadLast()
    if (result.status !== 'ok') return result
    return this.load(result.project.id)
  }

  /** Resolves a conflict by replacing the cloud copy with `project`. */
  async keepMine(project: Project): Promise<boolean> {
    const cloud = this.getCloud()
    const remote = this.conflicts.get(project.id)
    if (!cloud || !remote) return false
    this.conflicts.delete(project.id)
    // Accept exactly the version the user was told about; a newer one conflicts again.
    this.bases.set(cloud.uid, project.id, remote.updatedAt)
    const synced = await this.pushToCloud(project)
    if (!synced && !this.conflicts.has(project.id)) this.conflicts.set(project.id, remote)
    return synced
  }

  /** Resolves a conflict by replacing the local copy with the cloud one, which is returned. Throws CloudError. */
  async takeTheirs(id: string): Promise<Project> {
    const cloud = this.getCloud()
    if (!cloud) throw new CloudError('Sign in to load the cloud version.', 'signed-out')
    const record = await cloud.backend.loadProject(cloud.uid, id)
    if (!record) throw new CloudError('The cloud version no longer exists.', 'not-found')
    const parsed = await loadPortable(record.serialized, true)
    if (!parsed.ok) throw new CloudError('The cloud version is damaged and cannot be opened.', 'invalid-data')
    await this.local.save(parsed.project)
    this.conflicts.delete(id)
    this.markSynced(cloud.uid, id, record.summary.updatedAt)
    return parsed.project
  }

  async list(): Promise<SummaryWithLocation[]> {
    const local = await this.local.list()
    const merged = new Map<string, SummaryWithLocation>(local.map((entry) => [entry.id, { ...entry, location: 'local' }]))
    const cloud = this.getCloud()
    if (cloud) {
      try {
        for (const entry of await cloud.backend.listProjects(cloud.uid)) {
          const existing = merged.get(entry.id)
          if (!existing) merged.set(entry.id, { ...entry, location: 'cloud' })
          else {
            const newer = entry.updatedAt > existing.updatedAt ? entry : existing
            merged.set(entry.id, { ...newer, location: 'both' })
          }
        }
      } catch (error) {
        this.listener.onSyncError(error instanceof CloudError ? error.message : 'Could not list cloud projects.')
      }
    }
    return [...merged.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  /**
   * Deletes a project everywhere, including its share link. The cloud goes
   * first: if it fails, the local copy is untouched and the user can retry.
   */
  remove(id: string): Promise<void> {
    return this.enqueue(async () => {
      const cloud = this.getCloud()
      if (cloud) {
        const share = await cloud.backend.findShare(cloud.uid, id)
        if (share) await cloud.backend.revokeShare(cloud.uid, share.id)
        await cloud.backend.removeProject(cloud.uid, id)
        this.bases.set(cloud.uid, id, null)
      }
      this.conflicts.delete(id)
      this.attempted.delete(id)
      await this.local.remove(id)
    })
  }

  /** Forgets sync state of a deleted account (its projects stay in this browser). */
  forgetUser(uid: string): void {
    this.bases.clearUser(uid)
    this.conflicts.clear()
    this.attempted.clear()
  }

  /** Resolves when no cloud write is running. */
  async settle(): Promise<void> {
    await this.queue
  }

  private markSynced(uid: string, id: string, updatedAt: string): void {
    this.bases.set(uid, id, updatedAt)
    this.attempted.delete(id)
  }

  private reportConflict(remote: ProjectSummary): void {
    this.conflicts.set(remote.id, remote)
    this.listener.onConflict(remote)
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task)
    this.queue = run.catch(() => undefined)
    return run
  }
}
