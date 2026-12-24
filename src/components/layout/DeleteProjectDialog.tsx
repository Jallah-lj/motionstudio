import { useState } from 'react'
import type { SummaryWithLocation } from '../../services/persistence/synced-repository'
import { deleteProject } from '../../services/project-session'
import { useAuthStore } from '../../stores/auth-store'
import { useEditorStore } from '../../stores/editor-store'
import { Modal } from '../ui/Modal'
import styles from './Dialogs.module.css'

/** Confirms and performs permanent deletion of one project. */
export function DeleteProjectDialog({ project, onClose }: { project: SummaryWithLocation; onClose: (deleted: boolean) => void }) {
  const signedIn = useAuthStore((state) => state.status === 'signed-in')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const confirm = async () => {
    setBusy(true)
    setError(null)
    const result = await deleteProject(project.id)
    setBusy(false)
    if (!result.ok) return setError(result.error)
    useEditorStore.getState().notify('info', `Deleted “${project.name}”.`)
    onClose(true)
  }

  return (
    <Modal title="Delete project?" onClose={() => onClose(false)} testId="delete-project-dialog" locked={busy}>
      <p className={styles.lead}>
        “{project.name}” will be permanently deleted from this browser
        {signedIn ? ' and your cloud account, and its share link will stop working' : ''}. This can’t be undone.
      </p>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={() => onClose(false)} disabled={busy}>
          Cancel
        </button>
        <button type="button" className={styles.dangerSolid} onClick={() => void confirm()} disabled={busy} data-testid="confirm-delete-project">
          {busy ? 'Deleting…' : 'Delete project'}
        </button>
      </div>
    </Modal>
  )
}
