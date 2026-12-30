import { useState } from 'react'
import { sendReport } from '../../services/cloud/cloud-session'
import { composeMessage, createReport, DETAIL_LIMITS, latestError, missingDetails, PROBLEM_CATEGORIES } from '../../services/problem-report'
import type { ProblemDetails } from '../../services/problem-report'
import { useEditorStore } from '../../stores/editor-store'
import { Modal } from '../ui/Modal'
import styles from './Dialogs.module.css'

/** Lets anyone tell the makers what went wrong, without an account. */
export function ReportDialog({ onClose, onSent }: { onClose: () => void; onSent?: () => void }) {
  const notify = useEditorStore((state) => state.notify)
  const [details, setDetails] = useState<ProblemDetails>({ category: '', what: '', steps: '', more: '' })
  const [checked, setChecked] = useState(false)
  const [includeError, setIncludeError] = useState(true)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const error = latestError()
  const report = createReport(composeMessage(details), includeError)
  const missing = missingDetails(details, report.error !== '')
  const change = (part: Partial<ProblemDetails>) => setDetails((before) => ({ ...before, ...part }))
  const started = details.what.trim() !== '' || report.error !== ''

  const send = async () => {
    setChecked(true)
    const first = missing.category ? 'report-category' : missing.what ? 'report-what' : null
    if (first) return document.getElementById(first)?.focus()
    if (!navigator.onLine) return setFailure('You’re offline. Reconnect and try again. Your message is still here.')
    setBusy(true)
    setFailure(null)
    const problem = await sendReport(report)
    setBusy(false)
    if (problem) return setFailure(problem)
    if (onSent) onSent()
    else notify('success', 'Thank you. Your report was sent.')
    onClose()
  }

  return (
    <Modal title="Report a problem" onClose={onClose} testId="report-dialog" locked={busy}>
      <label className={styles.stacked}>
        What is it about?
        <select
          id="report-category"
          className={styles.select}
          disabled={busy}
          value={details.category}
          aria-invalid={(checked && !!missing.category) || undefined}
          aria-describedby={checked && missing.category ? 'report-category-hint' : undefined}
          onChange={(event) => change({ category: event.target.value as ProblemDetails['category'] })}
          data-testid="report-category"
        >
          <option value="" disabled>Choose one</option>
          {PROBLEM_CATEGORIES.map((name) => <option key={name}>{name}</option>)}
        </select>
        {checked && missing.category && <span id="report-category-hint" className={styles.invalid}>{missing.category}</span>}
      </label>
      <label className={styles.stacked}>
        What went wrong?
        <textarea
          id="report-what"
          className={`${styles.input} ${styles.textArea}`}
          data-initial-focus
          rows={3}
          disabled={busy}
          maxLength={DETAIL_LIMITS.what}
          value={details.what}
          placeholder="I tapped Export and nothing happened."
          aria-invalid={(checked && !!missing.what) || undefined}
          aria-describedby={checked && missing.what ? 'report-what-hint' : undefined}
          onChange={(event) => change({ what: event.target.value })}
          data-testid="report-message"
        />
        {checked && missing.what && <span id="report-what-hint" className={styles.invalid}>{missing.what}</span>}
      </label>
      <label className={styles.stacked}>
        <span>What did you do just before? <em>Optional</em></span>
        <textarea className={`${styles.input} ${styles.textArea}`} rows={2} disabled={busy} maxLength={DETAIL_LIMITS.steps} value={details.steps} placeholder={'1. Opened a template\n2. Added two photos'} onChange={(event) => change({ steps: event.target.value })} data-testid="report-steps" />
      </label>
      <label className={styles.stacked}>
        <span>Anything else? <em>Optional</em></span>
        <input className={styles.input} disabled={busy} maxLength={DETAIL_LIMITS.more} value={details.more} placeholder="It worked yesterday" onChange={(event) => change({ more: event.target.value })} data-testid="report-more" />
      </label>
      {error && (
        <label className={styles.check}>
          <input disabled={busy} type="checkbox" checked={includeError} onChange={(event) => setIncludeError(event.target.checked)} data-testid="report-include-error" />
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
        <button type="button" className={styles.primary} onClick={() => void send()} disabled={busy || !started} data-testid="report-send">
          {busy ? 'Sending…' : 'Send report'}
        </button>
      </div>
    </Modal>
  )
}
