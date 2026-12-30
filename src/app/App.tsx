import { useEffect, useState } from 'react'
import { createSyncedRepository, disposeCloud, initializeCloud } from '../services/cloud/cloud-session'
import { SyncBaseStore } from '../services/persistence/sync-base-store'
import { openLocalRepository } from '../services/persistence/open-repository'
import { disposeProjectSession, initializeProjectSession } from '../services/project-session'
import { startFromTemplate } from '../services/start-from-template'
import type { Project } from '../engine/types'
import { loadFonts } from '../services/bundled-fonts'
import { useEditorStore } from '../stores/editor-store'
import { useProjectStore } from '../stores/project-store'
import { HelpCenter } from './HelpCenter'
import { EditorPage } from './EditorPage'
import { NotFoundPage } from './NotFoundPage'
import { matchRoute } from './routes'
import { SharePage } from './SharePage'

const CLOUD_BOOT_TIMEOUT_MS = 4000
const FONTS_TIMEOUT_MS = 1500

/** Resolves when `promise` settles or after `ms`, whichever is first; never rejects. */
function withTimeout(promise: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    promise
      .catch((error: unknown) => console.error('A step of the startup failed', error))
      .finally(() => {
        clearTimeout(timer)
        resolve()
      })
  })
}

function readLocalStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** Picks the screen for the current URL. The share viewer never boots the editor or touches local projects. */
export function App() {
  const [route] = useState(() => matchRoute(window.location.pathname))
  const [template, setTemplate] = useState<Project | null>(null)
  const use = (project: Project) => {
    // The address changes too, so that reloading opens the visitor's copy instead of the link.
    window.history.replaceState(null, '', '/')
    setTemplate(project)
  }
  if (template) return <EditorApp template={template} />
  if (route.id === 'help') return <HelpCenter standalone />
  if (route.id === 'share') return <SharePage shareId={route.shareId} onUse={use} />
  if (route.id === 'not-found') return <NotFoundPage />
  return <EditorApp />
}

/** Boots persistence (restore last project + autosave), then renders the editor, with a copy of `template` if there is one. */
function EditorApp({ template }: { template?: Project }) {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let active = true
    const boot = async () => {
      // Learn the signed-in user first (bounded wait) so the last project can come from the cloud.
      const [local] = await Promise.all([openLocalRepository(), withTimeout(initializeCloud(), CLOUD_BOOT_TIMEOUT_MS)])
      if (!active) return
      const { notify, setWelcomeOpen } = useEditorStore.getState()
      if (!local) return notify('error', 'Browser storage is unavailable. Changes will not be saved.')
      if (local.limited) notify('info', 'This browser limits storage to about 5 MB. Projects with several images may not fit.')
      const outcome = await initializeProjectSession(createSyncedRepository(local.repository, new SyncBaseStore(readLocalStorage())))
      // The restored project is measured with its own fonts from the start.
      await withTimeout(loadFonts(useProjectStore.getState().project), FONTS_TIMEOUT_MS)
      if (template && active && outcome !== 'cancelled') return startFromTemplate(template)
      // First visit: offer templates instead of an empty canvas.
      if (outcome === 'created') setWelcomeOpen(true)
    }
    boot()
      .catch((error: unknown) => console.error('Startup failed', error))
      .finally(() => {
        if (active) setReady(true)
      })
    return () => {
      active = false
      disposeProjectSession()
      disposeCloud()
    }
  }, [template])

  // The launch screen in index.html stays visible while the root is empty.
  return ready ? <EditorPage /> : null
}
