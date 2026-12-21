import { useAuthStore } from '../../stores/auth-store'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { SyncedProjectRepository } from '../persistence/synced-repository'
import type { ProjectRepository } from '../persistence/project-repository'
import type { CloudBackend } from './cloud-backend'
import { CloudError } from './cloud-backend'
import { readFirebaseConfig } from './firebase-config'

/**
 * Wires the cloud backend to the auth store and the synced repository.
 * The Firebase SDK is loaded on demand so local-only use stays lightweight.
 */
let backend: CloudBackend | null = null
let unsubscribeAuth: (() => void) | null = null
let repository: SyncedProjectRepository | null = null

export function getCloudTarget() {
  const { status, user } = useAuthStore.getState()
  return backend && status === 'signed-in' && user ? { backend, uid: user.uid } : null
}

/** Wraps the local repository so saves and loads include the cloud when signed in. */
export function createSyncedRepository(local: ProjectRepository): SyncedProjectRepository {
  const setSync = useAuthStore.getState().setSync
  repository = new SyncedProjectRepository(local, getCloudTarget, {
    onSyncStart: () => setSync('syncing'),
    onSyncSuccess: () => setSync('synced'),
    onSyncError: (message) => setSync('error', message),
  })
  return repository
}

async function loadBackend(): Promise<CloudBackend | null> {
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
