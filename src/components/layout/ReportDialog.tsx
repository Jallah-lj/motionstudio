import { useState } from 'react'
import { sendReport } from '../../services/cloud/cloud-session'
import { createReport, latestError, REPORT_LIMITS } from '../../services/problem-report'
import { useEditorStore } from '../../stores/editor-store'
import { Modal } from '../ui/Modal'
import styles from './Dialogs.module.css'

/** Lets anyone tell the makers what went wrong, without an account. */
export function ReportDialog({ onClose }: { onClose: () => void }) {
  const notify = useEditorStore((state) => state.notify)
  const [message, setMessage] = useState('')
  const [includeError, setIncludeError] = useState(true)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const error = latestError()
  const report = createReport(message, includeError)

  const send = async () => {
    setBusy(true)
    setFailure(null)
    const problem = await sendReport(report)
    setBusy(false)
    if (problem) return setFailure(problem)
    notify('success', 'Thank you. Your report was sent.')
    onClose()
  }

  return (
    <Modal title="Report a problem" onClose={onClose} testId="report-dialog" locked={busy}>
      <label className={styles.stacked}>
        What went wrong?
        <textarea
          className={`${styles.input} ${styles.textArea}`}
          rows={4}
          maxLength={REPORT_LIMITS.message}
          value={message}
          placeholder="For example: I tapped Export and nothing happened."
          onChange={(event) => setMessage(event.target.value)}
          data-testid="report-message"
        />
      </label>
      {error && (
        <label className={styles.check}>
          <input type="checkbox" checked={includeError} onChange={(event) => setIncludeError(event.target.checked)} data-testid="report-include-error" />
          Add the last error message
        </label>
      )}
      <div className={styles.sent} data-testid="report-contents">
        <strong>Sent with your words</strong>
        <ul>
          {report.error && <li>Error: {report.error}</li>}
          <li>Device: {report.device}</li>
          <li>
            Window: {report.screen}, app version {report.version}
          </li>
        </ul>
        <p>Your photos, videos, project and email address are not sent. Please don’t write passwords or private details.</p>
      </div>
      {failure && (
        <div className={styles.error} role="alert" data-testid="report-failure">
          {failure}
        </div>
      )}
      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="button" className={styles.primary} onClick={() => void send()} disabled={busy || (!report.message && !report.error)} data-testid="report-send">
          {busy ? 'Sending…' : 'Send report'}
        </button>
      </div>
    </Modal>
  )
}
