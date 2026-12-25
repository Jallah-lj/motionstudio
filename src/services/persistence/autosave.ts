import { useProjectStore } from '../../stores/project-store'
import { PersistenceError } from './project-repository'
import type { ProjectRepository } from './project-repository'

export interface AutosaveController {
  /** Saves immediately if there are unsaved changes (or always, when `force`). */
  flush: (force?: boolean) => Promise<boolean>
  dispose: () => void
}

export const DEFAULT_AUTOSAVE_DELAY_MS = 800

/**
 * Debounced autosave. Watches the project store's `revision` counter and
 * persists through the repository once edits pause for `delayMs`.
 * Not tied to React: the editor wires it up once at startup.
 */
export function createAutosave(repository: ProjectRepository, delayMs = DEFAULT_AUTOSAVE_DELAY_MS): AutosaveController {
  let timer: ReturnType<typeof setTimeout> | null = null
  let savedRevision = useProjectStore.getState().revision
  let inFlight: Promise<boolean> | null = null

  async function save(force = false): Promise<boolean> {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    if (inFlight) await inFlight
    const { project, revision, markSaving, markSaved, markSaveError } = useProjectStore.getState()
    if (!force && revision === savedRevision) return true
    markSaving()
    inFlight = repository
      .save(project)
      .then(() => {
        savedRevision = revision
        markSaved(new Date().toISOString(), revision)
        return true
      })
      .catch((error: unknown) => {
        const message = error instanceof PersistenceError ? error.message : 'Saving failed unexpectedly.'
        markSaveError(message)
        console.error('Autosave failed', error)
        return false
      })
      .finally(() => {
        inFlight = null
      })
    return inFlight
  }

  const unsubscribe = useProjectStore.subscribe((state, previous) => {
    if (state.revision === previous.revision) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void save(), delayMs)
  })

  // Closing the page: start a normal save, then keep a synchronous copy in case it can't finish.
  const hasUnsaved = () => useProjectStore.getState().revision !== savedRevision
  const handleBeforeUnload = () => {
    if (hasUnsaved()) void save()
  }
  const handlePageHide = () => {
    if (hasUnsaved()) repository.saveOnExit?.(useProjectStore.getState().project)
  }
  // Phones often close an app in the background without any other warning.
  const handleHidden = () => {
    if (document.visibilityState === 'hidden' && hasUnsaved()) void save()
  }
  document.addEventListener('visibilitychange', handleHidden)
  window.addEventListener('beforeunload', handleBeforeUnload)
  window.addEventListener('pagehide', handlePageHide)

  return {
    flush: (force) => save(force),
    dispose: () => {
      unsubscribe()
      document.removeEventListener('visibilitychange', handleHidden)
      window.removeEventListener('beforeunload', handleBeforeUnload)
      window.removeEventListener('pagehide', handlePageHide)
      if (timer) clearTimeout(timer)
      timer = null
    },
  }
}

