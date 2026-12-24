import type { OpenResult } from '../../desktop/src/bridge'
import { useEditorStore } from '../stores/editor-store'
import { useProjectStore } from '../stores/project-store'
import { getDesktop } from './desktop'
import { PersistenceError } from './persistence/project-repository'
import { packProject } from './project-container'
import { exportCurrentProject, importProjectData, saveNow } from './project-session'
import type { ImportResult } from './project-session'

/** Project files on disk. In the browser these fall back to a download; opening uses a file input there. */

/** Files are written in pieces of this size, so memory use doesn't grow with the project. */
const CHUNK_BYTES = 8 * 1024 * 1024
/** Above this, opening and saving take long enough to say so. */
const SLOW_BYTES = 200 * 1024 * 1024

function notify(type: 'success' | 'error' | 'info', message: string): void {
  useEditorStore.getState().notify(type, message)
}

async function openResult(result: OpenResult): Promise<void> {
  if (result.status === 'none') return
  if (result.status === 'error') return notify('error', result.error)
  const { token, url, size, projectId } = result.file
  if (size > SLOW_BYTES) notify('info', 'Opening a large project…')
  let imported: ImportResult
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`Status ${response.status}`)
    imported = await importProjectData(await response.blob(), projectId)
  } catch (error) {
    console.error('Could not open the file', error)
    return notify('error', error instanceof PersistenceError ? error.message : 'The file could not be read.')
  }
  if (!imported.ok) return notify('error', imported.error)
  // From now on, saving this project also writes the file.
  await getDesktop()?.linkFile(token, imported.projectId)
  if (imported.newerThanFile) notify('info', 'Opened with your latest edits, which are newer than the file. Save to update the file.')
  useEditorStore.getState().setWelcomeOpen(false)
}

export async function openProjectFile(): Promise<void> {
  const desktop = getDesktop()
  if (desktop) await openResult(await desktop.openFile())
}

/** Opens the file the desktop app was started with, if any. */
export async function openPendingFile(): Promise<void> {
  const desktop = getDesktop()
  if (desktop) await openResult(await desktop.takePendingFile())
}

/** Saves now and, in the desktop app, also writes the project's file if it has one. */
export async function saveProject(): Promise<void> {
  await saveNow()
  await writeFile(false)
}

export async function saveProjectAs(): Promise<void> {
  if (getDesktop()) await writeFile(true)
  else exportCurrentProject()
}

async function writeFile(saveAs: boolean): Promise<void> {
  const desktop = getDesktop()
  if (!desktop) return
  const { project } = useProjectStore.getState()
  const started = await desktop.startSave(project.id, project.name, saveAs)
  if (started.status === 'none') return
  if (started.status === 'error') return notify('error', started.error)
  const data = packProject(project)
  if (data.size > SLOW_BYTES) notify('info', 'Saving a large project to its file…')
  try {
    for (let position = 0; position < data.size; position += CHUNK_BYTES) {
      const error = await desktop.writeChunk(started.token, new Uint8Array(await data.slice(position, position + CHUNK_BYTES).arrayBuffer()))
      if (error) return notify('error', error)
    }
  } catch (error) {
    console.error('Could not write the file', error)
    await desktop.cancelSave(started.token)
    return notify('error', 'The project could not be read to save it to a file.')
  }
  const result = await desktop.finishSave(started.token)
  if (result.status === 'saved') notify('success', `Saved to ${result.name}.`)
  if (result.status === 'error') notify('error', result.error)
}
