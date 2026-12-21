import { useEffect, useState } from 'react'
import { findCurrentShare, publishCurrentShare, revokeShare, shareUrl } from '../../services/cloud/cloud-session'
import { saveNow } from '../../services/project-session'
import { useAuthStore } from '../../stores/auth-store'
import { useEditorStore } from '../../stores/editor-store'
import { Modal } from '../ui/Modal'
import styles from './Dialogs.module.css'

type State =
  | { kind: 'checking' }
  | { kind: 'none' }
  | { kind: 'shared'; shareId: string; updatedAt: string }
  | { kind: 'error'; message: string }

/** Create, copy, refresh or revoke the read-only link for the open project. */
export function ShareDialog({ onClose }: { onClose: () => void }) {
  const status = useAuthStore((state) => state.status)
  const openAuthDialog = useAuthStore((state) => state.openAuthDialog)
  const notify = useEditorStore((state) => state.notify)
  const signedIn = status === 'signed-in'
  const [state, setState] = useState<State>({ kind: 'checking' })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!signedIn) return
    let active = true
    findCurrentShare().then((result) => {
      if (!active) return
      if (!result.ok) setState({ kind: 'error', message: result.error })
      else setState(result.value ? { kind: 'shared', shareId: result.value.id, updatedAt: result.value.updatedAt } : { kind: 'none' })
    })
    return () => {
      active = false
    }
  }, [signedIn])

  if (status === 'disabled') {
    return (
      <Modal title="Share animation" onClose={onClose} testId="share-dialog">
        <p className={styles.lead}>Sharing needs cloud accounts, which are not configured in this build.</p>
      </Modal>
    )
  }

  if (!signedIn) {
    return (
      <Modal title="Share animation" onClose={onClose} testId="share-dialog">
        <p className={styles.lead}>Sign in to create a view-only link that anyone can open in their browser, no account needed.</p>
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={() => {
              onClose()
              openAuthDialog()
            }}
            data-testid="share-sign-in"
          >
            Sign in
          </button>
        </div>
      </Modal>
    )
  }

  const publish = async (existing?: string) => {
    setBusy(true)
    await saveNow()
    const result = await publishCurrentShare(existing)
    setBusy(false)
    if (!result.ok) return setState({ kind: 'error', message: result.error })
    setState({ kind: 'shared', shareId: result.value, updatedAt: new Date().toISOString() })
    notify('success', existing ? 'Share link updated to the current version.' : 'Share link created.')
  }

  const revoke = async (shareId: string) => {
    if (!window.confirm('Stop sharing? The link will stop working for everyone.')) return
    setBusy(true)
    const result = await revokeShare(shareId)
    setBusy(false)
    if (!result.ok) return setState({ kind: 'error', message: result.error })
    setState({ kind: 'none' })
    notify('info', 'Share link revoked.')
  }

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      notify('success', 'Link copied.')
    } catch {
      notify('error', 'Could not copy automatically. Select the link and copy it.')
    }
  }

  return (
    <Modal title="Share animation" onClose={onClose} testId="share-dialog">
      <p className={styles.lead}>
        Anyone with the link can watch this animation in their browser. They can’t edit it or see your other projects. Later edits are not shared until you
        update the link.
      </p>
      {state.kind === 'checking' && <div className={styles.status}>Checking for an existing link…</div>}
      {state.kind === 'error' && (
        <div className={styles.error} role="alert" data-testid="share-dialog-error">
          {state.message}
        </div>
      )}
      {state.kind === 'shared' && (
        <>
          <div className={styles.linkRow}>
            <input className={styles.input} readOnly value={shareUrl(state.shareId)} onFocus={(event) => event.target.select()} aria-label="Share link" data-testid="share-link" />
            <button type="button" className={styles.secondary} onClick={() => void copy(shareUrl(state.shareId))}>
              Copy
            </button>
          </div>
          <div className={styles.summary}>Shared version from {new Date(state.updatedAt).toLocaleString()}</div>
        </>
      )}
      <div className={styles.actions}>
        {state.kind === 'shared' ? (
          <>
            <button type="button" className={styles.danger} onClick={() => void revoke(state.shareId)} disabled={busy} data-testid="share-revoke">
              Stop sharing
            </button>
            <button type="button" className={styles.primary} onClick={() => void publish(state.shareId)} disabled={busy} data-testid="share-update">
              {busy ? 'Working…' : 'Update to current version'}
            </button>
          </>
        ) : (
          <>
            <button type="button" className={styles.secondary} onClick={onClose}>
              Close
            </button>
            <button type="button" className={styles.primary} onClick={() => void publish()} disabled={busy || state.kind === 'checking'} data-testid="share-create">
              {busy ? 'Creating…' : 'Create link'}
            </button>
          </>
        )}
      </div>
    </Modal>
  )
}
