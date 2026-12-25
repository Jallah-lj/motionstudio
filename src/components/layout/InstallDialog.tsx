import { useState } from 'react'
import type { ReactNode } from 'react'
import { getPublicOrigin } from '../../services/desktop'
import { installApp, useInstallWay } from '../../services/install-app'
import type { InstallWay } from '../../services/install-app'
import { Icons } from '../icons'
import { Modal } from '../ui/Modal'
import { InstallPicture } from './InstallPictures'
import { useEditorStore } from '../../stores/editor-store'
import styles from './InstallDialog.module.css'

/** Offers the home screen app, where it can be had and isn't there yet. */
export function InstallOffer() {
  if (!useInstallWay()) return null
  return (
    <button
      type="button"
      className={styles.offer}
      onClick={() => void installApp()}
      data-testid="install-offer"
    >
      <img src="/favicon.svg" alt="" width={36} height={36} />
      <span>
        <strong>Get the app</strong>
        <small>Free, on your home screen. Opens without internet.</small>
      </span>
      <b className={styles.install}>Install</b>
    </button>
  )
}

const DISMISSED_KEY = 'motionstudio:install-dismissed'

const wasDismissed = () => {
  try {
    return localStorage.getItem(DISMISSED_KEY) !== null
  } catch {
    return false
  }
}

/** A slim bar under the top bar, for people who never see the start screen again. Closing it is remembered. */
export function InstallBanner() {
  const way = useInstallWay()
  const starting = useEditorStore((state) => state.welcomeOpen)
  const [dismissed, setDismissed] = useState(wasDismissed)
  if (!way || starting || dismissed) return null
  const dismiss = () => {
    setDismissed(true)
    try {
      localStorage.setItem(DISMISSED_KEY, '1')
    } catch {
      // Storage is blocked: it stays closed until the next visit.
    }
  }
  return (
    <aside className={styles.banner} aria-label="Get the app" data-testid="install-banner">
      <img src="/favicon.svg" alt="" width={30} height={30} />
      <span>Get MotionStudio on your home screen</span>
      <button type="button" className={styles.install} onClick={() => void installApp()} data-testid="install-banner-button">
        Install
      </button>
      <button type="button" className={styles.dismiss} onClick={dismiss} aria-label="Not now" data-testid="install-banner-close">
        <Icons.Close />
      </button>
    </aside>
  )
}

const STEPS: Record<Exclude<InstallWay, 'prompt'>, ReactNode[]> = {
  iphone: [
    <>
      Tap <b>Share</b> <Icons.Share /> in your browser. If you don’t see it, tap <b>•••</b> first.
    </>,
    <>
      Scroll down and choose <b>Add to Home Screen</b>.
    </>,
    <>
      Tap <b>Add</b>. MotionStudio is now next to your other apps.
    </>,
  ],
  android: [
    <>
      Open your browser’s menu, usually <b>⋮</b> at the top.
    </>,
    <>
      Choose <b>Install app</b> or <b>Add to Home screen</b>.
    </>,
    <>
      Tap <b>Install</b> or <b>Add</b>. MotionStudio is now next to your other apps.
    </>,
  ],
  'other-browser': [
    <>
      You’re inside another app’s browser, which can’t add apps. Open its menu, <b>•••</b> or <b>⋮</b>.
    </>,
    <>
      Choose <b>Open in browser</b>, <b>Open in Safari</b> or <b>Open in Chrome</b>. Or copy the link and paste it there.
    </>,
    <>
      Tap <b>Install</b> there.
    </>,
  ],
}

export function InstallDialog({ onClose }: { onClose: () => void }) {
  const way = useInstallWay()
  const [copied, setCopied] = useState<boolean | null>(null)
  const link = getPublicOrigin()
  const copy = () =>
    navigator.clipboard.writeText(link).then(
      () => setCopied(true),
      () => setCopied(false),
    )
  // The browser can offer to install at any moment, also while the steps are open.
  if (way === null || way === 'prompt') {
    return (
      <Modal title="Get the app" onClose={onClose} testId="install-dialog">
        <p className={styles.lead}>{way ? 'Free, on your home screen. Opens without internet.' : 'MotionStudio is installed. Open it from your home screen.'}</p>
        <button
          type="button"
          className={styles.copy}
          onClick={() => {
            onClose()
            if (way) void installApp()
          }}
          data-testid="install-now"
        >
          {way ? 'Install' : 'Done'}
        </button>
      </Modal>
    )
  }
  return (
    <Modal title="Get the app" onClose={onClose} testId="install-dialog">
      <ol className={styles.steps}>
        {STEPS[way].map((step, index) => (
          <li key={index}>
            <InstallPicture way={way} step={index} />
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <p className={styles.note}>These are drawings. Your phone may look a little different.</p>
      {way === 'other-browser' && (
        <button type="button" className={styles.copy} onClick={() => void copy()} data-testid="install-copy">
          {copied ? 'Copied' : 'Copy link'}
        </button>
      )}
      {copied === false && <p className={styles.note}>Copying isn’t allowed here. The address is {link}</p>}
      {way !== 'android' && <p className={styles.note}>The app keeps its own projects. To see projects you made here, sign in on both.</p>}
    </Modal>
  )
}
