import { app } from 'electron'
import electronUpdater from 'electron-updater'

const { autoUpdater } = electronUpdater
/** Copies from the Microsoft Store are updated by the Store, and may not update themselves. */
export const FROM_STORE = process.windowsStore === true
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000

export type CheckResult = { status: 'latest' } | { status: 'downloading' | 'ready'; version: string } | { status: 'unavailable' }

/**
 * Downloads new versions in the background from the address built into the
 * installer (the project's GitHub releases). Every download must match the
 * SHA-512 checksum published with the release. A finished update is installed
 * only when the user asks for it; until then it is kept and offered again.
 */
export class Updates {
  private ready: string | null = null

  /** Starts checking. Does nothing when run from source, where there is nothing to update, or from the Store. */
  start(onReady: () => void): void {
    if (!app.isPackaged || FROM_STORE) return
    autoUpdater.logger = null
    // Installing takes up to a minute. Doing it unasked after closing could close the app again on someone reopening it.
    autoUpdater.autoInstallOnAppQuit = false
    // Failures (offline, GitHub unreachable) are retried at the next check.
    autoUpdater.on('error', (error) => console.warn('Update failed', error.message))
    autoUpdater.on('update-downloaded', ({ version }) => {
      this.ready = version
      onReady()
    })
    void this.check()
    setInterval(() => void this.check(), CHECK_INTERVAL_MS)
  }

  /** Version waiting to be installed, if any. */
  readyVersion(): string | null {
    return this.ready
  }

  async check(): Promise<CheckResult> {
    if (this.ready) return { status: 'ready', version: this.ready }
    if (!app.isPackaged || FROM_STORE) return { status: 'unavailable' }
    try {
      const result = await autoUpdater.checkForUpdates()
      if (!result?.isUpdateAvailable) return { status: 'latest' }
      result.downloadPromise?.catch(() => undefined)
      return { status: 'downloading', version: result.updateInfo.version }
    } catch {
      return { status: 'unavailable' }
    }
  }

  /** Quits, installs without asking questions and opens the new version. Save everything first. */
  install(): void {
    if (this.ready) autoUpdater.quitAndInstall(true, true)
  }
}
