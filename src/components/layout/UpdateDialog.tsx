import { useState } from 'react'
import { getDesktop } from '../../services/desktop'
import { Modal } from '../ui/Modal'
import styles from './Dialogs.module.css'

/** Explains what happens before the desktop app restarts into a downloaded update. */
export function UpdateDialog({ version, onClose }: { version: string; onClose: () => void }) {
  const [restarting, setRestarting] = useState(false)

  const restart = () => {
    setRestarting(true)
    getDesktop()?.restartToUpdate()
  }

  return (
    <Modal title={`Update to MotionStudio ${version}`} onClose={onClose} testId="update-dialog" locked={restarting}>
      <p className={styles.lead}>Your work is saved first. The app then closes and reopens by itself, which can take a minute. Please don’t open it yourself in the meantime.</p>
      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={onClose} disabled={restarting}>
          Later
        </button>
        <button type="button" className={styles.primary} onClick={restart} disabled={restarting} data-testid="confirm-update">
          {restarting ? 'Restarting…' : 'Restart now'}
        </button>
      </div>
    </Modal>
  )
}
