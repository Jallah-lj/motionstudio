import { useEffect, useRef, useState } from 'react'
import { signOut, syncNow } from '../../services/cloud/cloud-session'
import { useAuthStore } from '../../stores/auth-store'
import { formatClockTime } from '../../utils/format'
import { Icons } from '../icons'
import styles from './TopBar.module.css'

const SYNC_LABELS = {
  idle: 'Not synced yet',
  syncing: 'Syncing…',
  synced: 'Synced to cloud',
  error: 'Sync failed',
} as const

/** Top-bar account control: "Sign in" when signed out, account + sync status when signed in. */
export function AccountMenu() {
  const status = useAuthStore((state) => state.status)
  const user = useAuthStore((state) => state.user)
  const syncStatus = useAuthStore((state) => state.syncStatus)
  const syncError = useAuthStore((state) => state.syncError)
  const lastSyncedAt = useAuthStore((state) => state.lastSyncedAt)
  const openAuthDialog = useAuthStore((state) => state.openAuthDialog)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKey)
    return () => {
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
      <button type="button" className={styles.textButton} onClick={openAuthDialog} data-testid="sign-in" title="Sign in to save projects to the cloud">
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
        <div className={styles.menu} role="menu">
          <div className={styles.menuSection}>Signed in as</div>
          <div className={styles.accountEmail} data-testid="account-email">
            {label}
          </div>
          <div className={styles.syncLine} data-sync={syncStatus} data-testid="sync-status">
            <Icons.Cloud />
            <span>
              {SYNC_LABELS[syncStatus]}
              {syncStatus === 'synced' && lastSyncedAt ? ` · ${formatClockTime(lastSyncedAt)}` : ''}
            </span>
          </div>
          {syncStatus === 'error' && syncError && <div className={styles.syncError}>{syncError}</div>}
          <div className={styles.menuSeparator} />
          <button type="button" role="menuitem" className={styles.menuItem} onClick={() => void syncNow()}>
            Sync now
          </button>
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={() => {
              setOpen(false)
              void signOut()
            }}
            data-testid="sign-out"
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  )
}
