import { useEffect } from 'react'
import { getDesktop } from '../services/desktop'
import { openPendingFile, openProjectFile, saveProject, saveProjectAs } from '../services/project-files'
import { saveNow } from '../services/project-session'
import { useEditorStore } from '../stores/editor-store'

/** Connects the desktop app's menu, file associations and closing to the editor. Does nothing in a browser. */
export function useDesktopCommands(): void {
  useEffect(() => {
    const desktop = getDesktop()
    if (!desktop) return
    const report = (error: unknown) => {
      console.error('Desktop command failed', error)
      useEditorStore.getState().notify('error', 'That did not work. Please try again.')
    }
    const stop = desktop.onCommand((command) => {
      if (command === 'new') useEditorStore.getState().setWelcomeOpen(true)
      else if (command === 'open') openProjectFile().catch(report)
      else if (command === 'save') saveProject().catch(report)
      else if (command === 'saveAs') saveProjectAs().catch(report)
      else if (command === 'openPending') openPendingFile().catch(report)
      else if (command === 'flush') void saveNow().finally(() => desktop.flushed())
    })
    openPendingFile().catch(report)
    return stop
  }, [])
}
