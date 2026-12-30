import { Download, Monitor, Smartphone } from 'lucide-react'
import { canInstallDesktopApp, WINDOWS_INSTALLER } from '../../services/desktop'
import { installApp, useInstallWay } from '../../services/install-app'
import { Modal } from '../ui/Modal'
import { ThemeSwitch } from '../ui/ThemeSwitch'
import styles from './SettingsDialog.module.css'

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const installable = useInstallWay()
  const windows = canInstallDesktopApp()
  return (
    <Modal title="Settings" onClose={onClose} testId="app-settings">
      <section className={styles.section}>
        <h3>Appearance</h3>
        <p>System follows your device and changes with it. The sun or moon at the top switches at once, and your choice is remembered.</p>
        <ThemeSwitch />
      </section>
      {(installable || windows) && (
        <section className={styles.section}>
          <h3>Get MotionStudio</h3>
          {installable && <button type="button" onClick={() => void installApp()} data-testid="settings-install">
            <Smartphone size={17} /> Install on this device <Download size={16} />
          </button>}
          {windows && <a href={WINDOWS_INSTALLER.url} rel="noopener" data-testid="settings-download-windows">
            <Monitor size={17} /> Download for Windows <Download size={16} />
          </a>}
        </section>
      )}
    </Modal>
  )
}
