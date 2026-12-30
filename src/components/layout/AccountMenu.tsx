import { useEffect, useRef, useState } from 'react'
import { checkVerification, resendVerification, signOut, syncNow } from '../../services/cloud/cloud-session'
import type { CloudUser } from '../../services/cloud/cloud-backend'
import { useAuthStore } from '../../stores/auth-store'
import { formatClockTime } from '../../utils/format'
import { useEditorStore } from '../../stores/editor-store'
import { Icons } from '../icons'
import { DeleteAccountDialog } from './DeleteAccountDialog'
import styles from './TopBar.module.css'

const SYNC_LABELS = {
  idle: 'Not synced yet',
  syncing: 'Syncing…',
  synced: 'Synced to cloud',
  error: 'Sync failed',
} as const

interface AccountItemsProps {
  user: CloudUser
  /** After choosing something that leaves the menu. */
  onChosen: () => void
  onDelete: () => void
}

/** Who is signed in, whether their projects are in the cloud, and what can be done about it. */
function AccountItems({ user, onChosen, onDelete }: AccountItemsProps) {
  const syncStatus = useAuthStore((state) => state.syncStatus)
  const syncError = useAuthStore((state) => state.syncError)
  const lastSyncedAt = useAuthStore((state) => state.lastSyncedAt)
  const conflict = useAuthStore((state) => state.conflict)
  const setConflictDialogOpen = useAuthStore((state) => state.setConflictDialogOpen)
  const notify = useEditorStore((state) => state.notify)

  const handleResend = async () => {
    const failure = await resendVerification()
    if (failure) notify('error', failure)
    else notify('success', `Verification email sent to ${user.email}. It may land in spam.`)
  }
  const handleCheck = async () => {
    if (await checkVerification()) notify('success', 'Email verified.')
    else notify('info', 'Not verified yet. Open the link in the email, then check again.')
  }

  return (
    <>
      <div className={styles.identity}>
        <span className={styles.avatar} aria-hidden="true">{(user.email ?? 'Account').charAt(0).toUpperCase()}</span>
        <div>
          <strong>My account</strong>
          <div className={styles.accountEmail} data-testid="account-email" title={user.email ?? undefined}>
            {user.email ?? 'Account'}
          </div>
        </div>
      </div>
      {!user.emailVerified && (
        <div className={styles.verify} data-testid="verify-email">
          Verify your email so you can always recover this account.
          <div className={styles.verifyActions}>
            <button type="button" onClick={() => void handleResend()}>
              Send email
            </button>
            <button type="button" onClick={() => void handleCheck()}>
              I’ve verified
            </button>
          </div>
        </div>
      )}
      <div className={styles.syncLine} data-sync={syncStatus} data-testid="sync-status">
        <Icons.Cloud />
        <span>
          {SYNC_LABELS[syncStatus]}
          {syncStatus === 'synced' && lastSyncedAt ? ` · ${formatClockTime(lastSyncedAt)}` : ''}
        </span>
      </div>
      {syncStatus === 'error' && syncError && <div className={styles.syncError}>{syncError}</div>}
      <div className={styles.menuSeparator} />
      {conflict ? (
        <button
          type="button"
          role="menuitem"
          className={styles.menuItem}
          onClick={() => {
            onChosen()
            setConflictDialogOpen(true)
          }}
          data-testid="resolve-conflict"
        >
          Choose a version…
        </button>
      ) : (
        <button type="button" role="menuitem" className={styles.menuItem} onClick={() => void syncNow()}>
          <Icons.Sync /> Sync now
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        className={styles.menuItem}
        onClick={() => {
          onChosen()
          void signOut()
        }}
        data-testid="sign-out"
      >
        <Icons.SignOut /> Sign out
      </button>
      <div className={styles.menuSeparator} />
      <button
        type="button"
        role="menuitem"
        className={`${styles.menuItem} ${styles.menuItemDanger}`}
        onClick={() => {
          onChosen()
          onDelete()
        }}
        data-testid="delete-account"
      >
        <Icons.Trash /> Delete account…
      </button>
    </>
  )
}

/** Top-bar account control: "Sign in" when signed out, account + sync status when signed in. */
export function AccountMenu() {
  const status = useAuthStore((state) => state.status)
  const user = useAuthStore((state) => state.user)
  const syncStatus = useAuthStore((state) => state.syncStatus)
  const openAuthDialog = useAuthStore((state) => state.openAuthDialog)
  const [open, setOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      rootRef.current?.querySelector('button')?.focus()
    }
    const closeOnBlur = (event: FocusEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('focusin', closeOnBlur)
    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKey)
    return () => {
      window.removeEventListener('focusin', closeOnBlur)
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKey)
    }
  }, [open])

  if (status === 'disabled') return null
  if (status === 'loading') {
    return <span className={styles.accountPlaceholder} aria-label="Checking account" />
  }
  if (status === 'signed-out' || !user) {
    return (
      <button type="button" className={`${styles.textButton} ${styles.signIn}`} onClick={openAuthDialog} data-testid="sign-in" aria-label="Sign in" title="Sign in to save projects to the cloud">
        <Icons.User />
        <span className={styles.buttonLabel}>Sign in</span>
      </button>
    )
  }

  const label = user.email ?? 'Account'
  return (
    <div className={styles.menuRoot} ref={rootRef}>
      <button
        type="button"
        className={styles.accountButton}
        aria-label={`Account, ${label}, ${SYNC_LABELS[syncStatus]}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        title={`${label} · ${SYNC_LABELS[syncStatus]}`}
        data-testid="account-menu"
        data-sync={syncStatus}
      >
        <span className={styles.avatar} aria-hidden="true">
          {label.charAt(0).toUpperCase()}
        </span>
        <span className={styles.syncDot} aria-hidden="true" />
      </button>
      {open && (
        <div className={`${styles.menu} ${styles.accountMenu}`} role="menu" aria-label="Account">
          <AccountItems user={user} onChosen={() => setOpen(false)} onDelete={() => setDeleting(true)} />
        </div>
      )}
      {deleting && <DeleteAccountDialog user={user} onClose={() => setDeleting(false)} />}
    </div>
  )
}
