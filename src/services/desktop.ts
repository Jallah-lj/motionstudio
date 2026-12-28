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

/** Published installer. Update after each GitHub release (the version in desktop/package.json). */
const RELEASED_VERSION = '0.10.0'

export const WINDOWS_INSTALLER = {
  version: RELEASED_VERSION,
  url: `https://github.com/Jallah-lj/motionstudio/releases/download/v${RELEASED_VERSION}/MotionStudio-Setup-${RELEASED_VERSION}.exe`,
} as const

/** The installer is only offered where it can run, and not inside the app itself. */
export function canInstallDesktopApp(): boolean {
  return !getDesktop() && navigator.userAgent.includes('Windows NT')
}
