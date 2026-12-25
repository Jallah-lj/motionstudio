import { useEffect } from 'react'
import { rememberError } from '../../services/problem-report'
import { useAuthStore } from '../../stores/auth-store'
import { useEditorStore } from '../../stores/editor-store'
import type { EditorNotification } from '../../stores/editor-store'
import { Icons } from '../icons'
import styles from './Notifications.module.css'

const AUTO_DISMISS_MS = 6000

function Toast({ notification }: { notification: EditorNotification }) {
  const dismiss = useEditorStore((state) => state.dismissNotification)
  const setDialog = useEditorStore((state) => state.setProjectDialog)
  const canReport = useAuthStore((state) => state.status !== 'disabled') && notification.kind === 'error'
  useEffect(() => {
    if (notification.kind === 'error') return rememberError(notification.message)
    const timer = setTimeout(() => dismiss(notification.id), AUTO_DISMISS_MS)
    return () => clearTimeout(timer)
  }, [notification, dismiss])

  return (
    <div className={styles.toast} data-kind={notification.kind} role={notification.kind === 'error' ? 'alert' : 'status'} data-testid="notification">
      {/* Rendered as text: React escapes it, so messages can never inject markup. */}
      <span className={styles.message}>{notification.message}</span>
      {canReport && (
        <button
          type="button"
          className={styles.report}
          onClick={() => {
            dismiss(notification.id)
            setDialog('report')
          }}
          data-testid="notification-report"
        >
          Report
        </button>
      )}
      <button type="button" className={styles.close} aria-label="Dismiss" onClick={() => dismiss(notification.id)}>
        <Icons.Close />
      </button>
    </div>
  )
}

export function Notifications() {
  const notifications = useEditorStore((state) => state.notifications)
  if (notifications.length === 0) return null
  return (
    <div className={styles.stack} aria-live="polite">
      {notifications.map((notification) => (
        <Toast key={notification.id} notification={notification} />
      ))}
    </div>
  )
}
