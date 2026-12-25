import { useState } from 'react'
import type { ReactNode } from 'react'
import { getPublicOrigin } from '../../services/desktop'
import { installApp, useInstallWay } from '../../services/install-app'
import type { InstallWay } from '../../services/install-app'
import { Icons } from '../icons'
import { Modal } from '../ui/Modal'
import styles from './InstallDialog.module.css'

/** Offers the home screen app, where it can be had and isn't there yet. */
export function InstallOffer({ onChoose }: { onChoose: () => void }) {
  if (!useInstallWay()) return null
  return (
    <button
      type="button"
      className={styles.offer}
      onClick={() => {
        onChoose()
        void installApp()
      }}
      data-testid="install-offer"
    >
      <img src="/favicon.svg" alt="" width={36} height={36} />
      <span>
        <strong>Get the app</strong>
        <small>Free, on your home screen. Opens without internet.</small>
      </span>
      <Icons.ChevronRight />
    </button>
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
      Confirm. MotionStudio is now next to your other apps.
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
      Choose <b>Get the app</b> again.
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
  return (
    <Modal title="Get the app" onClose={onClose} testId="install-dialog">
      <ol className={styles.steps}>
        {STEPS[way === null || way === 'prompt' ? 'android' : way].map((step, index) => (
          <li key={index}>
            <span>{step}</span>
          </li>
        ))}
      </ol>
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
