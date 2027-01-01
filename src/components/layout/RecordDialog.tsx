import { useEffect, useRef, useState } from 'react'
import { canRecordCamera, canRecordScreen, MOST_RECORDING_SECONDS, openRecording, placeRecordings, recordingProblem } from '../../services/screen-recorder'
import type { RecordingSession, RecordSource } from '../../services/screen-recorder'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { formatClock } from '../../utils/format'
import { Icons } from '../icons'
import { Modal } from '../ui/Modal'
import dialogStyles from './Dialogs.module.css'
import styles from './RecordDialog.module.css'

const SOURCES: { id: RecordSource; name: string; hint: string }[] = [
  { id: 'camera', name: 'Camera', hint: 'You, with your voice' },
  { id: 'screen', name: 'Screen', hint: 'A window or tab, with your voice' },
  { id: 'both', name: 'Screen and camera', hint: 'You in a circle on top, as a clip of its own' },
]
const SPEEDS = [
  { id: 18, name: 'Slow' },
  { id: 30, name: 'Calm' },
  { id: 45, name: 'Normal' },
  { id: 65, name: 'Fast' },
]
const COUNT = 3

type Phase = 'choose' | 'asking' | 'ready' | 'counting' | 'recording' | 'saving'

/** Films the camera or the screen, with the words to say running past. */
export function RecordDialog({ onClose }: { onClose: () => void }) {
  const notify = useEditorStore((state) => state.notify)
  const [source, setSource] = useState<RecordSource>('camera')
  const [script, setScript] = useState('')
  const [speed, setSpeed] = useState(30)
  const [phase, setPhase] = useState<Phase>('choose')
  const [count, setCount] = useState(COUNT)
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const session = useRef<RecordingSession | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const prompter = useRef<HTMLDivElement>(null)
  const mounted = useRef(true)
  // Where it goes is decided when the window opens: from the start screen it begins a project of its own.
  const [place] = useState(() => (useEditorStore.getState().welcomeOpen ? { frame: 0, projectId: null } : { frame: useEditorStore.getState().currentFrame, projectId: useProjectStore.getState().project.id }))
  const live = phase === 'counting' || phase === 'recording'

  useEffect(() => {
    mounted.current = true
    useEditorStore.getState().setPlaying(false)
    return () => {
      mounted.current = false
      session.current?.close()
      session.current = null
    }
  }, [])

  const finish = async () => {
    const current = session.current
    if (!current) return
    session.current = null
    // The sharing was ended before anything was recorded.
    if (phase !== 'recording') {
      current.close()
      setPhase('choose')
      return
    }
    setPhase('saving')
    try {
      const added = await placeRecordings(await current.finish(), place.frame, place.projectId)
      if (!mounted.current) return
      if (added) {
        notify('success', source === 'both' ? 'Added the screen with you in the corner. Both are clips you can move and cut.' : 'Your recording is in the video.')
        onClose()
      } else setPhase('choose')
    } catch (problem) {
      console.error('The recording could not be kept', problem)
      if (!mounted.current) return
      setError('The recording could not be saved. Try a shorter one.')
      setPhase('choose')
    }
  }
  const finishRef = useRef(finish)
  useEffect(() => {
    finishRef.current = finish
  })

  const ask = async () => {
    setError(null)
    setPhase('asking')
    try {
      const opened = await openRecording(source)
      if (!mounted.current) return opened.close()
      session.current = opened
      opened.onEnded(() => void finishRef.current())
      setPhase('ready')
    } catch (problem) {
      if (!mounted.current) return
      setError(recordingProblem(problem, source))
      setPhase('choose')
    }
  }

  useEffect(() => {
    if (phase === 'ready' && video.current && session.current) {
      video.current.srcObject = session.current.tracks[0].stream
      void video.current.play().catch(() => undefined)
    }
  }, [phase])

  useEffect(() => {
    if (phase !== 'counting') return
    const timer = setTimeout(() => {
      if (count > 1) return setCount(count - 1)
      try {
        session.current?.start()
        setSeconds(0)
        setPhase('recording')
      } catch (problem) {
        setError(recordingProblem(problem, source))
        setPhase('ready')
      }
    }, 1000)
    return () => clearTimeout(timer)
  }, [phase, count, source])

  useEffect(() => {
    if (phase !== 'recording') return
    const began = performance.now()
    let request = 0
    const tick = () => {
      const elapsed = (performance.now() - began) / 1000
      setSeconds(Math.floor(elapsed))
      if (prompter.current) prompter.current.scrollTop = elapsed * speed
      if (elapsed >= MOST_RECORDING_SECONDS) void finishRef.current()
      else request = requestAnimationFrame(tick)
    }
    request = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(request)
  }, [phase, speed])

  const discard = () => {
    session.current?.close()
    session.current = null
    setPhase('choose')
  }

  return (
    <Modal title="Record" onClose={onClose} testId="record-dialog" size="wide" locked={phase === 'recording' || phase === 'saving'}>
      {phase === 'choose' || phase === 'asking' ? (
        <>
          <p className={dialogStyles.lead}>Film yourself or your screen and go on editing. The recording stays on this device.</p>
          <div className={styles.sources} role="radiogroup" aria-label="What to record">
            {SOURCES.map(({ id, name, hint }) => {
              const possible = id === 'camera' ? canRecordCamera() : canRecordScreen()
              return (
                <button key={id} type="button" role="radio" aria-checked={source === id} disabled={!possible || phase === 'asking'} className={dialogStyles.format} onClick={() => setSource(id)} data-testid={`record-${id}`}>
                  <strong>{name}</strong>
                  <span>{possible ? hint : id === 'camera' ? 'This browser can’t record' : 'Works in a browser on a computer'}</span>
                </button>
              )
            })}
          </div>
          <label className={dialogStyles.stacked}>
            What you want to say (optional)
            <textarea className={styles.script} rows={6} value={script} maxLength={20_000} placeholder="Paste your script. It runs past under the camera while you record." onChange={(event) => setScript(event.target.value)} data-testid="record-script" />
          </label>
        </>
      ) : (
        <div className={styles.stage} data-testid="record-stage">
          <video ref={video} muted playsInline className={styles.picture} data-mirror={source === 'screen' ? undefined : ''} />
          {script.trim() && (
            <div ref={prompter} className={styles.prompter} data-testid="prompter">
              <p>{script}</p>
            </div>
          )}
          {phase === 'counting' && (
            <div className={styles.count} role="status">
              {count}
            </div>
          )}
          {(phase === 'recording' || phase === 'saving') && (
            <div className={styles.clock} role="status" data-testid="record-clock">
              <i /> {phase === 'saving' ? 'Saving…' : formatClock(seconds)}
            </div>
          )}
        </div>
      )}
      {error && (
        <div className={dialogStyles.error} role="alert">
          {error}
        </div>
      )}
      <div className={`${dialogStyles.actions} ${styles.bar}`}>
        {script.trim() && phase !== 'choose' && phase !== 'asking' && (
          <label className={styles.speed}>
            Text speed
            <select className={dialogStyles.select} value={speed} disabled={live} onChange={(event) => setSpeed(Number(event.target.value))} data-testid="record-speed">
              {SPEEDS.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        {phase === 'choose' || phase === 'asking' ? (
          <>
            <button type="button" className={dialogStyles.secondary} onClick={onClose}>
              Cancel
            </button>
            <button type="button" className={dialogStyles.primary} disabled={phase === 'asking' || !canRecordCamera()} onClick={() => void ask()} data-testid="record-open">
              {phase === 'asking' ? 'Waiting for permission…' : source === 'screen' ? 'Choose a screen' : 'Turn on the camera'}
            </button>
          </>
        ) : phase === 'ready' || phase === 'counting' ? (
          <>
            <button type="button" className={dialogStyles.secondary} onClick={discard}>
              Back
            </button>
            <button type="button" className={dialogStyles.primary} disabled={phase === 'counting'} onClick={() => (setCount(COUNT), setPhase('counting'))} data-testid="record-start">
              {phase === 'counting' ? 'Get ready…' : 'Start recording'}
            </button>
          </>
        ) : (
          <button type="button" className={`${dialogStyles.primary} ${styles.stop}`} disabled={phase === 'saving'} onClick={() => void finish()} data-testid="record-stop">
            <Icons.Stop /> Stop and add
          </button>
        )}
      </div>
    </Modal>
  )
}
