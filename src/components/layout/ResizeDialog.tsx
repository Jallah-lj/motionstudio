import { useEffect, useRef, useState } from 'react'
import { OUTPUT_SIZES, resizeProject } from '../../engine/resize'
import type { OutputSize, PictureFit } from '../../engine/resize'
import { openCopies } from '../../services/project-session'
import { keepSubjects } from '../../services/steer-video'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { Modal } from '../ui/Modal'
import dialogStyles from './Dialogs.module.css'
import styles from './ResizeDialog.module.css'

const FITS: { id: PictureFit; label: string; hint: string }[] = [
  { id: 'fill', label: 'Fill the screen', hint: 'The sides are cut off where needed' },
  { id: 'whole', label: 'Show whole pictures', hint: 'With a blurred copy behind them' },
]

/** Makes copies of the project in other shapes, so one video can go to every platform. */
export function ResizeDialog({ onClose }: { onClose: () => void }) {
  const project = useProjectStore((state) => state.project)
  const notify = useEditorStore((state) => state.notify)
  const others = OUTPUT_SIZES.filter((size) => Math.abs(size.width / size.height - project.width / project.height) > 0.01)
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set([others[0].id]))
  const [fit, setFit] = useState<PictureFit>('fill')
  const [follow, setFollow] = useState(true)
  const [progress, setProgress] = useState<number | null>(null)
  const hasVideos = project.scenes.some(({ layers }) => layers.some(({ type }) => type === 'video'))
  const running = useRef<AbortController | null>(null)
  useEffect(() => () => running.current?.abort(), [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggle = (size: OutputSize) =>
    setChosen((current) => {
      const next = new Set(current)
      if (!next.delete(size.id)) next.add(size.id)
      return next
    })

  const make = async () => {
    setBusy(true)
    setError(null)
    try {
      const copies = others.filter(({ id }) => chosen.has(id)).map((size) => resizeProject(project, size, fit))
      if (fit === 'fill' && hasVideos && follow) {
        const controller = (running.current = new AbortController())
        for (const [index, copy] of copies.entries()) copies[index] = await keepSubjects(copy, (share) => setProgress((index + share) / copies.length), controller.signal)
        if (controller.signal.aborted) return
      }
      await openCopies(copies)
      onClose()
      notify('success', copies.length === 1 ? `Made "${copies[0].name}". The original is still in Projects.` : `Made ${copies.length} copies. Find them and the original in Projects.`)
    } catch (problem) {
      console.error('Resizing failed', problem)
      setError(problem instanceof Error ? problem.message : 'The copies could not be saved.')
      setBusy(false)
      setProgress(null)
    }
  }

  return (
    <Modal title="Make other sizes" onClose={onClose} testId="resize-dialog" locked={busy}>
      <p className={dialogStyles.lead}>Everything is placed again for the new shape, animations included. You get copies; this project stays as it is.</p>
      <div className={styles.sizes} role="group" aria-label="Sizes">
        {others.map((size) => (
          <button key={size.id} type="button" aria-pressed={chosen.has(size.id)} className={styles.size} onClick={() => toggle(size)} data-testid={`resize-${size.id}`}>
            <span className={styles.shape} style={{ aspectRatio: `${size.width} / ${size.height}`, [size.width > size.height ? 'width' : 'height']: 40 }} aria-hidden="true" />
            <span>
              <strong>{size.name}</strong>
              <small>{size.hint}</small>
            </span>
          </button>
        ))}
      </div>
      <div className={styles.fits} role="radiogroup" aria-label="Photos and videos">
        {FITS.map(({ id, label, hint }) => (
          <button key={id} type="button" role="radio" aria-checked={fit === id} className={dialogStyles.format} onClick={() => setFit(id)} data-testid={`resize-fit-${id}`}>
            <strong>{label}</strong>
            <span>{hint}</span>
          </button>
        ))}
      </div>
      {hasVideos && fit === 'fill' && (
        <label className={styles.follow}>
          <input type="checkbox" checked={follow} disabled={busy} onChange={(event) => setFollow(event.target.checked)} data-testid="resize-follow" />
          <span>
            Keep the subject of each video in view
            <small>Looks through your clips and moves them inside the new shape. Long clips take a while.</small>
          </span>
        </label>
      )}
      {error && (
        <div className={dialogStyles.error} role="alert">
          {error}
        </div>
      )}
      <div className={dialogStyles.actions}>
        <button type="button" className={dialogStyles.secondary} onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="button" className={dialogStyles.primary} onClick={() => void make()} disabled={busy || chosen.size === 0} data-testid="resize-make">
          {busy ? (progress === null ? 'Making copies…' : `Following… ${Math.round(progress * 100)}%`) : chosen.size > 1 ? `Make ${chosen.size} copies` : 'Make a copy'}
        </button>
      </div>
    </Modal>
  )
}
