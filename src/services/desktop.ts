import type { DesktopBridge } from '../../desktop/src/bridge'

declare global {
  interface Window {
    /** Present only inside the Windows app (desktop/src/preload.cts). */
    motionstudioDesktop?: DesktopBridge
  }
}

const WEBSITE = 'https://motionstudioapp.com'

export function getDesktop(): DesktopBridge | null {
  return window.motionstudioDesktop ?? null
}

/** Use one public origin for desktop, web and preview builds. Keep local development self-contained. */
export function getPublicOrigin(): string {
  return import.meta.env.DEV && !getDesktop() ? window.location.origin : WEBSITE
}

/** Published installer. Update after each GitHub release (the version in desktop/package.json). */
const RELEASED_VERSION = '0.14.0'

export const WINDOWS_INSTALLER = {
  version: RELEASED_VERSION,
  url: `https://github.com/Jallah-lj/motionstudio/releases/download/v${RELEASED_VERSION}/MotionStudio-Setup-${RELEASED_VERSION}.exe`,
} as const

/** The Store installs without a warning and keeps the app up to date, so it is offered first. */
export const MICROSOFT_STORE_URL = 'https://apps.microsoft.com/detail/9NJTSCNNXT70'

/** The app is only offered where it can run, and not inside the app itself. */
export function canInstallDesktopApp(): boolean {
  return !getDesktop() && navigator.userAgent.includes('Windows NT')
}
