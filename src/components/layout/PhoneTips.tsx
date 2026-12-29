import { useEffect, useState } from 'react'
import { isPhotoSlot } from '../../engine/picture-frames'
import { usePhoneLayout } from '../../hooks/usePhoneLayout'
import { useEditorStore } from '../../stores/editor-store'
import { selectLayers, useProjectStore } from '../../stores/project-store'
import { InstallBanner } from './InstallDialog'
import styles from './PhoneTips.module.css'

const SEEN_KEY = 'motionstudio:phone-tips-seen'

const wereSeen = () => {
  try {
    return localStorage.getItem(SEEN_KEY) !== null
  } catch {
    return false
  }
}

/** `target` names the button that gets a gold ring; the styles of that button look for it. */
const TIPS = [
  { target: 'photos', text: 'Tap Photos to add your pictures and videos.' },
  { target: 'text', text: 'Tap Text to add words. Double-tap words to change them.' },
  { target: 'export', text: "Tap Export when you're done, to save your video." },
] as const

/** The strip under the top bar: first-time tips on phones, afterwards the offer to install the app. */
export function TopNotice() {
  const phone = usePhoneLayout()
  const starting = useEditorStore((state) => state.welcomeOpen)
  const previewing = useEditorStore((state) => state.isPreviewing)
  const [seen, setSeen] = useState(wereSeen)
  if (!phone || seen) return <InstallBanner />
  if (starting || previewing) return null
  const finish = () => {
    setSeen(true)
    try {
      localStorage.setItem(SEEN_KEY, '1')
    } catch {
      // Storage is blocked: they come back on the next visit.
    }
  }
  return <PhoneTips onFinish={finish} />
}

function PhoneTips({ onFinish }: { onFinish: () => void }) {
  const [reached, setIndex] = useState(0)
  // What has been done already needs no tip.
  const hasMedia = useProjectStore((state) => {
    const layers = selectLayers(state)
    return layers.some(({ type }) => type === 'image' || type === 'video') && !layers.some(isPhotoSlot)
  })
  const hasText = useProjectStore((state) => selectLayers(state).some(({ type }) => type === 'text'))
  const index = Math.max(reached, hasMedia ? (hasText ? 2 : 1) : 0)
  const { target, text } = TIPS[index]
  const last = index === TIPS.length - 1
  useEffect(() => {
    document.documentElement.dataset.tip = target
    return () => {
      delete document.documentElement.dataset.tip
    }
  }, [target])
  return (
    <aside className={styles.tips} aria-label="Tips" data-testid="phone-tips">
      <p aria-live="polite">
        <small>
          Tip {index + 1} of {TIPS.length}
        </small>
        {text}
      </p>
      {!last && (
        <button type="button" className={styles.skip} onClick={onFinish} data-testid="tips-skip">
          Skip
        </button>
      )}
      <button type="button" className={styles.next} onClick={() => (last ? onFinish() : setIndex(index + 1))} data-testid="tips-next">
        {last ? 'Got it' : 'Next'}
      </button>
    </aside>
  )
}
