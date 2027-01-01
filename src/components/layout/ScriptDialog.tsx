import { useEffect, useMemo, useRef, useState } from 'react'
import { GENRES } from '../../audio/music/genres'
import type { GenreId } from '../../audio/music/genres'
import { BREATH, readingSeconds, sentencesOf } from '../../engine/narration'
import { MEDIA_ACCEPT_ATTRIBUTE } from '../../services/media-import'
import { startScriptVideo } from '../../services/voices/narrate'
import { VOICES } from '../../services/voices/speak'
import { useEditorStore } from '../../stores/editor-store'
import { formatClock } from '../../utils/format'
import { Icons } from '../icons'
import { Modal } from '../ui/Modal'
import dialogStyles from './Dialogs.module.css'
import styles from './ScriptDialog.module.css'

const SHAPES = [
  { id: 'tall', name: 'Tall, for TikTok and Reels', width: 1080, height: 1920 },
  { id: 'wide', name: 'Wide, for YouTube', width: 1920, height: 1080 },
  { id: 'square', name: 'Square', width: 1080, height: 1080 },
]
const MOST_SENTENCES = 120

/** Turns a written script into a video: a voice, a picture for every sentence, captions and music. */
export function ScriptDialog({ onClose }: { onClose: () => void }) {
  const notify = useEditorStore((state) => state.notify)
  const [script, setScript] = useState('')
  const [title, setTitle] = useState('')
  const [shape, setShape] = useState(SHAPES[0].id)
  const [voice, setVoice] = useState(VOICES[0].id)
  const [captions, setCaptions] = useState(true)
  const [music, setMusic] = useState<GenreId | 'none'>('ambient')
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState<{ step: string; done?: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const running = useRef<AbortController | null>(null)
  useEffect(() => () => running.current?.abort(), [])
  const sentences = useMemo(() => sentencesOf(script), [script])
  const seconds = sentences.reduce((total, text) => total + readingSeconds(text) + BREATH, 0)
  const tooLong = sentences.length > MOST_SENTENCES

  const start = async () => {
    const controller = (running.current = new AbortController())
    setError(null)
    setBusy({ step: 'Starting' })
    const { width, height } = SHAPES.find(({ id }) => id === shape)!
    try {
      const count = await startScriptVideo(
        { script, title, width, height, voice: voice === 'none' ? null : { voice, speed: 1 }, captions, music: music === 'none' ? null : music, files },
        (step, done) => setBusy({ step, done }),
        controller.signal,
      )
      onClose()
      notify('success', files.length >= count ? 'Your video is laid out. Play it from the start.' : 'Your video is laid out. Put your own pictures in place of the examples.')
    } catch (problem) {
      if (!controller.signal.aborted) {
        console.error('The script could not be turned into a video', problem)
        setError(problem instanceof Error ? problem.message : 'The video could not be made.')
      }
      setBusy(null)
    } finally {
      running.current = null
    }
  }

  return (
    <Modal title="Script to video" onClose={onClose} testId="script-dialog" size="wide" locked={busy !== null}>
      <p className={dialogStyles.lead}>Paste what should be said. Every sentence becomes a shot with a voice, captions and a place for your picture.</p>
      <div className={styles.layout}>
        <div>
          <textarea className={styles.script} value={script} maxLength={20_000} disabled={busy !== null} aria-label="Script" placeholder={'Kigali wakes up early.\nAt six, the first coffee is already on the table…'} onChange={(event) => setScript(event.target.value)} data-testid="script-text" />
          <p className={styles.count} data-testid="script-count">
            {sentences.length === 0 ? 'No sentences yet' : `${sentences.length} ${sentences.length === 1 ? 'shot' : 'shots'}, about ${formatClock(seconds)}`}
            {tooLong && `. Use at most ${MOST_SENTENCES} sentences for one video.`}
          </p>
        </div>
        <div className={styles.fields}>
          <label className={dialogStyles.stacked}>
            Title
            <input className={dialogStyles.input} value={title} maxLength={60} placeholder="Name of the project" disabled={busy !== null} onChange={(event) => setTitle(event.target.value)} data-testid="script-title" />
          </label>
          <label className={dialogStyles.stacked}>
            Shape
            <select className={dialogStyles.select} value={shape} disabled={busy !== null} onChange={(event) => setShape(event.target.value)} data-testid="script-shape">
              {SHAPES.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className={dialogStyles.stacked}>
            Voice
            <select className={dialogStyles.select} value={voice} disabled={busy !== null} onChange={(event) => setVoice(event.target.value)} data-testid="script-voice">
              {VOICES.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}, English
                </option>
              ))}
              <option value="none">No voice, only captions</option>
            </select>
          </label>
          <label className={dialogStyles.stacked}>
            Music
            <select className={dialogStyles.select} value={music} disabled={busy !== null} onChange={(event) => setMusic(event.target.value as GenreId | 'none')} data-testid="script-music">
              <option value="none">No music</option>
              {GENRES.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.check}>
            <input type="checkbox" checked={captions} disabled={busy !== null} onChange={(event) => setCaptions(event.target.checked)} data-testid="script-captions" />
            Captions that follow the voice
          </label>
          <input ref={input} hidden multiple type="file" accept={MEDIA_ACCEPT_ATTRIBUTE} data-testid="script-files" onChange={(event) => {
            setFiles([...(event.target.files ?? [])])
            event.target.value = ''
          }} />
          <button type="button" className={styles.pictures} disabled={busy !== null} onClick={() => input.current?.click()}>
            <Icons.Media />
            <span>
              {files.length === 0 ? 'Add photos and videos' : `${files.length} ${files.length === 1 ? 'file' : 'files'} chosen`}
              <small>One for each shot, in order. You can also add them later.</small>
            </span>
          </button>
          {voice !== 'none' && <p className={styles.note}>The voice works on this device. The first time it downloads 263 MB, so use Wi-Fi.</p>}
        </div>
      </div>
      {error && (
        <div className={dialogStyles.error} role="alert">
          {error}
        </div>
      )}
      <div className={`${dialogStyles.actions} ${styles.bar}`}>
        {busy && (
          <span className={styles.busy} role="status">
            {busy.step}… {busy.done !== undefined && `${Math.round(busy.done * 100)}%`}
            {busy.done !== undefined && <progress value={busy.done} max={1} aria-label="Progress" />}
          </span>
        )}
        <button type="button" className={dialogStyles.secondary} onClick={() => (busy ? running.current?.abort() : onClose())}>
          Cancel
        </button>
        <button type="button" className={dialogStyles.primary} disabled={busy !== null || sentences.length === 0 || tooLong} onClick={() => void start()} data-testid="script-start">
          Make the video
        </button>
      </div>
    </Modal>
  )
}
