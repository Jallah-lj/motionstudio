import { useEffect, useRef, useState } from 'react'
import { CAPTION_LANGUAGES, makeCaptions } from '../../services/captions/make-captions'
import type { CaptionProgress, CaptionSource } from '../../services/captions/make-captions'
import { CAPTION_MOTION_LABELS } from '../../engine/captions'
import type { CaptionMotion } from '../../engine/types'
import { videoSoundClips } from '../../engine/video-operations'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { Icons } from '../icons'
import styles from './AutoCaptions.module.css'

/** Writes down what is said in the scene, on this computer. */
export function AutoCaptions({ onAdded }: { onAdded: () => void }) {
  const project = useProjectStore((state) => state.project)
  const scene = useProjectStore(selectActiveScene)
  const notify = useEditorStore((state) => state.notify)
  const hasVideoSound = videoSoundClips(project, scene).length > 0
  const hasSounds = scene.audio.length > 0
  const [chosen, setChosen] = useState<CaptionSource | null>(null)
  const source = chosen ?? (hasVideoSound ? 'videos' : 'sounds')
  const [language, setLanguage] = useState('en')
  const [look, setLook] = useState<CaptionMotion | 'none'>('color')
  const [chosenLines, setLines] = useState<'short' | 'full' | null>(null)
  // Upright videos are watched on phones, where a few large words read best.
  const lines = chosenLines ?? (project.height > project.width ? 'short' : 'full')
  const [progress, setProgress] = useState<CaptionProgress | null>(null)
  const running = useRef<AbortController | null>(null)
  useEffect(() => () => running.current?.abort(), [])

  const start = async () => {
    const controller = new AbortController()
    running.current = controller
    try {
      const layer = await makeCaptions(project, scene, { source, language, short: lines === 'short', style: look === 'none' ? null : { motion: look, color: '#ffd54a' } }, setProgress, controller.signal)
      if (useProjectStore.getState().project.id !== project.id) return
      if (!layer) return notify('info', 'No speech was found.')
      const added = useProjectStore.getState().addPreparedLayer(layer)
      useSelectionStore.getState().setSelection([added.id])
      notify('success', `Added ${layer.captions!.length} caption${layer.captions!.length === 1 ? '' : 's'}. Check the wording in the properties panel.`)
      onAdded()
    } catch (error) {
      if (controller.signal.aborted) return
      console.error('Captions failed', error)
      notify('error', `Captions could not be made: ${error instanceof Error ? error.message : 'unknown problem'}`)
    } finally {
      if (running.current === controller) {
        running.current = null
        setProgress(null)
      }
    }
  }

  return (
    <section className={styles.box} aria-label="Automatic captions" data-testid="auto-captions">
      <h3>
        <Icons.Captions /> Automatic captions
      </h3>
      <p>Speech is turned into text on this computer; your sound is not sent anywhere. The first time, a 77 MB speech model is downloaded.</p>
      <div className={styles.fields}>
        <label>
          Language
          <select value={language} onChange={(event) => setLanguage(event.target.value)} disabled={progress !== null} data-testid="caption-language">
            {CAPTION_LANGUAGES.map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Listen to
          <select value={source} onChange={(event) => setChosen(event.target.value as CaptionSource)} disabled={progress !== null} data-testid="caption-source">
            <option value="videos">Videos</option>
            <option value="sounds">Sounds</option>
            <option value="all">Everything</option>
          </select>
        </label>
        <label>
          Spoken word
          <select value={look} onChange={(event) => setLook(event.target.value as CaptionMotion | 'none')} disabled={progress !== null} data-testid="caption-look">
            {CAPTION_MOTION_LABELS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
            <option value="none">Not marked</option>
          </select>
        </label>
        <label>
          Length
          <select value={lines} onChange={(event) => setLines(event.target.value as 'short' | 'full')} disabled={progress !== null} data-testid="caption-lines">
            <option value="short">A few words</option>
            <option value="full">Whole sentences</option>
          </select>
        </label>
      </div>
      {progress ? (
        <div className={styles.progress} role="status">
          <progress value={progress.done} max={1} aria-label="Caption progress" />
          <span>
            {progress.stage === 'download' ? 'Getting the speech model' : 'Listening'}… {Math.round(progress.done * 100)}%
          </span>
          <button type="button" onClick={() => running.current?.abort()}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" className={styles.start} disabled={!hasVideoSound && !hasSounds} onClick={() => void start()} data-testid="make-captions">
          {hasVideoSound || hasSounds ? 'Make captions' : 'Add a video or sound first'}
        </button>
      )}
    </section>
  )
}
