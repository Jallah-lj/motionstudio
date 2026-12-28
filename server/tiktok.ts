/**
 * Sends a finished video to someone's TikTok as a draft. Runs on the website's server, since TikTok's secret key must never reach a browser.
 * Nothing is stored here: the permission from TikTok stays in the user's own browser, in a cookie only this server can read.
 */
export interface TikTokEnvironment {
  TIKTOK_CLIENT_KEY?: string
  TIKTOK_CLIENT_SECRET?: string
  /** "yes" once TikTok has approved the app. Until then only its test users can connect. */
  TIKTOK_PUBLIC?: string
}

interface Session {
  access: string
  /** When the access token ends, in milliseconds. */
  until: number
  refresh: string
  name: string
}

const PATH = '/api/tiktok'
const API = 'https://open.tiktokapis.com/v2'
const SCOPES = ['user.info.basic', 'video.upload']
const SESSION = 'tiktok_session'
const STATE = 'tiktok_state'
/** TikTok wants pieces of at least 5 MB, and the last one takes what is left over. */
const PIECE = 10_000_000
const LARGEST = 1_000_000_000

const cookie = (name: string, value: string, seconds: number) => `${name}=${value}; Path=${PATH}; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`
const readCookie = (request: Request, name: string) => request.headers.get('Cookie')?.split(/;\s*/).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1)

function answer(status: number, body: object, cookies: string[] = []): Response {
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
  for (const value of cookies) headers.append('Set-Cookie', value)
  return new Response(JSON.stringify(body), { status, headers })
}

const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
const decode = (text: string) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0))

async function lock(secret: string): Promise<CryptoKey> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`motionstudio session ${secret}`))
  return crypto.subtle.importKey('raw', hash, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

export async function seal(session: Session, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await lock(secret), new TextEncoder().encode(JSON.stringify(session)))
  return `${encode(iv)}.${encode(new Uint8Array(data))}`
}

async function open(sealed: string | undefined, secret: string): Promise<Session | null> {
  const [iv, data] = sealed?.split('.') ?? []
  if (!iv || !data) return null
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(iv) }, await lock(secret), decode(data))
    return JSON.parse(new TextDecoder().decode(plain)) as Session
  } catch {
    return null
  }
}

/** TikTok calls the form malformed when its type also names a charset, which fetch adds by itself. */
const form = (fields: Record<string, string>): RequestInit => ({ method: 'POST', body: new URLSearchParams(fields).toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })

/** The page the TikTok window ends on. It tells the editor how it went and closes itself. */
function closingPage(problem: string | null): Response {
  const connected = problem === null
  const result = connected || (/^[a-z_]{1,40}$/.test(problem) ? problem : 'unknown')
  const nonce = encode(crypto.getRandomValues(new Uint8Array(16)))
  const words = connected ? 'TikTok is connected. You can close this page and go back to MotionStudio.' : 'TikTok was not connected. Close this page and try again in MotionStudio.'
  const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>MotionStudio</title>
<style>:root{color-scheme:dark light}body{display:grid;place-content:center;min-height:90vh;margin:0;padding:24px;font:17px/1.5 system-ui,sans-serif;text-align:center}</style>
<p>${words}</p><script nonce="${nonce}">new BroadcastChannel('motionstudio-tiktok').postMessage(${JSON.stringify(result)});close()</script></html>`
  const headers = new Headers({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`,
    'Referrer-Policy': 'no-referrer',
  })
  headers.append('Set-Cookie', cookie(STATE, '', 0))
  return new Response(page, { headers })
}

export async function handleTikTok(request: Request, env: TikTokEnvironment, ask: typeof fetch = fetch): Promise<Response> {
  const { TIKTOK_CLIENT_KEY: key, TIKTOK_CLIENT_SECRET: secret } = env
  const url = new URL(request.url)
  const action = `${request.method} ${url.pathname.slice(PATH.length + 1)}`
  if (!key || !secret) return answer(action === 'GET status' ? 200 : 503, { available: false })
  const redirect = `${url.origin}${PATH}/callback`

  const token = async (fields: Record<string, string>, name = ''): Promise<Session | string> => {
    const response = await ask(`${API}/oauth/token/`, form({ client_key: key, client_secret: secret, ...fields }))
    const data = (await response.json().catch(() => null)) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string } | null
    if (!response.ok || !data?.access_token || !data.refresh_token) return data?.error || 'unknown'
    // People can untick a permission on TikTok's page. Without this one nothing can be sent.
    if (data.scope && !data.scope.split(',').includes('video.upload')) return 'access_denied'
    return { access: data.access_token, refresh: data.refresh_token, until: Date.now() + (data.expires_in ?? 0) * 1000, name }
  }
  const keep = async (session: Session) => cookie(SESSION, await seal(session, secret), 180 * 86400)

  if (action === 'GET login') {
    const state = encode(crypto.getRandomValues(new Uint8Array(24)))
    const target = `https://www.tiktok.com/v2/auth/authorize/?${new URLSearchParams({ client_key: key, scope: SCOPES.join(','), response_type: 'code', redirect_uri: redirect, state })}`
    return new Response(null, { status: 302, headers: { Location: target, 'Cache-Control': 'no-store', 'Set-Cookie': cookie(STATE, state, 600) } })
  }

  if (action === 'GET callback') {
    const code = url.searchParams.get('code')
    const state = readCookie(request, STATE)
    // The same browser must have started this, or a stranger's account could be slipped in.
    if (!code || !state || url.searchParams.get('state') !== state) return closingPage(url.searchParams.get('error') ?? 'expired')
    try {
      const session = await token({ grant_type: 'authorization_code', code, redirect_uri: redirect })
      if (typeof session === 'string') return closingPage(session)
      const info = await ask(`${API}/user/info/?fields=open_id,display_name`, { headers: { Authorization: `Bearer ${session.access}` } })
      const profile = (await info.json().catch(() => null)) as { data?: { user?: { display_name?: string } } } | null
      const page = closingPage(null)
      page.headers.append('Set-Cookie', await keep({ ...session, name: (profile?.data?.user?.display_name ?? '').slice(0, 80) }))
      return page
    } catch {
      return closingPage('network')
    }
  }

  let session = await open(readCookie(request, SESSION), secret)
  if (action === 'GET status') return answer(200, { available: true, testing: env.TIKTOK_PUBLIC !== 'yes', name: session ? session.name || 'your account' : null })

  // Everything below acts for the user, so other sites must not be able to ask for it.
  if (request.headers.get('Origin') !== url.origin) return answer(403, {})
  if (!session) return answer(401, { reason: 'connect' })

  try {
    if (action === 'POST disconnect') {
      await ask(`${API}/oauth/revoke/`, form({ client_key: key, client_secret: secret, token: session.access })).catch(() => undefined)
      return answer(200, {}, [cookie(SESSION, '', 0)])
    }

    if (action === 'PUT piece') {
      const target = URL.parse(request.headers.get('X-Upload-To') ?? '')
      // Only ever to TikTok, whatever the browser asks for.
      if (target?.protocol !== 'https:' || !/(^|\.)tiktokapis\.com$/.test(target.hostname)) return answer(400, {})
      const range = request.headers.get('Content-Range') ?? ''
      if (!/^bytes \d+-\d+\/\d+$/.test(range) || Number(request.headers.get('Content-Length') ?? Infinity) >= PIECE * 2) return answer(413, {})
      // A redirect is not followed and counts as a failure. Cloudflare has no 'error' mode here and refuses the whole request.
      const sent = await ask(target, { method: 'PUT', body: await request.arrayBuffer(), headers: { 'Content-Type': 'video/mp4', 'Content-Range': range }, redirect: 'manual' })
      return sent.ok ? answer(200, {}) : answer(502, { reason: `upload_${sent.status}` })
    }

    const cookies: string[] = []
    if (session.until < Date.now() + 60_000) {
      const renewed = await token({ grant_type: 'refresh_token', refresh_token: session.refresh }, session.name)
      if (typeof renewed === 'string') return answer(401, { reason: 'connect' }, [cookie(SESSION, '', 0)])
      session = renewed
      cookies.push(await keep(session))
    }
    const call = async (path: string, body: object) => {
      const response = await ask(`${API}/post/publish/${path}/`, { method: 'POST', body: JSON.stringify(body), headers: { Authorization: `Bearer ${session!.access}`, 'Content-Type': 'application/json; charset=UTF-8' } })
      const result = (await response.json().catch(() => null)) as { data?: Record<string, unknown>; error?: { code?: string } } | null
      return { data: result?.data ?? {}, problem: response.ok && (result?.error?.code ?? 'ok') === 'ok' ? null : (result?.error?.code ?? 'unknown') }
    }
    const refuse = (problem: string) =>
      problem === 'access_token_invalid' || problem === 'scope_not_authorized' ? answer(401, { reason: 'connect' }, [cookie(SESSION, '', 0)]) : answer(502, { reason: problem }, cookies)
    const input = (await request.json().catch(() => ({}))) as { size?: unknown; id?: unknown }

    if (action === 'POST start') {
      const size = input.size
      if (typeof size !== 'number' || !Number.isInteger(size) || size < 1 || size > LARGEST) return answer(400, { reason: 'size' })
      const pieces = Math.max(1, Math.floor(size / PIECE))
      const piece = pieces === 1 ? size : PIECE
      const { data, problem } = await call('inbox/video/init', { source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: piece, total_chunk_count: pieces } })
      return problem ? refuse(problem) : answer(200, { id: data.publish_id, to: data.upload_url, piece, pieces }, cookies)
    }
    if (action === 'POST check') {
      if (typeof input.id !== 'string' || input.id.length > 64) return answer(400, {})
      const { data, problem } = await call('status/fetch', { publish_id: input.id })
      return problem ? refuse(problem) : answer(200, { status: data.status, reason: data.fail_reason }, cookies)
    }
    return answer(404, {})
  } catch {
    return answer(502, { reason: 'network' })
  }
}
