import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createProject } from '../../src/engine/project-factory'
import { serializeProject } from '../../src/engine/project-serializer'
import type { Project } from '../../src/engine/types'
import { IndexedDbProjectRepository } from '../../src/services/persistence/indexed-db'
import { LocalStorageProjectRepository } from '../../src/services/persistence/local-storage'
import { openLocalRepository } from '../../src/services/persistence/open-repository'
import { disposeProjectSession, initializeProjectSession } from '../../src/services/project-session'
import { useProjectStore } from '../../src/stores/project-store'
import { MemoryStorage, resetStores } from './helpers'

const at = (project: Project, minute: number, name = project.name): Project => ({
  ...project,
  name,
  updatedAt: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
})

describe('IndexedDbProjectRepository', () => {
  let repository: IndexedDbProjectRepository
  beforeEach(() => {
    repository = new IndexedDbProjectRepository(new IDBFactory())
  })

  it('saves, lists newest first, restores the last opened and removes', async () => {
    const first = at(createProject({ name: 'First' }), 1)
    const second = at(createProject({ name: 'Second' }), 2)
    await repository.save(second)
    await repository.save(first)
    expect((await repository.list()).map((entry) => entry.name)).toEqual(['Second', 'First'])
    expect(await repository.loadLast()).toEqual({ status: 'ok', project: first })
    await repository.load(second.id)
    expect(await repository.loadLast()).toMatchObject({ project: { id: second.id } })
    await repository.remove(second.id)
    expect(await repository.load(second.id)).toEqual({ status: 'not-found' })
    expect(await repository.loadLast()).toMatchObject({ project: { id: first.id } })
  })

  it('keeps pictures apart from the project, shares them between copies and frees them with the last one', async () => {
    const picture = `data:image/png;base64,${'A'.repeat(400)}`
    const project: Project = { ...createProject(), assets: [{ id: 'p1', name: 'Photo', mimeType: 'image/png', width: 10, height: 10, dataUrl: picture }] }
    const copy = { ...project, id: 'copy' }
    await repository.save(project)
    await repository.save(copy)
    await repository.remove(project.id)
    expect(await repository.load('copy')).toEqual({ status: 'ok', project: copy })
    await repository.remove('copy')
    expect(await repository.removeUnusedMedia(Date.now() + 7 * 86_400_000)).toBe(0)
  })

  it('clears out videos nobody uses, but not ones added a moment ago', async () => {
    await repository.putMedia('v1', new Blob(['video']))
    expect(await repository.removeUnusedMedia()).toBe(0)
    expect(await repository.removeUnusedMedia(Date.now() + 7 * 86_400_000)).toBe(1)
    expect(await repository.getMedia('v1')).toBeNull()
  })

  it('reconnects after the connection was closed', async () => {
    const project = createProject()
    await repository.save(project)
    repository.close()
    expect(await repository.load(project.id)).toMatchObject({ status: 'ok' })
  })
})

describe('moving projects from localStorage', () => {
  let storage: MemoryStorage
  let factory: IDBFactory
  let legacy: LocalStorageProjectRepository
  const open = () => openLocalRepository(() => storage, () => factory)
  beforeEach(() => {
    storage = new MemoryStorage()
    factory = new IDBFactory()
    legacy = new LocalStorageProjectRepository(storage)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  it('moves every project, remembers the last one and frees the old space', async () => {
    const [first, second] = [at(createProject({ name: 'First' }), 1), at(createProject({ name: 'Second' }), 2)]
    await legacy.save(second)
    await legacy.save(first)
    storage.setItem('motionstudio.v1.sync-base', '{"kept":"yes"}')
    const opened = await open()
    expect(opened?.limited).toBe(false)
    expect(await opened!.repository.list()).toHaveLength(2)
    expect(await opened!.repository.loadLast()).toEqual({ status: 'ok', project: first })
    expect(Array.from({ length: storage.length }, (_, index) => storage.key(index))).toEqual(['motionstudio.v1.sync-base'])
  })

  it('keeps whichever copy is newer', async () => {
    const [stale, fresh] = [createProject(), createProject()]
    const { repository } = (await open())!
    await repository.save(at(stale, 5, 'Newer in IndexedDB'))
    await repository.save(at(fresh, 5, 'Older in IndexedDB'))
    await legacy.save(at(stale, 1, 'Older in localStorage'))
    await legacy.save(at(fresh, 9, 'Newer in localStorage'))
    const names = (await (await open())!.repository.list()).map((entry) => entry.name)
    expect(names).toEqual(['Newer in localStorage', 'Newer in IndexedDB'])
  })

  it('sets damaged data aside instead of losing it', async () => {
    storage.setItem('motionstudio.v1.last', 'broken')
    storage.setItem('motionstudio.v1.project.broken', '{oops')
    const { repository } = (await open())!
    expect(await repository.loadLast()).toMatchObject({ status: 'invalid', recoveryKey: 'recovery/broken' })
    expect(await repository.loadLast()).toEqual({ status: 'not-found' })
  })

  it('keeps a good copy when the old one is damaged', async () => {
    const project = createProject({ name: 'Good' })
    await (await open())!.repository.save(project)
    storage.setItem(`motionstudio.v1.project.${project.id}`, '{oops')
    expect(await (await open())!.repository.load(project.id)).toEqual({ status: 'ok', project })
  })

  it('leaves localStorage alone and keeps working from it if the move fails', async () => {
    const project = createProject({ name: 'Precious' })
    await legacy.save(project)
    vi.spyOn(IndexedDbProjectRepository.prototype, 'importLegacy').mockRejectedValue(new Error('disk full'))
    const opened = await open()
    expect(opened?.limited).toBe(true)
    expect(await opened!.repository.loadLast()).toEqual({ status: 'ok', project })
  })

  it('falls back to localStorage without IndexedDB, and reports when nothing works', async () => {
    const blocked = () => {
      throw new DOMException('denied', 'SecurityError')
    }
    expect((await openLocalRepository(() => storage, blocked))?.limited).toBe(true)
    expect((await openLocalRepository(blocked, () => factory))?.limited).toBe(false)
    expect(await openLocalRepository(blocked, blocked)).toBeNull()
  })
})

describe('closing the page with unsaved changes', () => {
  afterEach(() => disposeProjectSession())

  it('recovers an edit that IndexedDB had no time to write', async () => {
    resetStores()
    const storage = new MemoryStorage()
    const factory = new IDBFactory()
    const open = async () => (await openLocalRepository(() => storage, () => factory))!.repository
    await initializeProjectSession(await open(), 60_000)
    useProjectStore.getState().renameProject('Typed just before closing')
    window.dispatchEvent(new Event('pagehide'))
    disposeProjectSession()
    expect(await initializeProjectSession(await open(), 60_000)).toBe('restored')
    expect(useProjectStore.getState().project.name).toBe('Typed just before closing')
    expect(serializeProject(useProjectStore.getState().project)).toContain('Typed just before closing')
    expect(storage.getItem(`motionstudio.v1.project.${useProjectStore.getState().project.id}`)).toBeNull()
  })
})
