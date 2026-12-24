import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createProject } from '../../src/engine/project-factory'
import { serializeProject } from '../../src/engine/project-serializer'
import { createAutosave } from '../../src/services/persistence/autosave'
import { LocalStorageProjectRepository } from '../../src/services/persistence/local-storage'
import { PersistenceError } from '../../src/services/persistence/project-repository'
import { disposeProjectSession, initializeProjectSession, importProjectFile } from '../../src/services/project-session'
import { selectLayers, useProjectStore } from '../../src/stores/project-store'
import { useEditorStore } from '../../src/stores/editor-store'
import { MemoryStorage, resetStores } from './helpers'

const PREFIX = 'motionstudio.v1'

describe('local storage repository', () => {
  let storage: MemoryStorage
  let repository: LocalStorageProjectRepository

  beforeEach(() => {
    storage = new MemoryStorage()
    repository = new LocalStorageProjectRepository(storage)
  })

  it('saves and loads a project', async () => {
    const project = createProject({ name: 'Persisted' })
    await repository.save(project)
    const result = await repository.load(project.id)
    expect(result).toEqual({ status: 'ok', project })
    expect(await repository.list()).toEqual([{ id: project.id, name: 'Persisted', updatedAt: project.updatedAt }])
  })

  it('restores the last saved project', async () => {
    const first = createProject({ name: 'First' })
    const second = createProject({ name: 'Second' })
    await repository.save(first)
    await repository.save(second)
    const result = await repository.loadLast()
    expect(result.status === 'ok' && result.project.name).toBe('Second')
  })

  it('reports not-found for an empty store', async () => {
    expect(await repository.loadLast()).toEqual({ status: 'not-found' })
  })

  it('handles malformed data safely and preserves it for recovery', async () => {
    const project = createProject()
    storage.setItem(`${PREFIX}.project.${project.id}`, '{not json')
    storage.setItem(`${PREFIX}.last`, project.id)
    const result = await repository.loadLast()
    expect(result.status).toBe('invalid')
    if (result.status === 'invalid') {
      expect(result.recoveryKey).toBe(`${PREFIX}.recovery.${project.id}`)
      expect(storage.getItem(result.recoveryKey!)).toBe('{not json')
    }
    expect(storage.getItem(`${PREFIX}.project.${project.id}`)).toBeNull()
  })

  it('rejects schema-invalid data that is valid JSON', async () => {
    const project = createProject()
    const data = JSON.parse(serializeProject(project)) as Record<string, unknown>
    data.fps = 'fast'
    storage.setItem(`${PREFIX}.project.${project.id}`, JSON.stringify(data))
    const result = await repository.load(project.id)
    expect(result.status).toBe('invalid')
  })

  it('ignores a corrupt index and a tampered last-id', async () => {
    storage.setItem(`${PREFIX}.index`, '"oops"')
    storage.setItem(`${PREFIX}.last`, '../../evil')
    expect(await repository.list()).toEqual([])
    expect(await repository.loadLast()).toEqual({ status: 'not-found' })
  })

  it('surfaces quota errors as PersistenceError', async () => {
    storage.failWrites = 'quota'
    await expect(repository.save(createProject())).rejects.toMatchObject({ name: 'PersistenceError', reason: 'quota' })
    await expect(repository.save(createProject())).rejects.toBeInstanceOf(PersistenceError)
  })

  it('removes projects', async () => {
    const project = createProject()
    await repository.save(project)
    await repository.remove(project.id)
    expect(await repository.load(project.id)).toEqual({ status: 'not-found' })
    expect(await repository.list()).toEqual([])
  })
})

describe('autosave', () => {
  beforeEach(() => {
    resetStores()
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  it('debounces saves until edits pause', async () => {
    const repository = new LocalStorageProjectRepository(new MemoryStorage())
    const save = vi.spyOn(repository, 'save')
    const autosave = createAutosave(repository, 500)
    const store = useProjectStore.getState()
    const layer = store.addLayer('rectangle', { x: 0, y: 0 })
    await vi.advanceTimersByTimeAsync(300)
    store.updateLayer(layer.id, { x: 10 })
    await vi.advanceTimersByTimeAsync(300)
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(300)
    expect(save).toHaveBeenCalledTimes(1)
    expect(useProjectStore.getState().saveStatus).toBe('saved')
    autosave.dispose()
  })

  it('reports save failures in the store', async () => {
    const storage = new MemoryStorage()
    const repository = new LocalStorageProjectRepository(storage)
    const autosave = createAutosave(repository, 100)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    storage.failWrites = 'quota'
    useProjectStore.getState().addLayer('circle', { x: 0, y: 0 })
    await vi.advanceTimersByTimeAsync(150)
    expect(useProjectStore.getState().saveStatus).toBe('error')
    expect(useProjectStore.getState().saveError).toMatch(/full/)
    autosave.dispose()
  })
})

describe('project session (restoration after refresh)', () => {
  beforeEach(() => resetStores())
  afterEach(() => disposeProjectSession())

  it('restores the previously saved project on startup', async () => {
    const storage = new MemoryStorage()
    // First "page load": create content and save it.
    expect(await initializeProjectSession(new LocalStorageProjectRepository(storage), 10)).toBe('created')
    useProjectStore.getState().renameProject('My Animation')
    useProjectStore.getState().addLayer('text', { x: 5, y: 6 })
    await new Promise((resolve) => setTimeout(resolve, 30))
    const savedId = useProjectStore.getState().project.id
    disposeProjectSession()

    // Simulate a refresh: wipe in-memory state, then boot again from the same storage.
    resetStores()
    expect(useProjectStore.getState().project.id).not.toBe(savedId)
    expect(await initializeProjectSession(new LocalStorageProjectRepository(storage), 10)).toBe('restored')
    const state = useProjectStore.getState()
    expect(state.project.id).toBe(savedId)
    expect(state.project.name).toBe('My Animation')
    expect(selectLayers(state)).toHaveLength(1)
    expect(state.saveStatus).toBe('saved')
  })

  it('starts a fresh project and notifies when stored data is corrupt', async () => {
    const storage = new MemoryStorage()
    storage.setItem(`${PREFIX}.last`, 'abc')
    storage.setItem(`${PREFIX}.project.abc`, '{"schemaVersion":1,"id":"abc"}')
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(await initializeProjectSession(new LocalStorageProjectRepository(storage), 10)).toBe('recovered')
    expect(useEditorStore.getState().notifications.at(-1)?.kind).toBe('error')
    expect(selectLayers(useProjectStore.getState())).toHaveLength(0)
  })

  it('imports a valid project file as a new project and rejects bad files', async () => {
    await initializeProjectSession(new LocalStorageProjectRepository(new MemoryStorage()), 10)
    const source = createProject({ name: 'Imported' })
    const good = new File([serializeProject(source)], 'scene.json', { type: 'application/json' })
    expect(await importProjectFile(good)).toEqual({ ok: true, projectId: useProjectStore.getState().project.id, newerThanFile: false })
    expect(useProjectStore.getState().project.name).toBe('Imported')
    expect(useProjectStore.getState().project.id).not.toBe(source.id)

    const wrongType = new File(['<script>alert(1)</script>'], 'evil.html', { type: 'text/html' })
    expect((await importProjectFile(wrongType)).ok).toBe(false)
    const broken = new File(['{"schemaVersion":1}'], 'broken.json', { type: 'application/json' })
    const result = await importProjectFile(broken)
    expect(result.ok).toBe(false)
    expect(useProjectStore.getState().project.name).toBe('Imported')
  })
})
