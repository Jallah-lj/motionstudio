import { useEffect, useRef, useState } from 'react'
import { stopSoundPreview } from '../../audio/audio-player'
import { importAudioFile, placeSound } from '../../services/audio-import'
import { canRecord, MAX_RECORDING_SECONDS, microphoneProblem, startRecording } from '../../services/voice-recorder'
import type { VoiceRecording } from '../../services/voice-recorder'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { Icons } from '../icons'
import library from './LibraryPanel.module.css'
import styles from './VoiceRecorder.module.css'

interface Session {
  recording: VoiceRecording
  startedAt: number
  /** Where the voice goes on the timeline. */
  frame: number
  projectId: string
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

function nextName(): string {
  const names = new Set(selectActiveScene(useProjectStore.getState()).audio.map((clip) => clip.name))
  let number = 1
  while (names.has(`Voice ${number}`)) number += 1
  return `Voice ${number}`
}

/** Puts a finished recording where it was started, unless another project was opened meanwhile. */
async function keep({ recording, frame, projectId }: Session): Promise<boolean> {
  const { notify, setPlaying } = useEditorStore.getState()
  setPlaying(false)
  useEditorStore.setState({ silentPlayback: false })
  try {
    const result = await importAudioFile(await recording.finish())
    if (!result.ok) {
      notify('error', `The recording could not be used: ${result.error}`)
      return false
    }
    const project = useProjectStore.getState()
    if (project.project.id !== projectId) return false
    useEditorStore.getState().setFrame(frame, selectActiveScene(project).durationFrames)
    return placeSound(result.asset)
  } catch {
    notify('error', 'The recording could not be saved. Try again.')
    return false
  }
}

/** Records a voice-over at the playhead while the video plays without sound. */
export function VoiceRecorder({ onAdded }: { onAdded: () => void }) {
  const notify = useEditorStore((state) => state.notify)
  const [status, setStatus] = useState<'idle' | 'starting' | 'recording' | 'saving'>('idle')
  const [playAlong, setPlayAlong] = useState(true)
  const [seconds, setSeconds] = useState(0)
  const session = useRef<Session | null>(null)
  const mounted = useRef(false)
  const meterRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      // Closing the panel ends the recording but doesn't throw it away.
      const current = session.current
      session.current = null
      if (current) void keep(current)
    }
  }, [])

  const finish = async () => {
    const current = session.current
    if (!current) return
    session.current = null
    setStatus('saving')
    const added = await keep(current)
    if (!mounted.current) return
    setStatus('idle')
    if (added) onAdded()
  }
  const finishRef = useRef(finish)
  useEffect(() => {
    finishRef.current = finish
  })

  useEffect(() => {
    if (status !== 'recording') return
    let request = 0
    const tick = () => {
      const current = session.current
      if (!current) return
      const elapsed = (performance.now() - current.startedAt) / 1000
      setSeconds(Math.floor(elapsed))
      if (meterRef.current) meterRef.current.style.transform = `scaleX(${current.recording.level()})`
      if (elapsed >= MAX_RECORDING_SECONDS) void finishRef.current()
      else request = requestAnimationFrame(tick)
    }
    request = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(request)
  }, [status])

  const start = async () => {
    stopSoundPreview()
    const editor = useEditorStore.getState()
    editor.setPlaying(false)
    setStatus('starting')
    try {
      const recording = await startRecording(nextName())
      if (!mounted.current) return recording.cancel()
      session.current = { recording, startedAt: performance.now(), frame: useEditorStore.getState().currentFrame, projectId: useProjectStore.getState().project.id }
      setSeconds(0)
      setStatus('recording')
      if (playAlong) {
        useEditorStore.setState({ silentPlayback: true })
        editor.setPlaying(true)
      }
    } catch (error) {
      if (mounted.current) setStatus('idle')
      notify('error', microphoneProblem(error))
    }
  }

  const cancel = () => {
    const current = session.current
    session.current = null
    current?.recording.cancel()
    const editor = useEditorStore.getState()
    editor.setPlaying(false)
    useEditorStore.setState({ silentPlayback: false })
    if (current) editor.setFrame(current.frame, selectActiveScene(useProjectStore.getState()).durationFrames)
    setStatus('idle')
  }

  if (!canRecord()) return null
  if (status === 'recording' || status === 'saving') {
    return (
      <div className={styles.recording} data-testid="voice-recording">
        <span className={styles.dot} />
        <strong>{status === 'saving' ? 'Saving…' : `Recording ${clock(seconds)}`}</strong>
        <span className={styles.meter} aria-hidden="true">
          <span ref={meterRef} />
        </span>
        <div className={styles.buttons}>
          <button type="button" className={styles.stop} onClick={() => void finish()} disabled={status === 'saving'} data-testid="voice-stop">
            <Icons.Stop /> Stop and add
          </button>
          <button type="button" onClick={cancel} disabled={status === 'saving'} data-testid="voice-cancel">
            Throw away
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className={styles.idle}>
      <button type="button" className={library.import} disabled={status === 'starting'} onClick={() => void start()} data-testid="record-voice">
        <Icons.Microphone />
        <span>
          {status === 'starting' ? 'Waiting for the microphone…' : 'Record your voice'}
          <small>Added at the playhead, stays on this device</small>
        </span>
      </button>
      <label className={styles.option}>
        <input type="checkbox" checked={playAlong} onChange={(event) => setPlayAlong(event.target.checked)} data-testid="voice-play-along" />
        Play my video silently while I speak
      </label>
    </div>
  )
}
