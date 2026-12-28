import { createProject, DEFAULT_PROJECT_SETTINGS } from '../engine/project-factory'
import type { Project } from '../engine/types'
import { useEditorStore } from '../stores/editor-store'
import { useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import { useCanvasStore } from '../stores/canvas-store'
import { createId } from '../utils/id'
import { saveFile } from '../utils/download'
import { toSafeFilename } from '../utils/format'
import { CloudError } from './cloud/cloud-backend'
import { restorePlaybackSpeed } from './playback-speed'
import { needsContainer, packProject, unpackProject } from './project-container'
import { embedPictures } from './embed-pictures'
import { createAutosave } from './persistence/autosave'
import type { AutosaveController } from './persistence/autosave'
import { PersistenceError } from './persistence/project-repository'
import type { ProjectRepository } from './persistence/project-repository'
import type { SummaryWithLocation } from './persistence/synced-repository'

/**
 * Coordinates project lifecycle across stores and the repository:
 * startup restore, new/open/import/export and manual save.
 * UI components call these functions; they never touch storage directly.
 */

let repository: ProjectRepository | null = null
let autosave: AutosaveController | null = null
/** Bumped on every init/dispose so a superseded async init (e.g. React StrictMode re-run) aborts. */
let generation = 0

function requireRepository(): ProjectRepository {
  if (!repository) throw new Error('Project session has not been initialised.')
  return repository
}

function resetEditorState(): void {
  useSelectionStore.getState().clearSelection()
  useEditorStore.setState({ currentFrame: 0, exactFrame: null, isPlaying: false, playPart: null, isPreviewing: false, activeTool: 'select' })
  restorePlaybackSpeed()
  useCanvasStore.getState().fitToScreen()
}

/** Shows `project` in the editor and resets selection, playhead and zoom. */
export function openLoadedProject(project: Project, saved: boolean): void {
  useProjectStore.getState().loadProject(project, { saved })
  resetEditorState()
}

/** A version stamp newer than `project`, so sync sees the replacement as an edit. */
function nextVersion(project: Project): string {
  return new Date(Math.max(Date.now(), (Date.parse(project.updatedAt) || 0) + 1)).toISOString()
}

export type BootstrapOutcome = 'restored' | 'created' | 'recovered' | 'cancelled'

/**
 * Restores the last project or creates a new one. Malformed stored data never
 * blocks startup: the user gets a fresh project and a notice instead.
 */
export async function initializeProjectSession(repo: ProjectRepository, autosaveDelayMs?: number): Promise<BootstrapOutcome> {
  const current = ++generation
  autosave?.dispose()
  autosave = null
  repository = repo
  let outcome: BootstrapOutcome
  try {
    const result = await repo.loadLast()
    if (current !== generation) return 'cancelled'
    if (result.status === 'ok') {
      openLoadedProject(result.project, true)
      outcome = 'restored'
    } else {
      useProjectStore.getState().newProject()
      resetEditorState()
      outcome = result.status === 'invalid' ? 'recovered' : 'created'
      if (result.status === 'invalid') {
        console.warn('Stored project was invalid:', result.error)
        useEditorStore
          .getState()
          .notify('error', 'Your last saved project could not be read and was set aside. A new project was started.')
      }
    }
  } catch (error) {
    if (current !== generation) return 'cancelled'
    console.error('Failed to restore project', error)
    useProjectStore.getState().newProject()
    resetEditorState()
    useEditorStore.getState().notify('error', 'Browser storage is unavailable. Changes will not be saved.')
    outcome = 'recovered'
  }
  autosave = createAutosave(repo, autosaveDelayMs)
  if (outcome !== 'restored') await autosave.flush(true)
  return outcome
}

export function disposeProjectSession(): void {
  generation += 1
  autosave?.dispose()
  autosave = null
}

export async function saveNow(): Promise<boolean> {
  if (!autosave) return false
  return autosave.flush(true)
}

/** Opens `project` (default: an empty one) as a new project. */
export async function startNewProject(fresh: Project = createProject()): Promise<void> {
  const project = await embedPictures(fresh)
  // Persist the current project first so nothing is lost.
  await autosave?.flush()
  const current = useProjectStore.getState().project
  const isUntouched = current.name === DEFAULT_PROJECT_SETTINGS.name && current.scenes.every((scene) => scene.layers.length === 0)
  // Reuse an untouched empty project instead of leaving it behind in the project list.
  openLoadedProject(isUntouched ? { ...project, id: current.id, createdAt: current.createdAt, updatedAt: nextVersion(current) } : project, false)
  await autosave?.flush(true)
}

/** Saves the open project, then `copies` as separate projects, and opens the first of them. */
export async function openCopies(copies: readonly Project[]): Promise<void> {
  await autosave?.flush(true)
  // The last one saved is the one reopened next time.
  for (const copy of [...copies].reverse()) await requireRepository().save(copy)
  if (copies[0]) openLoadedProject(copies[0], true)
}

export async function openProject(id: string): Promise<boolean> {
  await autosave?.flush()
  const result = await requireRepository().load(id)
  if (result.status !== 'ok') {
    useEditorStore.getState().notify('error', result.status === 'invalid' ? 'That project is damaged and could not be opened.' : 'Project not found.')
    return false
  }
  openLoadedProject(result.project, true)
  return true
}

/**
 * Permanently deletes a project from this browser and, when signed in, from
 * the cloud. If it was open, the most recent other project (or a new one) opens.
 */
export async function deleteProject(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  // Finish pending saves first so a late autosave can't bring the project back.
  await autosave?.flush()
  try {
    await requireRepository().remove(id)
  } catch (error) {
    return { ok: false, error: error instanceof CloudError ? error.message : 'The project could not be deleted.' }
  }
  if (useProjectStore.getState().project.id === id) {
    const result = await requireRepository().loadLast()
    if (result.status === 'ok') openLoadedProject(result.project, true)
    else {
      useProjectStore.getState().newProject()
      resetEditorState()
      await autosave?.flush(true)
    }
  }
  return { ok: true }
}

export async function listProjects(): Promise<SummaryWithLocation[]> {
  const items = await requireRepository().list()
  // Plain repositories don't report a location; their projects are local.
  return items.map((item) => ('location' in item ? (item as SummaryWithLocation) : { ...item, location: 'local' as const }))
}

/**
 * Imports a project file chosen by the user. It is parsed as data and
 * schema-validated — its contents are never executed.
 * The import becomes a new project (fresh id) so it can't overwrite another.
 */
export async function importProjectFile(file: File): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!/\.(json|motionstudio)$/i.test(file.name) && file.type !== 'application/json') {
    return { ok: false, error: 'Please choose a MotionStudio project file (.json or .motionstudio).' }
  }
  try {
    return await importProjectData(file)
  } catch (error) {
    return { ok: false, error: error instanceof PersistenceError ? error.message : 'The file could not be read.' }
  }
}

/** `newerThanFile`: the app's own copy had later edits, so that one was opened. */
export type ImportResult = { ok: true; projectId: string; newerThanFile: boolean } | { ok: false; error: string }

/**
 * Opens the contents of a project file. `linkedId` is the project this file belongs
 * to, if known: it is updated instead of duplicated, and if it has been edited
 * since the file was written, the edited version opens.
 */
export async function importProjectData(data: Blob, linkedId: string | null = null): Promise<ImportResult> {
  const result = await unpackProject(data)
  if (!result.ok) return { ok: false, error: result.error }
  await autosave?.flush()
  const existing = linkedId ? await requireRepository().load(linkedId) : null
  if (existing?.status === 'ok' && existing.project.updatedAt >= result.project.updatedAt) {
    openLoadedProject(existing.project, true)
    return { ok: true, projectId: existing.project.id, newerThanFile: existing.project.updatedAt > result.project.updatedAt }
  }
  const id = existing?.status === 'ok' ? existing.project.id : createId()
  openLoadedProject({ ...result.project, id, updatedAt: new Date().toISOString() }, false)
  await autosave?.flush(true)
  return { ok: true, projectId: id, newerThanFile: false }
}

/** Saves the current project as a file, videos included. */
export function exportCurrentProject(): void {
  const { project } = useProjectStore.getState()
  const data = packProject(project)
  void saveFile(new File([data], toSafeFilename(project.name, needsContainer(project) ? 'motionstudio' : 'motionstudio.json'), { type: data.type }))
}
