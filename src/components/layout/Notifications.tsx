import { useEffect } from 'react'
import { saveNow } from '../../services/project-session'
import { rememberError } from '../../services/problem-report'
import { useAuthStore } from '../../stores/auth-store'
import { useEditorStore } from '../../stores/editor-store'
import type { EditorNotification } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { Icons } from '../icons'
import styles from './Notifications.module.css'

/** Long enough to read: a moment to notice it, then about three words a second. */
const readingTime = (message: string) => Math.min(7000, 1800 + message.split(' ').length * 320)

const MARKS = { info: null, success: Icons.Check, error: Icons.Alert }

function Toast({ notification }: { notification: EditorNotification }) {
  const dismiss = useEditorStore((state) => state.dismissNotification)
  const setDialog = useEditorStore((state) => state.setProjectDialog)
  const canReport = useAuthStore((state) => state.status !== 'disabled') && notification.kind === 'error'
  useEffect(() => {
    if (notification.kind === 'error') return rememberError(notification.message)
    const timer = setTimeout(() => dismiss(notification.id), readingTime(notification.message))
    return () => clearTimeout(timer)
  }, [notification, dismiss])

  const Mark = MARKS[notification.kind]

  return (
    <div className={styles.toast} data-kind={notification.kind} role={notification.kind === 'error' ? 'alert' : 'status'} data-testid="notification">
      {Mark && <Mark size={18} />}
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

/** Stays until the project is saved: closing the app before that would lose work. */
function SaveWarning() {
  const error = useProjectStore((state) => state.saveError)
  const saving = useProjectStore((state) => state.saveStatus === 'saving')
  if (!error) return null
  return (
    <div className={`${styles.toast} ${styles.lasting}`} data-kind="error" role="alert" data-testid="save-warning">
      <Icons.Alert size={18} />
      <span className={styles.message}>
        <b>Your changes aren’t saved.</b> {error}
      </span>
      <button type="button" className={styles.report} disabled={saving} onClick={() => void saveNow()} data-testid="save-retry">
        {saving ? 'Saving…' : 'Try again'}
      </button>
    </div>
  )
}

export function Notifications() {
  const notifications = useEditorStore((state) => state.notifications)
  // One at a time, so they never pile up over the picture. Errors wait to be read, so they come first.
  const shown = notifications.findLast(({ kind }) => kind === 'error') ?? notifications.at(-1)
  return (
    <div className={styles.place} aria-live="polite">
      <SaveWarning />
      {shown && <Toast key={shown.id} notification={shown} />}
    </div>
  )
}
