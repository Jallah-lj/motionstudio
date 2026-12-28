import { useEffect, useRef, useState } from 'react'
import { connectTikTok, disconnectTikTok, sendToTikTok, tiktokAccount, TikTokError, watchTikTok } from '../../services/tiktok'
import styles from './Dialogs.module.css'
import look from './ExportDialog.module.css'

type Step = { kind: 'ready' } | { kind: 'sending'; share: number } | { kind: 'sent'; arrived: boolean }

/** The finished video on its way to TikTok: connect, look at the account, send. */
export function TikTokPanel({ file, name: known, onBusy, onSave, onClose }: { file: File; name: string | null; onBusy: (busy: boolean) => void; onSave: () => void; onClose: () => void }) {
  const [name, setName] = useState(known)
  const [step, setStep] = useState<Step>({ kind: 'ready' })
  const [problem, setProblem] = useState('')
  const abort = useRef<AbortController | null>(null)

  useEffect(
    () =>
      watchTikTok((connected) => {
        if (connected === false) setProblem('TikTok was not connected. Allow both permissions on TikTok’s page, then try again.')
        void tiktokAccount().then((account) => {
          if (!account?.name) return
          setName(account.name)
          setProblem('')
        })
      }),
    [],
  )
  useEffect(() => () => abort.current?.abort(), [])

  const send = async () => {
    const controller = new AbortController()
    abort.current = controller
    setProblem('')
    setStep({ kind: 'sending', share: 0 })
    onBusy(true)
    try {
      setStep({ kind: 'sent', arrived: await sendToTikTok(file, (share) => setStep({ kind: 'sending', share }), controller.signal) })
    } catch (error) {
      setStep({ kind: 'ready' })
      if (controller.signal.aborted) return
      if (error instanceof TikTokError && error.reconnect) setName(null)
      setProblem(error instanceof TikTokError ? error.message : 'The video did not get through. Check your internet, then try again.')
    } finally {
      onBusy(false)
    }
  }

  const sending = step.kind === 'sending'
  return (
    <div data-testid="tiktok-panel">
      {problem && <div className={styles.error} role="alert" data-testid="tiktok-problem">{problem}</div>}
      {step.kind === 'sent' ? (
        <p className={look.message} role="status" data-testid="tiktok-sent">
          {step.arrived ? 'Your video is in your TikTok inbox.' : 'TikTok has your video and is still preparing it. It will appear in your TikTok inbox in a few minutes.'} Open the TikTok app, tap the message from MotionStudio, then add your caption and post it.
        </p>
      ) : sending ? (
        <>
          <div className={styles.progress} role="progressbar" aria-label="Sending to TikTok" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(step.share * 100)}>
            <div className={styles.progressBar} style={{ width: `${step.share * 100}%` }} />
          </div>
          <div className={styles.status} role="status">{step.share < 1 ? 'Sending to TikTok…' : 'TikTok is preparing your draft…'}</div>
        </>
      ) : name ? (
        <p className={look.message} data-testid="tiktok-account">
          This goes to <b>{name}</b> on TikTok as a draft. Nobody sees it until you post it there.{' '}
          <button type="button" className={look.inline} onClick={() => void disconnectTikTok().then(() => setName(null), () => setProblem('TikTok could not be disconnected. Try again.'))} data-testid="tiktok-disconnect">
            Disconnect
          </button>
        </p>
      ) : (
        <p className={look.message}>
          Your video is ready. Connect your TikTok to send it there as a draft. MotionStudio sees your name on TikTok and can send drafts. It cannot post for you.
        </p>
      )}
      <div className={look.actions}>
        {step.kind === 'sent' ? (
          <button type="button" className={look.primary} onClick={onClose} data-testid="tiktok-done">Done</button>
        ) : sending ? (
          <button type="button" className={look.secondary} onClick={() => abort.current?.abort()} data-testid="tiktok-cancel">Cancel</button>
        ) : (
          <button
            type="button"
            className={look.primary}
            onClick={() => {
              if (name) void send()
              else if (!connectTikTok()) setProblem('Your browser blocked TikTok’s window. Allow pop-ups for this site, then try again.')
            }}
            data-testid={name ? 'tiktok-send' : 'tiktok-connect'}
          >
            {name ? 'Send to TikTok' : 'Connect TikTok'}
          </button>
        )}
      </div>
      {!sending && <p className={look.formats}><button type="button" onClick={onSave} data-testid="tiktok-save">Save it to this device</button></p>}
    </div>
  )
}
