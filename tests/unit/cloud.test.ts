import { OPENING_LENGTH } from '../../src/services/share-template'
import type { ProblemReport } from '../../src/services/problem-report'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createProject } from '../../src/engine/project-factory'
import { serializeProject } from '../../src/engine/project-serializer'
import type { ProjectSummary } from '../../src/engine/types'
import { CloudError, isConflict, SyncConflictError } from '../../src/services/cloud/cloud-backend'
import type { CloudBackend, CloudUser } from '../../src/services/cloud/cloud-backend'
import {
  createSyncedRepository,
  checkVerification,
  deleteAccount,
  disposeCloud,
  findCurrentShare,
  initializeCloud,
  loadSharedProject,
  publishCurrentShare,
  revokeShare,
  signIn,
  signOut,
  signUp,
} from '../../src/services/cloud/cloud-session'
import { createShareId, SHARE_ID_PATTERN } from '../../src/services/cloud/cloud-backend'
import { readFirebaseConfig } from '../../src/services/cloud/firebase-config'
import { splitIntoChunks } from '../../src/services/cloud/firebase-backend'
import { LocalStorageProjectRepository } from '../../src/services/persistence/local-storage'
import { resolveConflict } from '../../src/services/conflict-resolution'
import { SyncBaseStore } from '../../src/services/persistence/sync-base-store'
import { deleteProject, disposeProjectSession, initializeProjectSession, saveNow } from '../../src/services/project-session'
import { SyncedProjectRepository } from '../../src/services/persistence/synced-repository'
import { useAuthStore } from '../../src/stores/auth-store'
import { useProjectStore } from '../../src/stores/project-store'
import { MemoryStorage, resetStores } from './helpers'

/** In-memory stand-in for Firebase with per-user isolation, like the security rules. */
class FakeBackend implements CloudBackend {
  readonly store = new Map<string, Map<string, { summary: ProjectSummary; serialized: string }>>()
  private listeners = new Set<(user: CloudUser | null) => void>()
  private accounts = new Map<string, string>()
  user: CloudUser | null = null
  failSaves = false

  private emit() {
    for (const listener of this.listeners) listener(this.user)
  }
  private bucket(uid: string) {
    if (this.user?.uid !== uid) throw new CloudError('You do not have access to that project.', 'permission-denied')
    if (!this.store.has(uid)) this.store.set(uid, new Map())
    return this.store.get(uid)!
  }
  onAuthChanged(listener: (user: CloudUser | null) => void) {
    this.listeners.add(listener)
    queueMicrotask(() => listener(this.user))
    return () => this.listeners.delete(listener)
  }
  async signUp(email: string, password: string) {
    if (this.accounts.has(email)) throw new CloudError('An account already exists for that email. Sign in instead.', 'auth/email-already-in-use')
    if (password.length < 6) throw new CloudError('Use a password with at least 6 characters.', 'auth/weak-password')
    this.accounts.set(email, password)
    this.user = { uid: `uid-${email}`, email, emailVerified: false, hasPassword: true }
    this.emit()
  }
  async signIn(email: string, password: string) {
    if (this.accounts.get(email) !== password) throw new CloudError('Email or password is incorrect.', 'auth/invalid-credential')
    this.user = { uid: `uid-${email}`, email, emailVerified: false, hasPassword: true }
    this.emit()
  }
  async signOut() {
    this.user = null
    this.emit()
  }
  async sendPasswordReset() {}
  async sendVerificationEmail() {}
  async refreshUser() {
    return this.user
  }
  async deleteAccount(password?: string) {
    const user = this.user
    if (!user?.email || this.accounts.get(user.email) !== password) throw new CloudError('Email or password is incorrect.', 'auth/invalid-credential')
    this.store.delete(user.uid)
    for (const [id, share] of this.shares) if (share.ownerUid === user.uid) this.shares.delete(id)
    this.accounts.delete(user.email)
    this.user = null
    this.emit()
  }
  async listProjects(uid: string) {
    return [...this.bucket(uid).values()].map((entry) => entry.summary)
  }
  async loadProject(uid: string, id: string) {
    return this.bucket(uid).get(id) ?? null
  }
  /** Next save reaches the server but its reply is lost. */
  loseReply = false
  async saveProject(uid: string, summary: ProjectSummary, serialized: string, expected?: readonly string[] | null) {
    if (this.failSaves) throw new CloudError('The cloud service is unreachable.', 'unavailable')
    const previous = this.bucket(uid).get(summary.id)
    if (previous && isConflict(previous.summary.updatedAt, summary.updatedAt, expected)) throw new SyncConflictError(previous.summary)
    this.bucket(uid).set(summary.id, { summary, serialized })
    if (this.loseReply) {
      this.loseReply = false
      throw new CloudError('Network error.', 'unavailable')
    }
  }
  async removeProject(uid: string, id: string) {
    this.bucket(uid).delete(id)
  }
  readonly shares = new Map<string, { ownerUid: string; projectId: string; name: string; serialized: string; updatedAt: string }>()
  private nextShare = 0
  async createShare(uid: string, projectId: string, name: string, serialized: string) {
    this.bucket(uid)
    const id = `share${String(++this.nextShare).padStart(20, '0')}`
    this.shares.set(id, { ownerUid: uid, projectId, name, serialized, updatedAt: new Date().toISOString() })
    return id
  }
  async updateShare(uid: string, shareId: string, projectId: string, name: string, serialized: string) {
    const share = this.shares.get(shareId)
    if (!share || share.ownerUid !== uid) throw new CloudError('You do not have access to that project.', 'permission-denied')
    this.shares.set(shareId, { ...share, projectId, name, serialized })
  }
  async findShare(uid: string, projectId: string) {
    for (const [id, share] of this.shares) if (share.ownerUid === uid && share.projectId === projectId) return { id, projectId, updatedAt: share.updatedAt, opening: share.serialized.slice(0, OPENING_LENGTH) }
    return null
  }
  async revokeShare(uid: string, shareId: string) {
    if (this.shares.get(shareId)?.ownerUid !== uid) throw new CloudError('You do not have access to that project.', 'permission-denied')
    this.shares.delete(shareId)
  }
  reports: ProblemReport[] = []
  async sendReport(report: ProblemReport) {
    this.reports.push(report)
  }
  async loadShare(shareId: string) {
    const share = this.shares.get(shareId)
    return share ? { name: share.name, serialized: share.serialized } : null
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('firebase config', () => {
  it('requires the core values and rejects unexpected characters', () => {
    const env = {
      VITE_FIREBASE_API_KEY: 'AIzaKey_123',
      VITE_FIREBASE_AUTH_DOMAIN: 'demo.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'demo',
      VITE_FIREBASE_APP_ID: '1:2:web:3',
    }
    expect(readFirebaseConfig(env)).toMatchObject({ projectId: 'demo' })
    expect(readFirebaseConfig({ ...env, VITE_FIREBASE_APP_ID: undefined })).toBeNull()
    expect(readFirebaseConfig({ ...env, VITE_FIREBASE_AUTH_DOMAIN: 'evil.com"><script>' })).toBeNull()
  })

  it('splits large projects into chunks and reassembles them exactly', () => {
    const text = 'x'.repeat(1_500_001)
    const chunks = splitIntoChunks(text, 700_000)
    expect(chunks.map((chunk) => chunk.length)).toEqual([700_000, 700_000, 100_001])
    expect(chunks.join('')).toBe(text)
    expect(splitIntoChunks('')).toEqual([''])
  })
})

describe('synced repository', () => {
  let backend: FakeBackend
  let local: LocalStorageProjectRepository
  let signedIn: boolean
  let events: string[]
  let repo: SyncedProjectRepository
  const uid = 'uid-a@example.com'

  beforeEach(async () => {
    backend = new FakeBackend()
    await backend.signUp('a@example.com', 'secret1')
    local = new LocalStorageProjectRepository(new MemoryStorage())
    signedIn = true
    events = []
    repo = new SyncedProjectRepository(local, () => (signedIn ? { backend, uid } : null), {
      onSyncStart: () => events.push('start'),
      onSyncSuccess: () => events.push('ok'),
      onSyncError: (message) => events.push(`error:${message}`),
      onConflict: (remote) => events.push(`conflict:${remote.name}`),
    })
  })

  it('saves locally and to the cloud when signed in', async () => {
    const project = createProject({ name: 'Cloud one' })
    await repo.save(project)
    expect((await local.load(project.id)).status).toBe('ok')
    expect(backend.store.get(uid)?.get(project.id)?.summary.name).toBe('Cloud one')
    expect(events).toEqual(['start', 'ok'])
  })

  it('stays local-only when signed out', async () => {
    signedIn = false
    const project = createProject()
    await repo.save(project)
    expect(backend.store.get(uid)?.size ?? 0).toBe(0)
    expect(events).toEqual([])
  })

  it('keeps the local save when the cloud fails and reports the error', async () => {
    backend.failSaves = true
    const project = createProject()
    await expect(repo.save(project)).resolves.toBeUndefined()
    expect((await local.load(project.id)).status).toBe('ok')
    expect(events.at(-1)).toMatch(/^error:/)
  })

  it('loads the newer copy and caches cloud-only projects locally', async () => {
    const project = createProject({ name: 'Old' })
    await local.save({ ...project, updatedAt: '2026-01-01T00:00:00.000Z' })
    const newer = { ...project, name: 'New', updatedAt: '2026-06-01T00:00:00.000Z' }
    await backend.saveProject(uid, { id: newer.id, name: newer.name, updatedAt: newer.updatedAt }, serializeProject(newer))
    const result = await repo.load(project.id)
    expect(result.status === 'ok' && result.project.name).toBe('New')

    const cloudOnly = createProject({ name: 'From another device' })
    await backend.saveProject(uid, { id: cloudOnly.id, name: cloudOnly.name, updatedAt: cloudOnly.updatedAt }, serializeProject(cloudOnly))
    expect((await repo.load(cloudOnly.id)).status).toBe('ok')
    expect((await local.load(cloudOnly.id)).status).toBe('ok')
  })

  it('validates cloud data and never trusts a damaged copy', async () => {
    const project = createProject({ name: 'Local' })
    await local.save({ ...project, updatedAt: '2026-01-01T00:00:00.000Z' })
    await backend.saveProject(uid, { id: project.id, name: 'Bad', updatedAt: '2027-01-01T00:00:00.000Z' }, '{"schemaVersion":2,"evil":true}')
    const result = await repo.load(project.id)
    expect(result.status === 'ok' && result.project.name).toBe('Local')
    expect(events.at(-1)).toMatch(/damaged/)
  })

  it('lists local and cloud projects with their location', async () => {
    const both = createProject({ name: 'Both' })
    await repo.save(both)
    signedIn = false
    const localOnly = createProject({ name: 'Local only' })
    await repo.save(localOnly)
    signedIn = true
    const cloudOnly = createProject({ name: 'Cloud only' })
    await backend.saveProject(uid, { id: cloudOnly.id, name: cloudOnly.name, updatedAt: cloudOnly.updatedAt }, serializeProject(cloudOnly))
    const locations = Object.fromEntries((await repo.list()).map((entry) => [entry.name, entry.location]))
    expect(locations).toEqual({ Both: 'both', 'Local only': 'local', 'Cloud only': 'cloud' })
  })

  it('cannot read another user\'s projects', async () => {
    await expect(backend.listProjects('uid-someone-else')).rejects.toThrow(/access/)
  })
})

describe('changes from another device', () => {
  const email = 'two@example.com'
  let backend: FakeBackend
  let storage: MemoryStorage

  const store = () => useProjectStore.getState()
  const cloudCopy = () => backend.store.get(`uid-${email}`)!.get(store().project.id)!
  /** Another device saves its own version of the open project. */
  const editElsewhere = async (name: string) => {
    const project = { ...store().project, name, updatedAt: new Date(Date.now() + 60_000).toISOString() }
    await backend.saveProject(`uid-${email}`, { id: project.id, name, updatedAt: project.updatedAt }, serializeProject(project))
  }

  beforeEach(async () => {
    resetStores()
    disposeCloud()
    useAuthStore.setState({ status: 'disabled', user: null, syncStatus: 'idle', syncError: null, conflict: null, conflictDialogOpen: false })
    backend = new FakeBackend()
    storage = new MemoryStorage()
    const repository = createSyncedRepository(new LocalStorageProjectRepository(storage), new SyncBaseStore(storage))
    await initializeCloud(async () => backend)
    await signUp(email, 'secret1')
    await initializeProjectSession(repository, 10_000)
    store().renameProject('Shared start')
    await saveNow()
  })
  afterEach(() => disposeProjectSession())

  it('detects the other version, overwrites nothing and pauses syncing', async () => {
    await editElsewhere('Theirs')
    store().renameProject('Mine')
    await saveNow()
    expect(useAuthStore.getState().conflict?.name).toBe('Theirs')
    store().renameProject('Mine again')
    await saveNow()
    expect(cloudCopy().summary.name).toBe('Theirs')
    expect(store().saveStatus).toBe('saved') // still safe in this browser
  })

  it.each([
    ['mine', 'Mine', 'Mine'],
    ['theirs', 'Theirs', 'Theirs'],
  ] as const)('resolves with "%s"', async (choice, onScreen, inCloud) => {
    await editElsewhere('Theirs')
    store().renameProject('Mine')
    await saveNow()
    expect(await resolveConflict(choice)).toBeNull()
    expect(store().project.name).toBe(onScreen)
    expect(cloudCopy().summary.name).toBe(inCloud)
    store().renameProject('Continues')
    await saveNow()
    expect(cloudCopy().summary.name).toBe('Continues')
    expect(useAuthStore.getState().conflict).toBeNull()
  })

  it('keeps both versions as separate projects', async () => {
    const originalId = store().project.id
    await editElsewhere('Theirs')
    store().renameProject('Mine')
    await saveNow()
    expect(await resolveConflict('both')).toBeNull()
    expect(store().project.name).toBe('Mine (this device)')
    expect(store().project.id).not.toBe(originalId)
    const names = [...backend.store.get(`uid-${email}`)!.values()].map((entry) => entry.summary.name)
    expect(names).toEqual(expect.arrayContaining(['Mine (this device)', 'Theirs']))
    expect(names).not.toContain('Mine')
  })

  it('does not mistake its own save for a conflict when the reply was lost', async () => {
    backend.loseReply = true
    store().renameProject('Sent but unconfirmed')
    await saveNow()
    expect(useAuthStore.getState().syncStatus).toBe('error')
    await new Promise((resolve) => setTimeout(resolve, 5))
    store().renameProject('Next edit')
    await saveNow()
    expect(useAuthStore.getState().conflict).toBeNull()
    expect(cloudCopy().summary.name).toBe('Next edit')
  })

  it('notices a conflict on the next visit after editing offline', async () => {
    backend.failSaves = true
    store().renameProject('Offline edit')
    await saveNow()
    backend.failSaves = false
    await editElsewhere('Theirs')
    disposeProjectSession()
    const reopened = createSyncedRepository(new LocalStorageProjectRepository(storage), new SyncBaseStore(storage))
    await initializeProjectSession(reopened, 10_000)
    expect(store().project.name).toBe('Offline edit')
    expect(useAuthStore.getState().conflict?.name).toBe('Theirs')
  })

  it('opens the newer cloud version silently when nothing changed here', async () => {
    await editElsewhere('Theirs')
    disposeProjectSession()
    await initializeProjectSession(createSyncedRepository(new LocalStorageProjectRepository(storage), new SyncBaseStore(storage)), 10_000)
    expect(store().project.name).toBe('Theirs')
    expect(useAuthStore.getState().conflict).toBeNull()
  })

  it('deletes a project everywhere, with its share link, and opens another', async () => {
    const id = store().project.id
    expect((await publishCurrentShare()).ok).toBe(true)
    store().renameProject('Edited just before deleting')
    expect(await deleteProject(id)).toEqual({ ok: true })
    await saveNow()
    expect(backend.shares.size).toBe(0)
    expect(backend.store.get(`uid-${email}`)!.has(id)).toBe(false)
    expect(storage.getItem(`motionstudio.v1.project.${id}`)).toBeNull()
    expect(store().project.id).not.toBe(id)
  })

  it('keeps the local copy when the cloud delete fails', async () => {
    const id = store().project.id
    backend.removeProject = async () => {
      throw new CloudError('The cloud service is unreachable.', 'unavailable')
    }
    expect(await deleteProject(id)).toEqual({ ok: false, error: 'The cloud service is unreachable.' })
    expect(store().project.id).toBe(id)
    expect(storage.getItem(`motionstudio.v1.project.${id}`)).not.toBeNull()
  })

  it('deletes the account only with the right password and keeps local projects', async () => {
    await publishCurrentShare()
    expect(await deleteAccount('wrong')).toMatch(/incorrect/)
    expect(backend.store.has(`uid-${email}`)).toBe(true)
    expect(await deleteAccount('secret1')).toBeNull()
    expect(backend.store.size + backend.shares.size).toBe(0)
    expect(useAuthStore.getState().status).toBe('signed-out')
    expect(storage.getItem(`motionstudio.v1.project.${store().project.id}`)).not.toBeNull()
  })

  it('updates the verified state after the link was clicked', async () => {
    expect(await checkVerification()).toBe(false)
    backend.user = { ...backend.user!, emailVerified: true }
    expect(await checkVerification()).toBe(true)
    expect(useAuthStore.getState().user?.emailVerified).toBe(true)
  })
})

describe('cloud session', () => {
  let backend: FakeBackend

  beforeEach(() => {
    resetStores()
    disposeCloud()
    useAuthStore.setState({ status: 'disabled', user: null, syncStatus: 'idle', syncError: null, authDialogOpen: false })
    backend = new FakeBackend()
  })

  it('runs local-only when no backend is configured', async () => {
    await initializeCloud(async () => null)
    expect(useAuthStore.getState().status).toBe('disabled')
    expect(await signIn('a@example.com', 'secret1')).toMatch(/not available/)
  })

  it('signs up, uploads the open project, signs out and back in', async () => {
    createSyncedRepository(new LocalStorageProjectRepository(new MemoryStorage()))
    await initializeCloud(async () => backend)
    expect(useAuthStore.getState().status).toBe('signed-out')

    expect(await signUp('new@example.com', '123')).toMatch(/at least 6/)
    expect(await signUp('new@example.com', 'secret1')).toBeNull()
    await flush()
    expect(useAuthStore.getState()).toMatchObject({ status: 'signed-in', user: { email: 'new@example.com' } })
    const projectId = useProjectStore.getState().project.id
    expect(backend.store.get('uid-new@example.com')?.has(projectId)).toBe(true)
    expect(useAuthStore.getState().syncStatus).toBe('synced')

    await signOut()
    expect(useAuthStore.getState().status).toBe('signed-out')
    expect(await signIn('new@example.com', 'wrong-pass')).toMatch(/incorrect/)
    expect(await signIn('new@example.com', 'secret1')).toBeNull()
    expect(useAuthStore.getState().status).toBe('signed-in')
  })

  it('falls back to local-only if the backend fails to load', async () => {
    await initializeCloud(async () => {
      throw new Error('network')
    })
    expect(useAuthStore.getState().status).toBe('disabled')
  })
})

describe('share links', () => {
  let backend: FakeBackend

  beforeEach(async () => {
    resetStores()
    disposeCloud()
    useAuthStore.setState({ status: 'disabled', user: null, syncStatus: 'idle', syncError: null, authDialogOpen: false })
    backend = new FakeBackend()
    createSyncedRepository(new LocalStorageProjectRepository(new MemoryStorage()))
    await initializeCloud(async () => backend)
  })

  it('creates unguessable share ids', () => {
    const ids = new Set(Array.from({ length: 200 }, () => createShareId()))
    expect(ids.size).toBe(200)
    for (const id of ids) expect(id).toMatch(SHARE_ID_PATTERN)
  })

  it('requires sign-in to share', async () => {
    expect(await publishCurrentShare()).toEqual({ ok: false, error: 'Sign in to create share links.' })
  })

  it('creates, finds, updates, views and revokes a share', async () => {
    await signUp('owner@example.com', 'secret1')
    await flush()
    useProjectStore.getState().renameProject('Shared one')
    const created = await publishCurrentShare()
    expect(created.ok).toBe(true)
    const shareId = created.ok ? created.value : ''
    const found = await findCurrentShare()
    expect(found.ok && found.value?.id).toBe(shareId)

    useProjectStore.getState().renameProject('Shared two')
    expect((await publishCurrentShare(shareId)).ok).toBe(true)
    const viewed = await loadSharedProject(shareId, async () => backend)
    expect(viewed.ok && viewed.value.name).toBe('Shared two')

    expect((await revokeShare(shareId)).ok).toBe(true)
    expect(await loadSharedProject(shareId, async () => backend)).toEqual({
      ok: false,
      error: 'This share link does not exist or was revoked by its owner.',
    })
  })

  it('rejects malformed ids and damaged snapshots', async () => {
    expect((await loadSharedProject('../../etc', async () => backend)).ok).toBe(false)
    backend.shares.set('badshare0000000000000000', { ownerUid: 'x', projectId: 'p', name: 'x', serialized: '{"evil":true}', updatedAt: '' })
    expect(await loadSharedProject('badshare0000000000000000', async () => backend)).toEqual({
      ok: false,
      error: 'This shared animation is damaged and cannot be played.',
    })
  })
})
