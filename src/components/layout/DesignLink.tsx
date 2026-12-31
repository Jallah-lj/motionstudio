import { useState } from 'react'
import { designLink } from '../../services/design-link'
import { getPublicOrigin } from '../../services/desktop'
import { useProjectStore } from '../../stores/project-store'
import { Icons } from '../icons'
import styles from './ExportDialog.module.css'

export function DesignLink() {
  const design = designLink(useProjectStore(state => state.project.design))
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle')
  if (!design) return null
  const url = getPublicOrigin() + design.path
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setStatus('copied')
    } catch {
      setStatus('manual')
    }
  }
  return (
    <div className={styles.design} data-testid="design-link">
      <a href={url} target="_blank" rel="noopener noreferrer">{design.name} <Icons.Link /></a>
      <button type="button" onClick={() => void copy()}>{status === 'copied' ? 'Copied' : 'Copy ' + design.kind + ' link'}</button>
      <small>Share the original {design.kind} separately. Your files and edits stay out of this link.</small>
      {status === 'manual' && <input aria-label="Link to original design" readOnly value={url} onFocus={event => event.target.select()} />}
    </div>
  )
}
