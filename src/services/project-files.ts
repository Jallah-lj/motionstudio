import type { OpenResult } from '../../desktop/src/bridge'
import { serializeProject } from '../engine/project-serializer'
import { useEditorStore } from '../stores/editor-store'
import { useProjectStore } from '../stores/project-store'
import { getDesktop } from './desktop'
import { exportCurrentProject, importProjectText, saveNow } from './project-session'

/** Project files on disk. In the browser these fall back to a download; opening uses a file input there. */

function notify(type: 'success' | 'error' | 'info', message: string): void {
  useEditorStore.getState().notify(type, message)
}

async function openResult(result: OpenResult): Promise<void> {
  if (result.status === 'none') return
  if (result.status === 'error') return notify('error', result.error)
  const { token, text, projectId } = result.file
  const imported = await importProjectText(text, projectId)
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
  const result = await desktop.saveFile(project.id, project.name, serializeProject(project), saveAs)
  if (result.status === 'saved') notify('success', `Saved to ${result.name}.`)
  if (result.status === 'error') notify('error', result.error)
}
