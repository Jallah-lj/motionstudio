import type { Project, ProjectSummary } from '../../engine/types'

/**
 * Storage-agnostic contract for persisting projects.
 *
 * Implementations: IndexedDB (default), localStorage (fallback) and a wrapper
 * that also syncs to the cloud. Stores and UI depend only on this interface.
 */
export type LoadResult =
  | { status: 'ok'; project: Project }
  | { status: 'not-found' }
  /** Data existed but failed validation; it has been preserved under `recoveryKey` if possible. */
  | { status: 'invalid'; error: string; recoveryKey?: string }

export interface ProjectRepository {
  /** Loads the most recently saved/opened project. */
  loadLast(): Promise<LoadResult>
  load(id: string): Promise<LoadResult>
  save(project: Project): Promise<void>
  list(): Promise<ProjectSummary[]>
  remove(id: string): Promise<void>
  /** Writes synchronously while the page is closing. Best effort; must not throw. */
  saveOnExit?(project: Project): void
}

export class PersistenceError extends Error {
  readonly reason: 'quota' | 'unavailable' | 'unknown'
  constructor(message: string, reason: 'quota' | 'unavailable' | 'unknown', options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'PersistenceError'
    this.reason = reason
  }
}
