import { deserializeProject, serializeProject } from '../../engine/project-serializer'
import type { Project, ProjectSummary } from '../../engine/types'
import { CloudError } from '../cloud/cloud-backend'
import type { CloudBackend } from '../cloud/cloud-backend'
import type { LoadResult, ProjectRepository } from './project-repository'

export interface CloudTarget {
  backend: CloudBackend
  uid: string
}

export interface SyncListener {
  onSyncStart: () => void
  onSyncSuccess: () => void
  onSyncError: (message: string) => void
}

export type SummaryWithLocation = ProjectSummary & { location: 'local' | 'cloud' | 'both' }

/**
 * Local-first repository with optional cloud sync.
 *
 * - The browser copy is always written first, so editing works offline and a
 *   cloud outage never loses work. Cloud failures are reported through the
 *   sync listener, not as save failures.
 * - When signed in, saves are mirrored to the cloud and loads pick whichever
 *   copy has the newer `updatedAt` (last write wins).
 * - Cloud data is deserialized and schema-validated exactly like local data.
 */
export class SyncedProjectRepository implements ProjectRepository {
  private readonly local: ProjectRepository
  private readonly getCloud: () => CloudTarget | null
  private readonly listener: SyncListener

  constructor(local: ProjectRepository, getCloud: () => CloudTarget | null, listener: SyncListener) {
    this.local = local
    this.getCloud = getCloud
    this.listener = listener
  }

  async save(project: Project): Promise<void> {
    await this.local.save(project)
    await this.pushToCloud(project)
  }

  /** Mirrors a project to the cloud. Never throws; returns whether it synced. */
  async pushToCloud(project: Project): Promise<boolean> {
    const cloud = this.getCloud()
    if (!cloud) return false
    this.listener.onSyncStart()
    try {
      await cloud.backend.saveProject(cloud.uid, { id: project.id, name: project.name, updatedAt: project.updatedAt }, serializeProject(project))
      this.listener.onSyncSuccess()
      return true
    } catch (error) {
      this.listener.onSyncError(error instanceof CloudError ? error.message : 'Cloud sync failed.')
      return false
    }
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
    if (!record) return localResult
    const localIsNewer = localResult.status === 'ok' && localResult.project.updatedAt >= record.summary.updatedAt
    if (localIsNewer) return localResult
    const parsed = deserializeProject(record.serialized)
    if (!parsed.ok) {
      this.listener.onSyncError('The cloud copy of this project is damaged; using the local copy.')
      return localResult.status === 'not-found' ? { status: 'invalid', error: parsed.error } : localResult
    }
    // Keep a local copy so the project also opens offline.
    await this.local.save(parsed.project)
    return { status: 'ok', project: parsed.project }
  }

  async loadLast(): Promise<LoadResult> {
    const result = await this.local.loadLast()
    if (result.status !== 'ok') return result
    return this.load(result.project.id)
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

  async remove(id: string): Promise<void> {
    await this.local.remove(id)
    const cloud = this.getCloud()
    if (cloud) await cloud.backend.removeProject(cloud.uid, id)
  }
}
