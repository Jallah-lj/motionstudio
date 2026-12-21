import type { ProjectSummary } from '../../engine/types'

/** A signed-in user, reduced to what the editor needs. */
export interface CloudUser {
  uid: string
  email: string | null
}

/** One stored cloud project: the serialized project (validated on load like any other input). */
export interface CloudProjectRecord {
  summary: ProjectSummary
  serialized: string
}

/**
 * The cloud contract the app depends on. `firebase-backend.ts` implements it
 * with Firebase Auth + Firestore; tests use an in-memory fake. Swapping
 * providers later (e.g. Supabase) means writing another implementation.
 */
export interface CloudBackend {
  onAuthChanged(listener: (user: CloudUser | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  signUp(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  sendPasswordReset(email: string): Promise<void>
  listProjects(uid: string): Promise<ProjectSummary[]>
  loadProject(uid: string, id: string): Promise<CloudProjectRecord | null>
  saveProject(uid: string, summary: ProjectSummary, serialized: string): Promise<void>
  removeProject(uid: string, id: string): Promise<void>
}

/** Errors with a message that is safe and useful to show to the user. */
export class CloudError extends Error {
  readonly code: string
  constructor(message: string, code: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'CloudError'
    this.code = code
  }
}
