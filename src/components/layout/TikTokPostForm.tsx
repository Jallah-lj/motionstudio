import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { TikTokError, tiktokCreator } from '../../services/tiktok'
import type { Audience, TikTokCreator, TikTokPost } from '../../services/tiktok'
import styles from './Dialogs.module.css'
import look from './ExportDialog.module.css'
import own from './TikTokPostForm.module.css'

const AUDIENCES: Record<Audience, string> = { PUBLIC_TO_EVERYONE: 'Everyone', MUTUAL_FOLLOW_FRIENDS: 'Friends', FOLLOWER_OF_CREATOR: 'Followers', SELF_ONLY: 'Only me' }
const LONGEST_TITLE = 2200

/** Everything TikTok asks for before a post. Its rules: nothing is chosen in advance, and what the account does not allow stays off. */
export function TikTokPostForm({ seconds, account, disconnect, onPost, onReconnect }: { seconds: number; account: string; disconnect: ReactNode; onPost: (post: TikTokPost) => void; onReconnect: () => void }) {
  const [creator, setCreator] = useState<TikTokCreator | null>(null)
  const [problem, setProblem] = useState('')
  const [round, setRound] = useState(0)
  const [title, setTitle] = useState('')
  const [audience, setAudience] = useState<Audience | ''>('')
  const [allowed, setAllowed] = useState({ comment: false, duet: false, stitch: false })
  const [promotes, setPromotes] = useState(false)
  const [brand, setBrand] = useState({ ownBrand: false, paid: false })

  useEffect(() => {
    const controller = new AbortController()
    tiktokCreator(controller.signal).then(setCreator, (error: unknown) => {
      if (controller.signal.aborted) return
      if (error instanceof TikTokError && error.reconnect) onReconnect()
      else setProblem(error instanceof TikTokError ? error.message : 'TikTok could not be reached. Check your internet, then try again.')
    })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- asks once, and again after "Try again"
  }, [round])

  const paid = promotes && brand.paid && audience !== 'SELF_ONLY'
  const tooLong = !!creator?.longest && seconds > creator.longest
  const unnamed = promotes && !brand.ownBrand && !paid
  const missing = !audience ? 'Choose who can see this video.' : unnamed ? 'You need to indicate if your content promotes yourself, a third party, or both.' : ''

  if (!creator) {
    return (
      <>
        {problem ? <div className={styles.error} role="alert" data-testid="tiktok-problem">{problem}</div> : <p className={look.message} role="status">Getting your TikTok settings…</p>}
        <div className={look.actions}>
          {problem && <button type="button" className={look.primary} onClick={() => { setProblem(''); setRound(round + 1) }} data-testid="tiktok-retry">Try again</button>}
        </div>
      </>
    )
  }
  return (
    <form
      className={own.form}
      onSubmit={(event) => {
        event.preventDefault()
        if (audience && !missing && !tooLong) onPost({ title: title.trim(), audience, ...allowed, ownBrand: promotes && brand.ownBrand, paid })
      }}
      data-testid="tiktok-post-form"
    >
      <p className={own.account} data-testid="tiktok-account">
        Posting as <b>{creator.nickname || account}</b>{creator.username && <span> @{creator.username}</span>} {disconnect}
      </p>
      {tooLong && <div className={styles.error} role="alert" data-testid="tiktok-too-long">This account can post videos of up to {creator.longest} seconds. Make this one shorter.</div>}

      <label className={own.field}>
        <span>Caption <small>{title.length} / {LONGEST_TITLE}</small></span>
        <textarea rows={3} maxLength={LONGEST_TITLE} value={title} placeholder="Say something about your video. #hashtags work too." onChange={(event) => setTitle(event.target.value)} data-testid="tiktok-title" />
      </label>

      <label className={own.field}>
        <span>Who can see this video</span>
        <select value={audience} onChange={(event) => setAudience(event.target.value as Audience)} required data-testid="tiktok-audience">
          <option value="" disabled>Choose</option>
          {creator.audiences.map((id) => (
            <option key={id} value={id} disabled={id === 'SELF_ONLY' && paid} title={id === 'SELF_ONLY' && paid ? 'Branded content visibility cannot be set to private.' : undefined}>{AUDIENCES[id]}</option>
          ))}
        </select>
      </label>
      {paid && <p className={own.hint}>Branded content visibility cannot be set to private.</p>}

      <fieldset className={own.field}>
        <legend>People may</legend>
        <div className={own.row}>
          {([['comment', 'Comment'], ['duet', 'Duet'], ['stitch', 'Stitch']] as const).map(([id, label]) => (
            <label key={id} className={own.check} title={creator[id] ? undefined : 'Turned off in your TikTok settings'}>
              <input type="checkbox" checked={allowed[id]} disabled={!creator[id]} onChange={(event) => setAllowed({ ...allowed, [id]: event.target.checked })} data-testid={`tiktok-${id}`} /> {label}
            </label>
          ))}
        </div>
      </fieldset>

      <label className={own.check}>
        <input type="checkbox" checked={promotes} onChange={(event) => setPromotes(event.target.checked)} data-testid="tiktok-promotes" /> This video promotes a brand, product or service
      </label>
      {promotes && (
        <div className={own.brands}>
          <label className={own.check}>
            <input type="checkbox" checked={brand.ownBrand} onChange={(event) => setBrand({ ...brand, ownBrand: event.target.checked })} data-testid="tiktok-own-brand" />
            <span>Your brand<small>You are promoting yourself or your own business.</small></span>
          </label>
          <label className={own.check}>
            <input type="checkbox" checked={paid} disabled={audience === 'SELF_ONLY'} onChange={(event) => setBrand({ ...brand, paid: event.target.checked })} data-testid="tiktok-paid" />
            <span>Branded content<small>{audience === 'SELF_ONLY' ? 'Not possible while only you can see the video.' : 'You are promoting another brand or a third party.'}</small></span>
          </label>
          {!unnamed && <p className={own.hint} role="status" data-testid="tiktok-label">Your photo/video will be labeled as ‘{paid ? 'Paid partnership' : 'Promotional content'}’</p>}
        </div>
      )}

      <div className={look.actions}>
        {missing && <p className={own.missing} id="tiktok-missing" data-testid="tiktok-missing">{missing}</p>}
        <p className={own.consent} data-testid="tiktok-consent">
          By posting, you agree to TikTok’s{' '}
          {paid && <><a href="https://www.tiktok.com/legal/page/global/bc-policy/en" target="_blank" rel="noreferrer">Branded Content Policy</a> and </>}
          <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noreferrer">Music Usage Confirmation</a>.
        </p>
        <button type="submit" className={look.primary} disabled={!!missing || tooLong} title={missing || undefined} aria-describedby={missing ? 'tiktok-missing' : undefined} data-testid="tiktok-post">Post to TikTok</button>
      </div>
    </form>
  )
}
