import type { ProjectSummary } from '../../engine/types'
import type { ProblemReport } from '../problem-report'

/** A signed-in user, reduced to what the editor needs. */
export interface CloudUser {
  uid: string
  email: string | null
  emailVerified: boolean
  /** False for accounts that only sign in with Google. */
  hasPassword: boolean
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
  /** Present only when Google sign-in is enabled for this build. */
  signInWithGoogle?(): Promise<void>
  sendVerificationEmail(): Promise<void>
  /** Re-reads the account from the server (e.g. after the user clicked the verification link). */
  refreshUser(): Promise<CloudUser | null>
  /**
   * Confirms the user's identity, then permanently deletes their cloud
   * projects, share links and account. `password` is needed for password accounts.
   */
  deleteAccount(password?: string): Promise<void>
  listProjects(uid: string): Promise<ProjectSummary[]>
  loadProject(uid: string, id: string): Promise<CloudProjectRecord | null>
  /**
   * Saves atomically. `expected` lists the cloud versions (`updatedAt`) this
   * device knows about; null means it has never synced the project; omit it to
   * overwrite. Rejects with SyncConflictError when another device's version is there.
   */
  saveProject(uid: string, summary: ProjectSummary, serialized: string, expected?: readonly string[] | null): Promise<void>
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

  /** Sends a problem report. Needs no sign-in; nobody can read reports from the app. */
  sendReport(report: ProblemReport): Promise<void>
}

export interface ShareInfo {
  id: string
  projectId: string
  updatedAt: string
  /** The first characters of the shared text, which say how it may be used and who made it. */
  opening: string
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

/** Whether saving `localVersion` would overwrite changes this device has not seen. */
export function isConflict(remoteVersion: string, localVersion: string, expected: readonly string[] | null | undefined): boolean {
  if (expected === undefined || remoteVersion === localVersion) return false
  return expected === null ? remoteVersion > localVersion : !expected.includes(remoteVersion)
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

export class SyncConflictError extends CloudError {
  readonly remote: ProjectSummary
  constructor(remote: ProjectSummary) {
    super('This project was changed on another device.', 'conflict')
    this.name = 'SyncConflictError'
    this.remote = remote
  }
}

/** Longest project text the cloud takes: Firestore rejects a single commit over 10 MiB, and this leaves room for JSON escaping. */
export const MAX_CLOUD_LENGTH = 9_000_000
