import { useState } from 'react'
import type { FormEvent } from 'react'
import { deleteAccount } from '../../services/cloud/cloud-session'
import type { CloudUser } from '../../services/cloud/cloud-backend'
import { useEditorStore } from '../../stores/editor-store'
import { Modal } from '../ui/Modal'
import styles from './Dialogs.module.css'

/** Confirms identity, then permanently deletes the account and its cloud data. */
export function DeleteAccountDialog({ user, onClose }: { user: CloudUser; onClose: () => void }) {
  const [password, setPassword] = useState('')
  const [understood, setUnderstood] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = understood && (!user.hasPassword || password.length > 0)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setError(null)
    const failure = await deleteAccount(user.hasPassword ? password : undefined)
    setBusy(false)
    if (failure) return setError(failure)
    useEditorStore.getState().notify('info', 'Your account and cloud data were deleted. Projects in this browser are still here.')
    onClose()
  }

  return (
    <Modal title="Delete account?" onClose={onClose} testId="delete-account-dialog" locked={busy}>
      <form onSubmit={(event) => void submit(event)}>
        <p className={styles.lead}>
          This permanently deletes the account <strong>{user.email}</strong>, every project in its cloud storage and all its share links. Projects saved in
          this browser stay here, but cloud-only projects are gone for good.
        </p>
        <label className={styles.check}>
          <input type="checkbox" checked={understood} onChange={(event) => setUnderstood(event.target.checked)} data-testid="delete-account-understood" />
          I understand this can’t be undone
        </label>
        {user.hasPassword ? (
          <label className={styles.stacked}>
            Your password
            <input
              className={styles.input}
              type="password"
              autoComplete="current-password"
              value={password}
              maxLength={128}
              onChange={(event) => setPassword(event.target.value)}
              data-testid="delete-account-password"
            />
          </label>
        ) : (
          <p className={styles.summary}>Google will ask you to confirm it’s you.</p>
        )}
        {error && (
          <div className={styles.error} role="alert" data-testid="delete-account-error">
            {error}
          </div>
        )}
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={styles.dangerSolid} disabled={!ready || busy} data-testid="confirm-delete-account">
            {busy ? 'Deleting…' : 'Delete account'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
