import { useState } from 'react'
import { resolveConflict } from '../../services/conflict-resolution'
import type { ConflictChoice } from '../../services/conflict-resolution'
import { useAuthStore } from '../../stores/auth-store'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { Modal } from '../ui/Modal'
import styles from './Dialogs.module.css'

const CHOICES: { id: ConflictChoice; title: string; detail: string; done: string }[] = [
  { id: 'both', title: 'Keep both', detail: 'Your version here becomes a separate project. Nothing is lost.', done: 'Both versions kept. You are editing the copy from this device.' },
  { id: 'mine', title: 'Keep this version', detail: 'Replaces the version from the other device.', done: 'The cloud now has the version from this device.' },
  { id: 'theirs', title: 'Use the other version', detail: 'Discards the changes made on this device.', done: 'Opened the version from the other device.' },
]

const formatTime = (iso: string) => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? 'unknown time' : date.toLocaleString()
}

/** Asks which version to keep when the open project was also changed on another device. */
export function ConflictDialog() {
  const conflict = useAuthStore((state) => state.conflict)
  const open = useAuthStore((state) => state.conflictDialogOpen)
  const setOpen = useAuthStore((state) => state.setConflictDialogOpen)
  const notify = useEditorStore((state) => state.notify)
  const projectId = useProjectStore((state) => state.project.id)
  const localUpdatedAt = useProjectStore((state) => state.project.updatedAt)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!conflict || !open || conflict.id !== projectId) return null

  const choose = async (choice: (typeof CHOICES)[number]) => {
    setBusy(true)
    setError(null)
    const failure = await resolveConflict(choice.id)
    setBusy(false)
    if (failure) setError(failure)
    else notify('success', choice.done)
  }

  return (
    <Modal title="Changed on another device" onClose={() => setOpen(false)} testId="conflict-dialog" locked={busy}>
      <p className={styles.lead}>
        “{conflict.name}” was edited both here and on another device, so syncing is paused. Your work is still saved in this browser.
      </p>
      <dl className={styles.versions}>
        <div>
          <dt>This device</dt>
          <dd>{formatTime(localUpdatedAt)}</dd>
        </div>
        <div>
          <dt>Other device</dt>
          <dd>{formatTime(conflict.updatedAt)}</dd>
        </div>
      </dl>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      <div className={styles.choices}>
        {CHOICES.map((choice) => (
          <button key={choice.id} type="button" className={styles.choice} disabled={busy} onClick={() => void choose(choice)} data-testid={`conflict-${choice.id}`}>
            <strong>{choice.title}</strong>
            <span>{choice.detail}</span>
          </button>
        ))}
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={() => setOpen(false)} disabled={busy}>
          Decide later
        </button>
      </div>
    </Modal>
  )
}
