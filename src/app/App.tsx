import { useEffect, useState } from 'react'
import { createSyncedRepository, disposeCloud, initializeCloud } from '../services/cloud/cloud-session'
import { SyncBaseStore } from '../services/persistence/sync-base-store'
import { LocalStorageProjectRepository } from '../services/persistence/local-storage'
import { disposeProjectSession, initializeProjectSession } from '../services/project-session'
import { useEditorStore } from '../stores/editor-store'
import { EditorPage } from './EditorPage'
import { NotFoundPage } from './NotFoundPage'
import { matchRoute } from './routes'
import { SharePage } from './SharePage'
import styles from './App.module.css'

function createRepository(): LocalStorageProjectRepository | null {
  try {
    // Accessing window.localStorage throws when storage is blocked (e.g. some privacy modes).
    return new LocalStorageProjectRepository(window.localStorage)
  } catch {
    return null
  }
}

const CLOUD_BOOT_TIMEOUT_MS = 4000

/** Resolves when `promise` settles or after `ms`, whichever is first; never rejects. */
function withTimeout(promise: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    promise
      .catch((error: unknown) => console.error('Cloud startup failed', error))
      .finally(() => {
        clearTimeout(timer)
        resolve()
      })
  })
}

/** Picks the screen for the current URL. The share viewer never boots the editor or touches local projects. */
export function App() {
  const route = matchRoute(window.location.pathname)
  if (route.id === 'share') return <SharePage shareId={route.shareId} />
  if (route.id === 'not-found') return <NotFoundPage />
  return <EditorApp />
}

/** Boots persistence (restore last project + autosave), then renders the editor. */
function EditorApp() {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let active = true
    const local = createRepository()
    if (!local) useEditorStore.getState().notify('error', 'Browser storage is unavailable. Changes will not be saved.')
    // Learn the signed-in user first (bounded wait) so the last project can come from the cloud.
    const boot = withTimeout(initializeCloud(), CLOUD_BOOT_TIMEOUT_MS).then(() =>
      local ? initializeProjectSession(createSyncedRepository(local, new SyncBaseStore(window.localStorage))) : undefined,
    ).then((outcome) => {
      // First visit: offer templates instead of an empty canvas.
      if (outcome === 'created') useEditorStore.getState().setWelcomeOpen(true)
    })
    boot
      .catch((error: unknown) => console.error('Startup failed', error))
      .finally(() => {
        if (active) setReady(true)
      })
    return () => {
      active = false
      disposeProjectSession()
      disposeCloud()
    }
  }, [])

  if (!ready) {
    return (
      <div className={styles.loading} role="status">
        Loading MotionStudio…
      </div>
    )
  }
  return <EditorPage />
}
