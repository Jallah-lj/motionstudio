import { creditLine } from '../../engine/credits'
import type { AudioCredit } from '../../engine/types'
import { useEditorStore } from '../../stores/editor-store'
import { Icons } from '../icons'
import styles from './MusicCredits.module.css'

/** Who made the music, with links. Most of these licences ask for it wherever the video is shown. */
export function MusicCredits({ credits, copyable }: { credits: AudioCredit[]; copyable?: boolean }) {
  const notify = useEditorStore((state) => state.notify)
  if (credits.length === 0) return null
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(credits.map(creditLine).join('\n'))
      notify('success', 'Music credit copied.')
    } catch {
      notify('error', 'The browser did not allow copying.')
    }
  }
  return (
    <div className={styles.credits} data-testid="music-credits">
      <Icons.Music />
      <ul>
        {credits.map((credit) => (
          <li key={`${credit.sourceUrl} ${credit.title}`}>
            <a href={credit.sourceUrl} target="_blank" rel="noopener noreferrer">
              {credit.title}
            </a>{' '}
            by {credit.artist},{' '}
            <a href={credit.licenseUrl} target="_blank" rel="noopener noreferrer">
              {credit.license}
            </a>
            {credit.license.includes('-NC') && ' (non-commercial videos only)'}
          </li>
        ))}
      </ul>
      {copyable && (
        <button type="button" onClick={() => void copy()} data-testid="copy-credits">
          <Icons.Duplicate /> Copy credit
        </button>
      )}
    </div>
  )
}
