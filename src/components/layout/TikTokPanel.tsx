import { useEffect, useRef, useState } from 'react'
import { connectTikTok, disconnectTikTok, sendToTikTok, tiktokAccount, TikTokError, watchTikTok } from '../../services/tiktok'
import type { TikTokAccount, TikTokPost } from '../../services/tiktok'
import { DesignLink } from './DesignLink'
import { TikTokPostForm } from './TikTokPostForm'
import styles from './Dialogs.module.css'
import look from './ExportDialog.module.css'

type Step = { kind: 'ready' } | { kind: 'sending'; share: number; posting: boolean } | { kind: 'sent'; arrived: boolean; posted: boolean }

/** The finished video on its way to TikTok: connect, look at the account, then post it or send a draft. */
export function TikTokPanel({ file, seconds, account: known, onBusy, onBack, onSave, onClose }: { file: File; seconds: number; account: TikTokAccount; onBusy: (busy: boolean) => void; onBack: () => void; onSave: () => void; onClose: () => void }) {
  const [account, setAccount] = useState(known)
  const { name, posting, direct } = account
  const setName = (next: null) => setAccount((current) => ({ ...current, name: next, direct: false }))
  const [step, setStep] = useState<Step>({ kind: 'ready' })
  const [problem, setProblem] = useState('')
  /** What the refused post said. A draft cannot carry it, so it is offered to copy. Null while posting is possible. */
  const [refused, setRefused] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const abort = useRef<AbortController | null>(null)

  useEffect(
    () =>
      watchTikTok((failed) => {
        if (failed) setProblem(failed)
        void tiktokAccount().then((found) => {
          if (!found?.name) return
          setAccount(found)
          if (!failed) setProblem('')
        })
      }),
    [],
  )
  useEffect(() => () => abort.current?.abort(), [])

  const send = async (post?: TikTokPost) => {
    const controller = new AbortController()
    abort.current = controller
    setProblem('')
    setStep({ kind: 'sending', share: 0, posting: !!post })
    onBusy(true)
    try {
      const arrived = await sendToTikTok(file, (share) => setStep({ kind: 'sending', share, posting: !!post }), controller.signal, post)
      setStep({ kind: 'sent', arrived, posted: !!post })
    } catch (error) {
      setStep({ kind: 'ready' })
      if (controller.signal.aborted) return
      if (error instanceof TikTokError && error.reconnect) setName(null)
      if (post && error instanceof TikTokError && error.draftOnly) return setRefused(post.title)
      setProblem(error instanceof TikTokError ? error.message : 'The video did not get through. Check your internet, then try again.')
    } finally {
      onBusy(false)
    }
  }

  const sending = step.kind === 'sending'
  const connect = () => {
    if (!connectTikTok()) setProblem('Your browser blocked TikTok’s window. Allow pop-ups for this site, then try again.')
  }
  const disconnect = (
    <button type="button" className={look.inline} onClick={() => void disconnectTikTok().then(() => setName(null), () => setProblem('TikTok could not be disconnected. Try again.'))} data-testid="tiktok-disconnect">
      Disconnect
    </button>
  )
  return (
    <div data-testid="tiktok-panel">
      {problem && <div className={styles.error} role="alert" data-testid="tiktok-problem">{problem}</div>}
      {step.kind === 'sent' && step.posted ? (
        <p className={look.message} role="status" data-testid="tiktok-sent">
          {step.arrived ? 'Your video is posted on TikTok.' : 'TikTok has your video and is still preparing it. Do not post it again.'} It may take a few minutes before it shows on your profile.
        </p>
      ) : step.kind === 'sent' ? (
        <p className={look.message} role="status" data-testid="tiktok-sent">
          {step.arrived ? 'Your video is in your TikTok inbox.' : 'TikTok has your video and is still preparing it. It will appear in your TikTok inbox in a few minutes.'} Open the TikTok app, tap the message from MotionStudio, then add your caption and post it.
        </p>
      ) : sending ? (
        <>
          <div className={styles.progress} role="progressbar" aria-label="Sending to TikTok" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(step.share * 100)}>
            <div className={styles.progressBar} style={{ width: `${step.share * 100}%` }} />
          </div>
          <div className={styles.status} role="status">{step.share < 1 ? 'Sending to TikTok…' : step.posting ? 'TikTok is posting your video…' : 'TikTok is preparing your draft…'}</div>
        </>
      ) : name && refused !== null ? (
        <>
          <p className={look.message} role="status" data-testid="tiktok-draft-only">
            <b>Nothing was posted. Send it as a draft instead.</b> TikTok is still checking MotionStudio, so it does not take public posts from here yet. The draft arrives in your TikTok inbox, and you post it to everyone from there.
          </p>
          {refused && (
            <p className={look.message}>
              Your caption does not travel with a draft.{' '}
              <button type="button" className={look.inline} onClick={() => void navigator.clipboard.writeText(refused).then(() => setCopied(true), () => setProblem(`Your caption could not be copied. Here it is: ${refused}`))} data-testid="tiktok-copy-caption">
                {copied ? 'Copied' : 'Copy your caption'}
              </button>
            </p>
          )}
        </>
      ) : name && direct ? (
        <TikTokPostForm seconds={seconds} account={name} disconnect={disconnect} onPost={(post) => void send(post)} onReconnect={() => setName(null)} />
      ) : name ? (
        <p className={look.message} data-testid="tiktok-account">
          This goes to <b>{name}</b> on TikTok as a draft. Nobody sees it until you post it there.{' '}
          {disconnect}
          {posting && ' To post from here instead, allow it on TikTok’s page.'}
        </p>
      ) : posting ? (
        <p className={look.message}>
          Your video is ready. Connect your TikTok to post it from here. MotionStudio sees your name and your posting settings on TikTok, and only posts when you press Post.
        </p>
      ) : (
        <p className={look.message}>
          Your video is ready. Connect your TikTok to send it there as a draft. MotionStudio sees your name on TikTok and can send drafts. It cannot post for you.
        </p>
      )}
      {step.kind === 'sent' && <DesignLink />}
      {!(step.kind === 'ready' && name && direct && refused === null) && (
        <div className={look.actions}>
          {step.kind === 'sent' ? (
            <button type="button" className={look.primary} onClick={onClose} data-testid="tiktok-done">Done</button>
          ) : sending ? (
            // Once TikTok has the whole video, a post can no longer be stopped from here.
            !(step.posting && step.share === 1) && <button type="button" className={look.secondary} onClick={() => abort.current?.abort()} data-testid="tiktok-cancel">Cancel</button>
          ) : name && refused !== null ? (
            <button type="button" className={look.primary} onClick={() => void send()} data-testid="tiktok-send">Send as a draft</button>
          ) : name && !direct ? (
            <>
              {posting && <button type="button" className={look.primary} onClick={connect} data-testid="tiktok-allow">Allow posting</button>}
              <button type="button" className={posting ? look.secondary : look.primary} onClick={() => void send()} data-testid="tiktok-send">{posting ? 'Send as a draft' : 'Send to TikTok'}</button>
            </>
          ) : (
            !name && <button type="button" className={look.primary} onClick={connect} data-testid="tiktok-connect">Connect TikTok</button>
          )}
        </div>
      )}
      {!sending && (
        <p className={look.formats}>
          {name && direct && refused === null && step.kind !== 'sent' && <button type="button" onClick={() => void send()} data-testid="tiktok-send">Send as a draft</button>}
          <button type="button" onClick={onSave} data-testid="tiktok-save">Save it to this device</button>
          {step.kind !== 'sent' && <button type="button" onClick={onBack} data-testid="tiktok-back">Change the video</button>}
        </p>
      )}
    </div>
  )
}
