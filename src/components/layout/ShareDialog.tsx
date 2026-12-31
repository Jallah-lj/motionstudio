import { useEffect, useMemo, useState } from 'react'
import { findCurrentShare, publishCurrentShare, revokeShare, shareUrl } from '../../services/cloud/cloud-session'
import { designLink } from '../../services/design-link'
import { saveNow } from '../../services/project-session'
import { MAKER_LENGTH, readMaker, readShareMode, templateSummary } from '../../services/share-template'
import type { ShareMode } from '../../services/share-template'
import { useAuthStore } from '../../stores/auth-store'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { Modal } from '../ui/Modal'
import { Icons } from '../icons'
import styles from './Dialogs.module.css'
import look from './ShareDialog.module.css'

type State =
  | { kind: 'checking' }
  | { kind: 'none' }
  | { kind: 'shared'; shareId: string; updatedAt: string; mode: ShareMode }
  | { kind: 'error'; message: string }

/** Create, copy, refresh or revoke the link to the open project, to watch or to use as a template. */
export function ShareDialog({ onClose }: { onClose: () => void }) {
  const status = useAuthStore((state) => state.status)
  const openAuthDialog = useAuthStore((state) => state.openAuthDialog)
  const notify = useEditorStore((state) => state.notify)
  const signedIn = status === 'signed-in'
  const [state, setState] = useState<State>({ kind: 'checking' })
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<ShareMode>('watch')
  const [maker, setMaker] = useState('')

  useEffect(() => {
    if (!signedIn) return
    let active = true
    findCurrentShare().then((result) => {
      if (!active) return
      if (!result.ok) setState({ kind: 'error', message: result.error })
      else if (!result.value) setState({ kind: 'none' })
      else {
        const { id, updatedAt, opening } = result.value
        const shared = readShareMode(opening)
        setMode(shared)
        setMaker(readMaker(opening))
        setState({ kind: 'shared', shareId: id, updatedAt, mode: shared })
      }
    })
    return () => {
      active = false
    }
  }, [signedIn])

  if (status === 'disabled') {
    return (
      <Modal title="Share animation" onClose={onClose} testId="share-dialog">
        <p className={styles.lead}>Sharing needs cloud accounts, which are not configured in this build.</p>
      </Modal>
    )
  }

  if (!signedIn) {
    return (
      <Modal title="Share animation" onClose={onClose} testId="share-dialog">
        <p className={styles.lead}>Sign in to create a link. Anyone can open it in their browser to watch your edit or use it as a template, no account needed.</p>
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={() => {
              onClose()
              openAuthDialog()
            }}
            data-testid="share-sign-in"
          >
            Sign in
          </button>
        </div>
      </Modal>
    )
  }

  const publish = async (existing?: string) => {
    setBusy(true)
    await saveNow()
    const result = await publishCurrentShare(existing, mode, maker)
    setBusy(false)
    if (!result.ok) return setState({ kind: 'error', message: result.error })
    setState({ kind: 'shared', shareId: result.value, updatedAt: new Date().toISOString(), mode })
    notify('success', existing ? 'Share link updated.' : mode === 'watch' ? 'Share link created.' : 'Template link created.')
  }

  const revoke = async (shareId: string) => {
    if (!window.confirm('Stop sharing? The link will stop working for everyone.')) return
    setBusy(true)
    const result = await revokeShare(shareId)
    setBusy(false)
    if (!result.ok) return setState({ kind: 'error', message: result.error })
    setState({ kind: 'none' })
    notify('info', 'Share link revoked.')
  }

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      notify('success', 'Link copied.')
    } catch {
      notify('error', 'Could not copy automatically. Select the link and copy it.')
    }
  }

  return (
    <Modal title="Share animation" onClose={onClose} testId="share-dialog">
      <p className={styles.lead}>Anyone with the link can open it in their browser. Nobody can see your other projects or change this one.</p>
      {state.kind !== 'checking' && <ModeChoice mode={mode} onChange={setMode} disabled={busy} />}
      {state.kind !== 'checking' && mode !== 'watch' && <MakerName name={maker} onChange={setMaker} disabled={busy} />}
      {state.kind === 'checking' && <div className={styles.status}>Checking for an existing link…</div>}
      {state.kind === 'error' && (
        <div className={styles.error} role="alert" data-testid="share-dialog-error">
          {state.message}
        </div>
      )}
      {state.kind === 'shared' && (
        <>
          <div className={styles.linkRow}>
            <input className={styles.input} readOnly value={shareUrl(state.shareId)} onFocus={(event) => event.target.select()} aria-label="Share link" data-testid="share-link" />
            <button type="button" className={styles.secondary} onClick={() => void copy(shareUrl(state.shareId))}>
              Copy
            </button>
          </div>
          <div className={styles.summary} data-testid="share-state">
            {state.mode === 'watch' ? 'People can watch this link.' : 'People can use this link as a template.'} It has your edit from{' '}
            {new Date(state.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}. Update it to share later changes.
          </div>
        </>
      )}
      <div className={styles.actions}>
        {state.kind === 'shared' ? (
          <>
            <button type="button" className={styles.danger} onClick={() => void revoke(state.shareId)} disabled={busy} data-testid="share-revoke">
              Stop sharing
            </button>
            <button type="button" className={styles.primary} onClick={() => void publish(state.shareId)} disabled={busy} data-testid="share-update">
              {busy ? 'Working…' : mode === state.mode ? 'Update to current version' : MODE_ACTION[mode === 'watch' ? 'watch' : 'template']}
            </button>
          </>
        ) : (
          <>
            <button type="button" className={styles.secondary} onClick={onClose}>
              Close
            </button>
            <button type="button" className={styles.primary} onClick={() => void publish()} disabled={busy || state.kind === 'checking'} data-testid="share-create">
              {busy ? 'Creating…' : mode === 'watch' ? 'Create link' : 'Create template link'}
            </button>
          </>
        )}
      </div>
    </Modal>
  )
}

const MODE_ACTION = { watch: 'Change to watch only', template: 'Update template link' }

const CHOICES = [
  { id: 'watch', name: 'Watch only', about: 'People see your finished edit.', Icon: Icons.Eye },
  { id: 'template', name: 'Use as a template', about: 'People make their own copy with their photos and words.', Icon: Icons.Duplicate },
] as const

/** What people may do with the link, and what of the owner's goes with it. */
function ModeChoice({ mode, onChange, disabled }: { mode: ShareMode; onChange: (mode: ShareMode) => void; disabled: boolean }) {
  const project = useProjectStore((state) => state.project)
  const { spaces, soundsLeftOut } = useMemo(() => templateSummary(project), [project])
  const design = designLink(project.design)
  const chosen = mode === 'watch' ? 'watch' : 'template'
  return (
    <fieldset className={look.choices} disabled={disabled}>
      <legend>What can people do?</legend>
      <div className={look.cards}>
        {CHOICES.map(({ id, name, about, Icon }) => (
          <label key={id} className={look.card} data-testid={`share-mode-${id}`}>
            <input type="radio" name="share-mode" checked={chosen === id} onChange={() => onChange(id === 'watch' ? 'watch' : 'empty')} />
            <Icon />
            <strong>{name}</strong>
            <span>{about}</span>
          </label>
        ))}
      </div>
      {mode === 'watch' && design && <p className={styles.summary}>Viewers can try the original “{design.name}” {design.kind}. They cannot edit your video.</p>}
      {mode !== 'watch' && (
        <div className={look.template} data-testid="share-template-info">
          <label className={look.include}>
            <input type="checkbox" checked={mode === 'full'} onChange={(event) => onChange(event.target.checked ? 'full' : 'empty')} data-testid="share-include-media" />
            Include my own photos, videos and sounds
          </label>
          <p>
            {mode === 'full'
              ? 'Everyone with the link gets a copy of these files and can use them.'
              : `Your files stay private. ${spacesText(spaces)}${soundsLeftOut > 0 ? ` ${soundsLeftOut === 1 ? 'One sound of yours is' : `${soundsLeftOut} sounds of yours are`} left out.` : ''}`}
          </p>
          <p>Your words and captions stay in the template, so check that nothing in them is private.</p>
        </div>
      )}
    </fieldset>
  )
}

/** People who open a template see who made it, if its owner wants that. */
function MakerName({ name, onChange, disabled }: { name: string; onChange: (name: string) => void; disabled: boolean }) {
  return (
    <label className={look.maker}>
      <strong>Made by (optional)</strong>
      <input
        className={styles.input}
        value={name}
        onChange={(event) => onChange(event.target.value)}
        maxLength={MAKER_LENGTH}
        placeholder="Your name or business"
        autoComplete="off"
        disabled={disabled}
        aria-describedby="share-maker-help"
        data-testid="share-maker"
      />
      <span id="share-maker-help">Everyone with the link sees this name. Leave it empty to show none.</span>
    </label>
  )
}

function spacesText(spaces: number): string {
  if (spaces === 0) return 'This edit has no photos or videos to replace, so people can only change its words and look.'
  return spaces === 1 ? 'People see one empty space for their photo or video.' : `People see ${spaces} empty spaces for their photos and videos.`
}
