import type { DesktopBridge } from '../../desktop/src/bridge'

declare global {
  interface Window {
    /** Present only inside the Windows app (desktop/src/preload.cts). */
    motionstudioDesktop?: DesktopBridge
  }
}

const WEBSITE = 'https://motionstudio-9dz.pages.dev'

export function getDesktop(): DesktopBridge | null {
  return window.motionstudioDesktop ?? null
}

/** Address other people can open: the desktop app's own origin only exists on this computer. */
export function getPublicOrigin(): string {
  return getDesktop() ? WEBSITE : window.location.origin
}
