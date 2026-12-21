import { deserializeProject, MAX_SERIALIZED_BYTES, serializeProject } from '../engine/project-serializer'
import type { Project } from '../engine/types'
import { useEditorStore } from '../stores/editor-store'
import { useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import { useCanvasStore } from '../stores/canvas-store'
import { createId } from '../utils/id'
import { toSafeFilename } from '../utils/format'
import { createAutosave } from './persistence/autosave'
import type { AutosaveController } from './persistence/autosave'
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
  useEditorStore.setState({ currentFrame: 0, isPlaying: false, isPreviewing: false, activeTool: 'select' })
  useCanvasStore.getState().fitToScreen()
}

function openLoadedProject(project: Project, saved: boolean): void {
  useProjectStore.getState().loadProject(project, { saved })
  resetEditorState()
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

export async function startNewProject(): Promise<void> {
  // Persist the current project first so nothing is lost.
  await autosave?.flush()
  useProjectStore.getState().newProject()
  resetEditorState()
  await autosave?.flush(true)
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

export async function listProjects(): Promise<SummaryWithLocation[]> {
  const items = await requireRepository().list()
  // Plain repositories don't report a location; their projects are local.
  return items.map((item) => ('location' in item ? (item as SummaryWithLocation) : { ...item, location: 'local' as const }))
}

export const MAX_IMPORT_BYTES = Math.min(MAX_SERIALIZED_BYTES, 5 * 1024 * 1024)

/**
 * Imports a project file chosen by the user. The file is read as text,
 * parsed as JSON and schema-validated — its contents are never executed.
 * The import becomes a new project (fresh id) so it can't overwrite another.
 */
export async function importProjectFile(file: File): Promise<{ ok: true } | { ok: false; error: string }> {
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: 'File is too large (max 5 MB).' }
  const looksLikeJson = file.name.toLowerCase().endsWith('.json') || file.type === 'application/json'
  if (!looksLikeJson) return { ok: false, error: 'Please choose a MotionStudio .json project file.' }
  let text: string
  try {
    text = await file.text()
  } catch {
    return { ok: false, error: 'The file could not be read.' }
  }
  const result = deserializeProject(text)
  if (!result.ok) return { ok: false, error: result.error }
  await autosave?.flush()
  const imported: Project = { ...result.project, id: createId(), updatedAt: new Date().toISOString() }
  openLoadedProject(imported, false)
  await autosave?.flush(true)
  return { ok: true }
}

/** Downloads the current project as a JSON file. */
export function exportCurrentProject(): void {
  const { project } = useProjectStore.getState()
  const blob = new Blob([serializeProject(project)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = toSafeFilename(project.name, 'motionstudio.json')
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
