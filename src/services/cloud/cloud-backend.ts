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

  /** Publishes a read-only snapshot; returns the new share id. */
  createShare(uid: string, projectId: string, name: string, serialized: string): Promise<string>
  /** Replaces the snapshot behind an existing share link. */
  updateShare(uid: string, shareId: string, projectId: string, name: string, serialized: string): Promise<void>
  /** The owner's existing share for a project, if any. */
  findShare(uid: string, projectId: string): Promise<ShareInfo | null>
  /** Deletes the share; the link stops working immediately. */
  revokeShare(uid: string, shareId: string): Promise<void>
  /** Loads a shared snapshot. Needs no sign-in: anyone with the link can view. */
  loadShare(shareId: string): Promise<SharedSnapshot | null>
}

export interface ShareInfo {
  id: string
  projectId: string
  updatedAt: string
}

export interface SharedSnapshot {
  name: string
  serialized: string
}

const SHARE_ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

/** Unguessable link id: 22 base62 characters (~131 bits) from the CSPRNG. */
export function createShareId(length = 22): string {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  // 62 * 4 = 248: reject bytes ≥ 248 to avoid modulo bias.
  let id = ''
  for (const byte of bytes) if (byte < 248) id += SHARE_ID_ALPHABET[byte % 62]
  return id.length >= length ? id.slice(0, length) : id + createShareId(length - id.length)
}

export const SHARE_ID_PATTERN = /^[A-Za-z0-9]{20,40}$/

/** Errors with a message that is safe and useful to show to the user. */
export class CloudError extends Error {
  readonly code: string
  constructor(message: string, code: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'CloudError'
    this.code = code
  }
}
