import { useEffect, useRef, useState } from 'react'
import { LIMITS } from '../../engine/types'
import { readAloud, readCaptions } from '../../services/voices/narrate'
import type { VoiceChoice } from '../../services/voices/narrate'
import { VOICES } from '../../services/voices/speak'
import type { SpeakProgress } from '../../services/voices/speak'
import { subtitlesOf } from '../../services/production'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { Icons } from '../icons'
import box from './AutoCaptions.module.css'
import styles from './VoicePanel.module.css'
import { VoiceRecorder } from './VoiceRecorder'

const MOST_LETTERS = Math.min(5000, LIMITS.textLength)

/** Your own voice, or one that reads for you. */
export function VoicePanel({ onAdded }: { onAdded: () => void }) {
  return (
    <>
      <VoiceRecorder onAdded={onAdded} />
      <ReadAloud onAdded={onAdded} />
    </>
  )
}

function ReadAloud({ onAdded }: { onAdded: () => void }) {
  const notify = useEditorStore((state) => state.notify)
  const scene = useProjectStore(selectActiveScene)
  const ids = useSelectionStore((state) => state.selectedIds)
  const chosen = scene.layers.find((layer) => ids.length === 1 && layer.id === ids[0])
  const cues = subtitlesOf(scene)
  const [text, setText] = useState(chosen?.type === 'text' && !chosen.captions ? chosen.text : '')
  const [voice, setVoice] = useState(VOICES[0].id)
  const [speed, setSpeed] = useState(1)
  const [captions, setCaptions] = useState(true)
  const [progress, setProgress] = useState<SpeakProgress | null>(null)
  const running = useRef<AbortController | null>(null)
  useEffect(() => () => running.current?.abort(), [])

  const run = async (job: (choice: VoiceChoice, signal: AbortSignal) => Promise<string>) => {
    const controller = (running.current = new AbortController())
    setProgress({ stage: 'download', done: 0 })
    try {
      const message = await job({ voice, speed }, controller.signal)
      if (controller.signal.aborted) return
      notify('success', message)
      onAdded()
    } catch (error) {
      if (controller.signal.aborted) return
      console.error('Reading aloud failed', error)
      notify('error', `The text could not be read: ${error instanceof Error ? error.message : 'unknown problem'}`)
    } finally {
      if (running.current === controller) {
        running.current = null
        setProgress(null)
      }
    }
  }

  return (
    <section className={box.box} aria-label="Text to speech" data-testid="read-aloud">
      <h3>
        <Icons.TextStyles /> Text to speech
      </h3>
      <p>Ten English voices read your text on this device. The first time, 263 MB of voices are downloaded and kept, so use Wi-Fi.</p>
      <textarea className={styles.text} value={text} rows={5} maxLength={MOST_LETTERS} placeholder="Write what the voice should say…" aria-label="Text to read" disabled={progress !== null} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => event.stopPropagation()} data-testid="voice-text" />
      <div className={box.fields}>
        <label>
          Voice
          <select value={voice} disabled={progress !== null} onChange={(event) => setVoice(event.target.value)} data-testid="voice-choice">
            {VOICES.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Speed
          <select value={speed} disabled={progress !== null} onChange={(event) => setSpeed(Number(event.target.value))} data-testid="voice-speed">
            <option value={0.85}>Slow</option>
            <option value={1}>Normal</option>
            <option value={1.15}>Lively</option>
            <option value={1.35}>Fast</option>
          </select>
        </label>
      </div>
      <label className={styles.check}>
        <input type="checkbox" checked={captions} disabled={progress !== null} onChange={(event) => setCaptions(event.target.checked)} data-testid="voice-captions" />
        Show the words as captions too
      </label>
      {progress ? (
        <div className={box.progress} role="status">
          <progress value={progress.done} max={1} aria-label="Voice progress" />
          <span>
            {progress.stage === 'download' ? 'Getting the voices' : 'Reading'}… {Math.round(progress.done * 100)}%
          </span>
          <button type="button" onClick={() => running.current?.abort()} data-testid="voice-stop-reading">
            Cancel
          </button>
        </div>
      ) : (
        <>
          <button type="button" className={box.start} disabled={!text.trim()} onClick={() => void run(async (choice, signal) => (await readAloud(text, choice, captions, setProgress, signal), 'The voice was added at the playhead.'))} data-testid="voice-read">
            Read it aloud
          </button>
          {cues.length > 0 && (
            <button
              type="button"
              className={box.start}
              onClick={() =>
                void run(async (choice, signal) => {
                  const late = await readCaptions(cues, choice, setProgress, signal)
                  return late === 0 ? 'Your captions have a voice now.' : `Your captions have a voice now. ${late} ${late === 1 ? 'sentence begins' : 'sentences begin'} late because the one before is long. A faster speed helps.`
                })
              }
              data-testid="voice-read-captions"
            >
              Read my captions aloud
            </button>
          )}
        </>
      )}
    </section>
  )
}
