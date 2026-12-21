import type { Project, ProjectSummary } from '../../engine/types'

/**
 * Storage-agnostic contract for persisting projects.
 *
 * Milestone 1 ships a localStorage implementation. Milestone 3 can add a
 * Supabase-backed implementation (or a composite that caches locally and syncs
 * remotely) without touching stores or UI: they depend only on this interface.
 * Methods are async even though localStorage is synchronous, so a network
 * implementation is a drop-in replacement.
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
}

export class PersistenceError extends Error {
  readonly reason: 'quota' | 'unavailable' | 'unknown'
  constructor(message: string, reason: 'quota' | 'unavailable' | 'unknown', options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'PersistenceError'
    this.reason = reason
  }
}
