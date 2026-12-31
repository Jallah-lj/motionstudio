import { getDesktop } from './desktop'

/** Sends finished videos to TikTok through the website's own server (server/tiktok.ts). */
export interface TikTokAccount {
  /** The connected person's name on TikTok, or null when nobody is connected. */
  name: string | null
  /** Whether videos can be posted from here at all, and whether this person has allowed it. */
  posting?: boolean
  direct?: boolean
}

export type Audience = 'PUBLIC_TO_EVERYONE' | 'MUTUAL_FOLLOW_FRIENDS' | 'FOLLOWER_OF_CREATOR' | 'SELF_ONLY'

/** What TikTok allows this person to do right now. */
export interface TikTokCreator {
  nickname: string
  username: string
  audiences: Audience[]
  comment: boolean
  duet: boolean
  stitch: boolean
  /** The longest video in seconds. */
  longest?: number
}

export interface TikTokPost {
  title: string
  audience: Audience
  comment: boolean
  duet: boolean
  stitch: boolean
  ownBrand: boolean
  paid: boolean
}

export class TikTokError extends Error {
  readonly reconnect: boolean
  /** TikTok takes no post from this account before it has checked MotionStudio, but it does take a draft. */
  readonly draftOnly: boolean
  constructor(message: string, reconnect = false, draftOnly = false) {
    super(message)
    this.reconnect = reconnect
    this.draftOnly = draftOnly
  }
}

const TEST_KEY = 'motionstudio:tiktok-test'
const CHANNEL = 'motionstudio-tiktok'

const UNAUDITED = 'unaudited_client_can_only_post_to_private_accounts'

const REASONS: Record<string, string> = {
  spam_risk_too_many_pending_share: 'Five drafts are already waiting in your TikTok. Post or delete one there, then try again.',
  spam_risk_too_many_posts: 'TikTok allows no more posts from this account today. Try again tomorrow.',
  spam_risk_user_banned_from_posting: 'TikTok does not let this account post right now.',
  rate_limit_exceeded: 'That was too fast for TikTok. Wait a minute, then try again.',
  duration_check_failed: 'TikTok does not accept a video of this length.',
  file_format_check_failed: 'TikTok could not read this video. Export it again with High quality.',
  frame_rate_check_failed: 'TikTok does not accept this frame rate. Use 24 to 60 frames per second.',
  picture_size_check_failed: 'TikTok does not accept this picture size. Choose Reel or Status with High quality.',
  reached_active_user_cap: 'Too many people posted through MotionStudio today. Try again tomorrow, or send it as a draft.',
  [UNAUDITED]: 'TikTok is still checking MotionStudio, and until then it only accepts posts from private accounts. Choose Send as a draft, then post it in the TikTok app.',
  privacy_level_option_mismatch: 'Your TikTok settings have changed. Choose again who can see the video.',
  size: 'This video is too large for TikTok. Export it with High quality instead of a larger size.',
}

/** Until TikTok approves the app only its testers can connect, so others are not offered a button that fails. */
function isTester(): boolean {
  try {
    if (new URLSearchParams(location.search).get('tiktok') === 'test') localStorage.setItem(TEST_KEY, '1')
    return localStorage.getItem(TEST_KEY) === '1'
  } catch {
    return false
  }
}
const tester = isTester()
/** `/?tiktok=post` tries direct posting with the Sandbox's keys, for this visit only. */
const TRY = new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('tiktok') === 'post' ? '?test=1' : ''

/** Null when videos cannot be sent from here. */
export async function tiktokAccount(): Promise<TikTokAccount | null> {
  if (getDesktop()) return null
  try {
    const response = await fetch(`/api/tiktok/status${TRY}`)
    if (!response.ok || !response.headers.get('Content-Type')?.includes('json')) return null
    const status = (await response.json()) as { available: boolean; testing?: boolean; name?: string | null; posting?: boolean; direct?: boolean }
    return status.available && (!status.testing || tester) ? { name: status.name ?? null, posting: status.posting === true, direct: status.direct === true } : null
  } catch {
    return null
  }
}

/** Opens TikTok's own page. Must be called directly from a tap, or the browser blocks the window. */
export function connectTikTok(): boolean {
  return window.open(`/api/tiktok/login${TRY}`, 'motionstudio-tiktok', 'popup,width=560,height=760') !== null
}

function connectProblem(reason: string): string {
  if (reason === 'access_denied') return 'TikTok was not connected. Allow everything on TikTok’s page, then try again.'
  if (reason === 'expired') return 'That TikTok sign-in took too long. Connect again.'
  return `TikTok could not finish connecting. Try again in a minute. If it keeps happening, tell us this code: ${reason}`
}

/** Calls `changed` when the TikTok window may have finished, with what went wrong if it said so. */
export function watchTikTok(changed: (problem?: string) => void): () => void {
  const channel = new BroadcastChannel(CHANNEL)
  channel.onmessage = ({ data }) => changed(data === true ? undefined : connectProblem(String(data)))
  // Some phones finish in another tab without a message.
  const back = () => changed()
  window.addEventListener('focus', back)
  return () => {
    channel.close()
    window.removeEventListener('focus', back)
  }
}

async function call<Result>(action: string, body: object, signal?: AbortSignal): Promise<Result> {
  const response = await fetch(`/api/tiktok/${action}${TRY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  const result = (await response.json().catch(() => ({}))) as Result & { reason?: string }
  if (response.ok) return result
  if (response.status === 401) throw new TikTokError('TikTok needs you to connect again.', true)
  const { reason } = result
  if (reason && reason !== 'network') throw new TikTokError(REASONS[reason] ?? `TikTok did not accept this. Try again in a minute. If it keeps happening, tell us this code: ${reason}`, false, reason === UNAUDITED)
  throw new TikTokError('TikTok could not be reached. Check your internet, then try again.')
}

export const disconnectTikTok = () => call('disconnect', {})
export const tiktokCreator = (signal: AbortSignal) => call<TikTokCreator>('creator', {}, signal)

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const stop = () => {
      clearTimeout(timer)
      reject(signal.reason as Error)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal.addEventListener('abort', stop, { once: true })
  })

/** Where each piece of a file starts and ends. The last piece takes what is left over. */
export function piecesOf(size: number, piece: number, pieces: number): { from: number; to: number }[] {
  return Array.from({ length: pieces }, (_, index) => ({ from: index * piece, to: index === pieces - 1 ? size : (index + 1) * piece }))
}

/** Posts the video, or sends a draft when no post is given. Resolves true once it has arrived, or false when TikTok is still busy with it. */
export async function sendToTikTok(file: File, onProgress: (share: number) => void, signal: AbortSignal, post?: TikTokPost): Promise<boolean> {
  const { id, to, piece, pieces } = await call<{ id: string; to: string; piece: number; pieces: number }>('start', { size: file.size, post }, signal)
  // A missing API route can return the SPA's HTML with status 200.
  // Never report that as a successful upload or skip straight to polling.
  if (typeof id !== 'string' || !id || typeof to !== 'string' || !to.startsWith('https://') ||
    !Number.isSafeInteger(piece) || piece < 1 || !Number.isSafeInteger(pieces) || pieces < 1 ||
    pieces > 1000 || (pieces - 1) * piece >= file.size || file.size > piece * (pieces + 1)) {
    throw new TikTokError('TikTok did not start the upload. No video was sent. Try again later.')
  }
  for (const { from, to: end } of piecesOf(file.size, piece, pieces)) {
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(`/api/tiktok/piece${TRY}`, {
        method: 'PUT', body: file.slice(from, end), signal,
        headers: { 'Content-Type': 'video/mp4', 'X-Upload-To': to, 'Content-Range': `bytes ${from}-${end - 1}/${file.size}` },
      }).catch((error: unknown) => {
        if (signal.aborted) throw error
        return null
      })
      if (response?.ok) break
      if (response?.status === 401) throw new TikTokError('TikTok needs you to connect again.', true)
      if (attempt === 3) {
        if (!response) throw new TikTokError('The video did not get through. Check your internet, then try again.')
        const { reason } = (await response.json().catch(() => ({}))) as { reason?: string }
        throw new TikTokError(`TikTok did not take the video. Try again in a minute. If it keeps happening, tell us this code: ${reason ?? response.status}`)
      }
      await wait(attempt * 1500, signal)
    }
    onProgress(end / file.size)
  }
  for (let round = 0; round < 20; round++) {
    const { status, reason } = await call<{ status: string; reason?: string }>('check', { id }, signal).catch((error: unknown) => {
      // TikTok has the whole video by now. Reporting a failure here would have people post it twice.
      if (signal.aborted || !post) throw error
      return { status: 'UNKNOWN', reason: undefined }
    })
    if (status === 'PUBLISH_COMPLETE' || (!post && status === 'SEND_TO_USER_INBOX')) return true
    if (status === 'FAILED') throw new TikTokError(REASONS[reason ?? ''] ?? 'TikTok could not use this video. Try again.')
    await wait(3000, signal)
  }
  return false
}
