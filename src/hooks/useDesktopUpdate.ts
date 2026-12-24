import { useEffect, useState } from 'react'
import { getDesktop } from '../services/desktop'

/** Version of the desktop app that is downloaded and waiting for a restart, if any. Always null in a browser. */
export function useDesktopUpdate(): string | null {
  const [version, setVersion] = useState<string | null>(null)
  useEffect(() => {
    const desktop = getDesktop()
    if (!desktop) return
    let active = true
    const refresh = () => {
      desktop
        .getReadyUpdate()
        .then((ready) => {
          if (active) setVersion(ready)
        })
        .catch((error: unknown) => console.warn('Could not check for a downloaded update', error))
    }
    const stop = desktop.onCommand((command) => {
      if (command === 'updateReady') refresh()
    })
    refresh()
    return () => {
      active = false
      stop()
    }
  }, [])
  return version
}
