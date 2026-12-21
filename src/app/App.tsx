import { useEffect, useState } from 'react'
import { LocalStorageProjectRepository } from '../services/persistence/local-storage'
import { disposeProjectSession, initializeProjectSession } from '../services/project-session'
import { useEditorStore } from '../stores/editor-store'
import { EditorPage } from './EditorPage'
import { NotFoundPage } from './NotFoundPage'
import { resolveRoute } from './routes'
import styles from './App.module.css'

function createRepository(): LocalStorageProjectRepository | null {
  try {
    // Accessing window.localStorage throws when storage is blocked (e.g. some privacy modes).
    return new LocalStorageProjectRepository(window.localStorage)
  } catch {
    return null
  }
}

/** Boots persistence (restore last project + autosave), then renders the active route. */
export function App() {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let active = true
    const repository = createRepository()
    const boot = repository ? initializeProjectSession(repository) : Promise.resolve()
    if (!repository) useEditorStore.getState().notify('error', 'Browser storage is unavailable. Changes will not be saved.')
    boot
      .catch((error: unknown) => console.error('Startup failed', error))
      .finally(() => {
        if (active) setReady(true)
      })
    return () => {
      active = false
      disposeProjectSession()
    }
  }, [])

  if (!ready) {
    return (
      <div className={styles.loading} role="status">
        Loading MotionStudio…
      </div>
    )
  }
  return resolveRoute(window.location.pathname) === 'editor' ? <EditorPage /> : <NotFoundPage />
}
