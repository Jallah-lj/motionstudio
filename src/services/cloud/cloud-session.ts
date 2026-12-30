import { getPublicOrigin } from '../desktop'
import { useAuthStore } from '../../stores/auth-store'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { SyncedProjectRepository } from '../persistence/synced-repository'
import type { SyncBaseStore } from '../persistence/sync-base-store'
import type { ProjectRepository } from '../persistence/project-repository'
import type { CloudBackend, ShareInfo } from './cloud-backend'
import { CloudError, MAX_CLOUD_LENGTH, SHARE_ID_PATTERN } from './cloud-backend'
import { loadPortable, serializePortable } from '../portable-project'
import { markShared, projectForShare, readMaker, readShareMode } from '../share-template'
import type { ShareMode } from '../share-template'
import type { Project } from '../../engine/types'
import type { ProblemReport } from '../problem-report'
import { readFirebaseConfig } from './firebase-config'

/**
 * Wires the cloud backend to the auth store and the synced repository.
 * The Firebase SDK is loaded on demand so local-only use stays lightweight.
 */
let backend: CloudBackend | null = null
let unsubscribeAuth: (() => void) | null = null
let repository: SyncedProjectRepository | null = null
/** Pauses syncing while the account is being deleted, so autosave can't re-upload a project. */
let deletingAccount = false

export function getCloudTarget() {
  const { status, user } = useAuthStore.getState()
  return backend && !deletingAccount && status === 'signed-in' && user ? { backend, uid: user.uid } : null
}

/** Wraps the local repository so saves and loads include the cloud when signed in. */
export function createSyncedRepository(local: ProjectRepository, bases?: SyncBaseStore): SyncedProjectRepository {
  const { setSync, setConflict } = useAuthStore.getState()
  repository = new SyncedProjectRepository(local, getCloudTarget, {
    onSyncStart: () => setSync('syncing'),
    onSyncSuccess: () => setSync('synced'),
    onSyncError: (message) => setSync('error', message),
    onConflict: (remote) => {
      setSync('error', 'This project was also changed on another device.')
      setConflict(remote)
    },
  }, bases)
  return repository
}

export function getSyncedRepository(): SyncedProjectRepository | null {
  return repository
}

export async function loadBackend(): Promise<CloudBackend | null> {
  const config = readFirebaseConfig()
  if (!config) return null
  const { createFirebaseBackend } = await import('./firebase-backend')
  return createFirebaseBackend(config)
}

/**
 * Starts listening for auth changes. Resolves once the initial auth state is
 * known (or immediately when cloud is not configured / fails to load).
 * `backendFactory` is injectable for tests.
 */
export async function initializeCloud(backendFactory: () => Promise<CloudBackend | null> = loadBackend): Promise<void> {
  disposeCloud()
  const auth = useAuthStore.getState()
  try {
    backend = await backendFactory()
  } catch (error) {
    console.error('Cloud features failed to load', error)
    backend = null
  }
  if (!backend) {
    auth.setAuth('disabled', null)
    return
  }
  auth.setAuth('loading', null)
  const active = backend
  await new Promise<void>((resolve) => {
    let first = true
    unsubscribeAuth = active.onAuthChanged((user) => {
      const wasSignedIn = useAuthStore.getState().user?.uid
      useAuthStore.getState().setAuth(user ? 'signed-in' : 'signed-out', user)
      if (first) {
        first = false
        resolve()
      } else if (user && user.uid !== wasSignedIn) {
        // Newly signed in: upload the open project so it is in the account.
        void repository?.pushToCloud(useProjectStore.getState().project)
      }
    })
  })
}

export function disposeCloud(): void {
  unsubscribeAuth?.()
  unsubscribeAuth = null
  backend = null
}

export function isCloudAvailable(): boolean {
  return backend !== null
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof CloudError ? error.message : fallback
}

export async function signIn(email: string, password: string): Promise<string | null> {
  if (!backend) return 'Cloud accounts are not available in this build.'
  try {
    await backend.signIn(email.trim(), password)
    return null
  } catch (error) {
    return messageOf(error, 'Sign-in failed.')
  }
}

export async function signUp(email: string, password: string): Promise<string | null> {
  if (!backend) return 'Cloud accounts are not available in this build.'
  try {
    await backend.signUp(email.trim(), password)
    return null
  } catch (error) {
    return messageOf(error, 'Could not create the account.')
  }
}

export function isGoogleSignInAvailable(): boolean {
  return backend?.signInWithGoogle !== undefined
}

export async function signInWithGoogle(): Promise<string | null> {
  if (!backend?.signInWithGoogle) return 'Google sign-in is not available in this build.'
  try {
    await backend.signInWithGoogle()
    return null
  } catch (error) {
    return messageOf(error, 'Google sign-in failed.')
  }
}

export async function resendVerification(): Promise<string | null> {
  if (!backend) return 'Cloud accounts are not available in this build.'
  try {
    await backend.sendVerificationEmail()
    return null
  } catch (error) {
    return messageOf(error, 'Could not send the verification email.')
  }
}

/** Checks whether the user has clicked the link in the verification email. */
export async function checkVerification(): Promise<boolean> {
  const user = await backend?.refreshUser().catch(() => null)
  if (user) useAuthStore.getState().setAuth('signed-in', user)
  return user?.emailVerified ?? false
}

/** Permanently deletes the account and its cloud data. Copies in this browser stay. */
export async function deleteAccount(password?: string): Promise<string | null> {
  const user = useAuthStore.getState().user
  if (!backend || !user) return 'You are not signed in.'
  deletingAccount = true
  try {
    // Let a running upload finish first, or it could recreate a deleted project.
    await repository?.settle()
    await backend.deleteAccount(password)
    repository?.forgetUser(user.uid)
    return null
  } catch (error) {
    return messageOf(error, 'Could not delete the account.')
  } finally {
    deletingAccount = false
  }
}

export async function sendPasswordReset(email: string): Promise<string | null> {
  if (!backend) return 'Cloud accounts are not available in this build.'
  try {
    await backend.sendPasswordReset(email.trim())
    return null
  } catch (error) {
    return messageOf(error, 'Could not send the reset email.')
  }
}

export async function signOut(): Promise<void> {
  if (!backend) return
  try {
    await backend.signOut()
    useEditorStore.getState().notify('info', 'Signed out. Projects stay saved in this browser.')
  } catch (error) {
    console.error('Sign-out failed', error)
    useEditorStore.getState().notify('error', 'Sign-out failed.')
  }
}

/** Uploads the open project now (used by the account menu's "Sync now"). */
export async function syncNow(): Promise<boolean> {
  return repository ? repository.pushToCloud(useProjectStore.getState().project) : false
}

/** Returns what went wrong, or null when the report was sent. */
export async function sendReport(report: ProblemReport): Promise<string | null> {
  try {
    // Direct Help Center visits can send a report without opening a project or starting a sync session.
    const service = backend ?? await loadBackend()
    if (!service) return 'Reports cannot be sent from this version.'
    await service.sendReport(report)
    return null
  } catch (error) {
    return messageOf(error, 'The report could not be sent.')
  }
}

// ---- Share links ----

export function shareUrl(shareId: string): string {
  return `${getPublicOrigin()}/share/${shareId}`
}

export type ShareResult<T> = { ok: true; value: T } | { ok: false; error: string }

function requireSignedIn(): { backend: CloudBackend; uid: string } | string {
  const target = getCloudTarget()
  return target ?? 'Sign in to create share links.'
}

async function attempt<T>(action: () => Promise<T>, fallback: string): Promise<ShareResult<T>> {
  try {
    return { ok: true, value: await action() }
  } catch (error) {
    return { ok: false, error: messageOf(error, fallback) }
  }
}

/** The existing share link for the open project, if any. */
export async function findCurrentShare(): Promise<ShareResult<ShareInfo | null>> {
  const target = requireSignedIn()
  if (typeof target === 'string') return { ok: false, error: target }
  const projectId = useProjectStore.getState().project.id
  return attempt(() => target.backend.findShare(target.uid, projectId), 'Could not check the share link.')
}

/** Publishes a snapshot of the open project (or refreshes an existing link), to watch or to use as a template. */
export async function publishCurrentShare(existingShareId?: string, mode: ShareMode = 'watch', maker = ''): Promise<ShareResult<string>> {
  const target = requireSignedIn()
  if (typeof target === 'string') return { ok: false, error: target }
  const { project } = useProjectStore.getState()
  return attempt(async () => {
    const portable = await serializePortable(projectForShare(project, mode), MAX_CLOUD_LENGTH)
    if (portable === null) throw new CloudError('This project is too large to share (9 MB limit). Export an MP4 instead.', 'too-large')
    const serialized = markShared(portable, mode, maker)
    if (existingShareId) {
      await target.backend.updateShare(target.uid, existingShareId, project.id, project.name, serialized)
      return existingShareId
    }
    return target.backend.createShare(target.uid, project.id, project.name, serialized)
  }, 'Could not publish the share link.')
}

export async function revokeShare(shareId: string): Promise<ShareResult<void>> {
  const target = requireSignedIn()
  if (typeof target === 'string') return { ok: false, error: target }
  return attempt(() => target.backend.revokeShare(target.uid, shareId), 'Could not revoke the share link.')
}

/**
 * Loads a shared animation for the public viewer. The snapshot is
 * schema-validated like any other untrusted project data.
 */
export async function loadSharedProject(
  shareId: string,
  backendFactory: () => Promise<CloudBackend | null> = loadBackend,
): Promise<{ ok: true; value: Project; mode: ShareMode; maker: string } | { ok: false; error: string }> {
  if (!SHARE_ID_PATTERN.test(shareId)) return { ok: false, error: 'This share link is not valid.' }
  let viewerBackend: CloudBackend | null
  try {
    viewerBackend = backend ?? (await backendFactory())
  } catch {
    viewerBackend = null
  }
  if (!viewerBackend) return { ok: false, error: 'Shared animations are not available in this build.' }
  const active = viewerBackend
  const result = await attempt(() => active.loadShare(shareId), 'Could not load the shared animation.')
  if (!result.ok) return result
  if (!result.value) return { ok: false, error: 'This share link does not exist or was revoked by its owner.' }
  const parsed = await loadPortable(result.value.serialized, false)
  return parsed.ok ? { ok: true, value: parsed.project, mode: readShareMode(result.value.serialized), maker: readMaker(result.value.serialized) } : { ok: false, error: 'This shared animation is damaged and cannot be played.' }
}
