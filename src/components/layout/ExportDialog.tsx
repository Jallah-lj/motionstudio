import { useMemo, useRef, useState } from 'react'
import { GIF_FPS_OPTIONS, outputFrameCount, SCALE_OPTIONS } from '../../export/export-types'
import type { VideoFormat } from '../../export/export-types'
import { projectToLottie } from '../../export/lottie-export'
import { effectiveScale, ExportCancelledError, exportVideo } from '../../export/video-export'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { downloadBlob } from '../../utils/download'
import { toSafeFilename } from '../../utils/format'
import { Modal } from '../ui/Modal'
import styles from './Dialogs.module.css'

type Format = VideoFormat | 'lottie'

const FORMATS: { id: Format; label: string; hint: string }[] = [
  { id: 'mp4', label: 'MP4', hint: 'Video, H.264' },
  { id: 'gif', label: 'GIF', hint: 'Looping image' },
  { id: 'lottie', label: 'Lottie', hint: 'JSON for apps & web' },
]

type Status = { kind: 'idle' } | { kind: 'running'; done: number; total: number } | { kind: 'error'; message: string }

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const project = useProjectStore((state) => state.project)
  const activeSceneId = useProjectStore((state) => state.activeSceneId)
  const notify = useEditorStore((state) => state.notify)
  const sceneIndex = Math.max(0, project.scenes.findIndex((scene) => scene.id === activeSceneId))
  const scene = project.scenes[sceneIndex]
  const [format, setFormat] = useState<Format>('mp4')
  const [scale, setScale] = useState<number>(1)
  const [gifFps, setGifFps] = useState<number>(Math.min(20, project.fps))
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const [warnings, setWarnings] = useState<string[]>([])
  const abortRef = useRef<AbortController | null>(null)
  const running = status.kind === 'running'

  const fps = format === 'gif' ? gifFps : project.fps
  const outScale = format === 'lottie' ? 1 : effectiveScale(project, { format, fps, scale })
  const outWidth = Math.max(2, Math.round((project.width * outScale) / 2) * 2)
  const outHeight = Math.max(2, Math.round((project.height * outScale) / 2) * 2)
  const frames = outputFrameCount(scene.durationFrames, project.fps, fps)
  const seconds = scene.durationFrames / project.fps
  const lottieWarnings = useMemo(() => (format === 'lottie' ? projectToLottie(project, sceneIndex).warnings : []), [format, project, sceneIndex])

  const start = async () => {
    setWarnings([])
    if (format === 'lottie') {
      const { json, warnings: notes } = projectToLottie(project, sceneIndex)
      downloadBlob(new Blob([JSON.stringify(json)], { type: 'application/json' }), toSafeFilename(project.name, 'lottie.json'))
      notify('success', 'Lottie animation exported.')
      if (notes.length === 0) onClose()
      else setWarnings(notes)
      return
    }
    const controller = new AbortController()
    abortRef.current = controller
    setStatus({ kind: 'running', done: 0, total: frames })
    try {
      const blob = await exportVideo(project, sceneIndex, { format, fps, scale }, (progress) => setStatus({ kind: 'running', ...progress }), controller.signal)
      downloadBlob(blob, toSafeFilename(project.name, format))
      notify('success', `${format.toUpperCase()} exported (${(blob.size / 1024 / 1024).toFixed(1)} MB).`)
      setStatus({ kind: 'idle' })
      onClose()
    } catch (error) {
      if (error instanceof ExportCancelledError) setStatus({ kind: 'idle' })
      else setStatus({ kind: 'error', message: error instanceof Error ? error.message : 'Export failed.' })
    } finally {
      abortRef.current = null
    }
  }

  return (
    <Modal title="Export animation" onClose={onClose} testId="export-dialog" locked={running}>
      <div className={styles.formats} role="radiogroup" aria-label="Format">
        {FORMATS.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={format === option.id}
            className={styles.format}
            onClick={() => setFormat(option.id)}
            disabled={running}
            data-testid={`export-format-${option.id}`}
          >
            <strong>{option.label}</strong>
            <span>{option.hint}</span>
          </button>
        ))}
      </div>

      {format !== 'lottie' && (
        <>
          <label className={styles.row}>
            Size
            <select className={styles.select} value={scale} onChange={(event) => setScale(Number(event.target.value))} disabled={running} data-testid="export-scale">
              {SCALE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {Math.round(option * 100)}% · {Math.round((project.width * option) / 2) * 2} × {Math.round((project.height * option) / 2) * 2}
                </option>
              ))}
            </select>
          </label>
          {format === 'gif' && (
            <label className={styles.row}>
              Frame rate
              <select className={styles.select} value={gifFps} onChange={(event) => setGifFps(Number(event.target.value))} disabled={running} data-testid="export-fps">
                {GIF_FPS_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option} fps
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className={styles.summary} data-testid="export-summary">
            {outWidth} × {outHeight} px · {fps} fps · {seconds.toFixed(2)} s · {frames} frames
            {format === 'gif' && outScale < scale ? ' · GIFs are limited to 1280 px' : ''}
          </p>
        </>
      )}
      {format === 'lottie' && (
        <p className={styles.lead}>
          Vector animation as Lottie JSON ({project.width} × {project.height}, {project.fps} fps). Plays in lottie-web, LottieFiles and the iOS and Android Lottie players. Images are embedded.
        </p>
      )}

      {(warnings.length > 0 || lottieWarnings.length > 0) && (
        <div className={styles.warning} data-testid="export-warnings">
          <ul>
            {(warnings.length > 0 ? warnings : lottieWarnings).map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {status.kind === 'running' && (
        <>
          <div className={styles.progress} role="progressbar" aria-valuemin={0} aria-valuemax={status.total} aria-valuenow={status.done} data-testid="export-progress">
            <div className={styles.progressBar} style={{ width: `${(status.done / status.total) * 100}%` }} />
          </div>
          <div className={styles.status}>
            Rendering frame {status.done} of {status.total}…
          </div>
        </>
      )}
      {status.kind === 'error' && (
        <div className={styles.error} role="alert" data-testid="export-error">
          {status.message}
        </div>
      )}

      <div className={styles.actions}>
        {running ? (
          <button type="button" className={styles.secondary} onClick={() => abortRef.current?.abort()} data-testid="export-cancel">
            Cancel
          </button>
        ) : (
          <>
            <button type="button" className={styles.secondary} onClick={onClose}>
              Close
            </button>
            <button type="button" className={styles.primary} onClick={() => void start()} data-testid="export-start">
              Export {FORMATS.find((option) => option.id === format)?.label}
            </button>
          </>
        )}
      </div>
    </Modal>
  )
}
