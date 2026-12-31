// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { handleTikTok, seal } from '../../server/tiktok'
import { piecesOf } from '../../src/services/tiktok'

const SITE = 'https://studio.example'
const env = { TIKTOK_CLIENT_KEY: 'test-key', TIKTOK_CLIENT_SECRET: 'test-secret' }
const session = { access: 'access-1', refresh: 'refresh-1', until: Date.now() + 3_600_000, name: 'Ama' }
const cookieFor = async (patch: Partial<typeof session> = {}) => `tiktok_session=${await seal({ ...session, ...patch }, env.TIKTOK_CLIENT_SECRET)}`
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status })

/** Stands in for TikTok and remembers what it was asked. */
function tiktok(replies: Record<string, () => Response>) {
  const asked: { url: string; init?: RequestInit }[] = []
  const ask = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    // Cloudflare refuses this mode, unlike browsers and Node.
    if (init?.redirect === 'error') throw new TypeError('Invalid redirect value')
    asked.push({ url, init })
    const reply = Object.entries(replies).find(([part]) => url.includes(part))?.[1]
    if (!reply) throw new Error(`Unexpected request: ${url}`)
    return reply()
  }) as unknown as typeof fetch
  return { ask, asked }
}
const post = (action: string, body: object, headers: Record<string, string>) => new Request(`${SITE}/api/tiktok/${action}`, { method: 'POST', body: JSON.stringify(body), headers: { Origin: SITE, ...headers } })
const post_ = (action: string, body: object, Cookie: string) => post(action, body, { Cookie })

describe('TikTok server', () => {
  it('is off without keys and never shows the secret', async () => {
    const off = await handleTikTok(new Request(`${SITE}/api/tiktok/status`), {})
    expect(await off.json()).toEqual({ available: false })
    const login = await handleTikTok(new Request(`${SITE}/api/tiktok/login`), env)
    const target = new URL(login.headers.get('Location')!)
    expect(target.origin).toBe('https://www.tiktok.com')
    expect(target.searchParams.get('scope')).toBe('user.info.basic,video.upload')
    expect(target.searchParams.get('redirect_uri')).toBe(`${SITE}/api/tiktok/callback`)
    expect(target.href).not.toContain(env.TIKTOK_CLIENT_SECRET)
  })

  it('connects only the browser that started it, and keeps the permission unreadable', async () => {
    const { ask, asked } = tiktok({ 'oauth/token': () => json({ access_token: 'secret-access', refresh_token: 'secret-refresh', expires_in: 7200, scope: 'user.info.basic,video.upload' }), 'user/info': () => json({ data: { user: { display_name: 'Ama <b>' } } }) })
    const back = (state: string) => new Request(`${SITE}/api/tiktok/callback?code=c&state=${state}`, { headers: { Cookie: 'tiktok_state=right' } })
    const wrong = await handleTikTok(back('wrong'), env, ask)
    expect(await wrong.text()).toContain('postMessage("expired")')
    expect(asked).toHaveLength(0)

    const right = await handleTikTok(back('right'), env, ask)
    // TikTok refuses the form when a charset is named.
    expect(new Request(asked[0].url, asked[0].init).headers.get('Content-Type')).toBe('application/x-www-form-urlencoded')
    const set = right.headers.getSetCookie().find((value) => value.startsWith('tiktok_session='))!
    expect(set).toContain('HttpOnly; Secure; SameSite=Lax')
    expect(set).not.toContain('secret')
    expect(await right.text()).not.toMatch(/secret|Ama/)
    const status = await handleTikTok(new Request(`${SITE}/api/tiktok/status`, { headers: { Cookie: set.split(';')[0] } }), env)
    expect(await status.json()).toEqual({ available: true, testing: true, name: 'Ama <b>', posting: false, direct: false })
  })

  it('does not connect without the permission to send videos', async () => {
    const { ask } = tiktok({ 'oauth/token': () => json({ access_token: 'a', refresh_token: 'b', expires_in: 7200, scope: 'user.info.basic' }) })
    const response = await handleTikTok(new Request(`${SITE}/api/tiktok/callback?code=c&state=s`, { headers: { Cookie: 'tiktok_state=s' } }), env, ask)
    expect(response.headers.getSetCookie().some((value) => value.startsWith('tiktok_session='))).toBe(false)
    expect(await response.text()).toContain('postMessage("access_denied")')
  })

  it('says why TikTok refused to connect, without passing on anything unsafe', async () => {
    const page = async (error: string) => {
      const { ask } = tiktok({ 'oauth/token': () => json({ error }) })
      return (await handleTikTok(new Request(`${SITE}/api/tiktok/callback?code=c&state=s`, { headers: { Cookie: 'tiktok_state=s' } }), env, ask)).text()
    }
    expect(await page('invalid_client')).toContain('postMessage("invalid_client")')
    expect(await page('</script><b>')).toContain('postMessage("unknown")')
  })

  it('refuses other sites, strangers and altered cookies', async () => {
    const { ask, asked } = tiktok({})
    const Cookie = await cookieFor()
    expect((await handleTikTok(post('start', { size: 5 }, { Cookie, Origin: 'https://bad.example' }), env, ask)).status).toBe(403)
    expect((await handleTikTok(post('start', { size: 5 }, {}), env, ask)).status).toBe(401)
    expect((await handleTikTok(post('start', { size: 5 }, { Cookie: `${Cookie.slice(0, -4)}AAAA` }), env, ask)).status).toBe(401)
    expect(asked).toHaveLength(0)
  })

  it('announces a draft in pieces TikTok accepts', async () => {
    const { ask, asked } = tiktok({ 'inbox/video/init': () => json({ data: { publish_id: 'p1', upload_url: 'https://open-upload.tiktokapis.com/x' }, error: { code: 'ok' } }) })
    const start = async (size: number) => (await handleTikTok(post('start', { size }, { Cookie: await cookieFor() }), env, ask)).json()
    expect(await start(50_000_123)).toEqual({ id: 'p1', to: 'https://open-upload.tiktokapis.com/x', piece: 10_000_000, pieces: 5 })
    expect(await start(15_000_000)).toMatchObject({ piece: 15_000_000, pieces: 1 })
    expect(JSON.parse(String(asked[0].init!.body))).toEqual({ source_info: { source: 'FILE_UPLOAD', video_size: 50_000_123, chunk_size: 10_000_000, total_chunk_count: 5 } })
    expect((await handleTikTok(post('start', { size: -1 }, { Cookie: await cookieFor() }), env, ask)).status).toBe(400)
  })

  it('asks for posting only once TikTok has approved it, and still connects people who allow only drafts', async () => {
    const direct = { ...env, TIKTOK_DIRECT: 'yes' }
    const login = await handleTikTok(new Request(`${SITE}/api/tiktok/login`), direct)
    expect(new URL(login.headers.get('Location')!).searchParams.get('scope')).toBe('user.info.basic,video.upload,video.publish')
    for (const [scope, allowed] of [['user.info.basic,video.upload', false], ['user.info.basic,video.upload,video.publish', true]] as const) {
      const { ask } = tiktok({ 'oauth/token': () => json({ access_token: 'a', refresh_token: 'b', expires_in: 7200, scope }), 'user/info': () => json({ data: { user: { display_name: 'Ama' } } }) })
      const back = await handleTikTok(new Request(`${SITE}/api/tiktok/callback?code=c&state=s`, { headers: { Cookie: 'tiktok_state=s' } }), direct, ask)
      const Cookie = back.headers.getSetCookie().find((value) => value.startsWith('tiktok_session='))!.split(';')[0]
      expect(await (await handleTikTok(new Request(`${SITE}/api/tiktok/status`, { headers: { Cookie } }), direct)).json()).toMatchObject({ posting: true, direct: allowed })
    }
  })

  it('posts only what the user chose, and only with their permission', async () => {
    const direct = { ...env, TIKTOK_DIRECT: 'yes' }
    const { ask, asked } = tiktok({ '/publish/video/init': () => json({ data: { publish_id: 'p2', upload_url: 'https://open-upload.tiktokapis.com/x' }, error: { code: 'ok' } }) })
    const choice = { title: 'Hi', audience: 'SELF_ONLY', comment: true, duet: false, stitch: 'yes', ownBrand: false, paid: false }
    const start = async (post: object, allowed = true, settings: typeof env = direct) => handleTikTok(post_('start', { size: 5, post }, `tiktok_session=${await seal({ ...session, direct: allowed }, env.TIKTOK_CLIENT_SECRET)}`), settings, ask)
    expect((await start(choice, false)).status).toBe(403)
    expect((await start(choice, true, env)).status).toBe(403)
    for (const wrong of [{ audience: '' }, { audience: 'ALL' }, { title: 'x'.repeat(2201) }, { paid: true }]) expect((await start({ ...choice, ...wrong })).status).toBe(400)
    expect(asked).toHaveLength(0)
    expect(await (await start(choice)).json()).toMatchObject({ id: 'p2' })
    expect(JSON.parse(String(asked[0].init!.body))).toEqual({
      post_info: { title: 'Hi', privacy_level: 'SELF_ONLY', disable_comment: false, disable_duet: true, disable_stitch: true, brand_organic_toggle: false, brand_content_toggle: false },
      source_info: { source: 'FILE_UPLOAD', video_size: 5, chunk_size: 5, total_chunk_count: 1 },
    })
  })

  it('passes on what TikTok lets the account do', async () => {
    const { ask } = tiktok({ 'creator_info/query': () => json({ data: { creator_nickname: 'Ama', creator_username: 'ama', privacy_level_options: ['SELF_ONLY', 'NEW_ONE'], comment_disabled: false, duet_disabled: true, stitch_disabled: true, max_video_post_duration_sec: 600 }, error: { code: 'ok' } }) })
    const response = await handleTikTok(post_('creator', {}, `tiktok_session=${await seal({ ...session, direct: true }, env.TIKTOK_CLIENT_SECRET)}`), { ...env, TIKTOK_DIRECT: 'yes' }, ask)
    expect(await response.json()).toEqual({ nickname: 'Ama', username: 'ama', audiences: ['SELF_ONLY'], comment: true, duet: false, stitch: false, longest: 600 })
  })

  it('keeps the permission to post when it is renewed', async () => {
    const { ask } = tiktok({ 'oauth/token': () => json({ access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 7200 }), 'status/fetch': () => json({ data: { status: 'PUBLISH_COMPLETE' } }) })
    const direct = { ...env, TIKTOK_DIRECT: 'yes' }
    const renewed = await handleTikTok(post_('check', { id: 'p' }, `tiktok_session=${await seal({ ...session, until: 0, direct: true }, env.TIKTOK_CLIENT_SECRET)}`), direct, ask)
    const Cookie = renewed.headers.getSetCookie()[0].split(';')[0]
    expect(await (await handleTikTok(new Request(`${SITE}/api/tiktok/status`, { headers: { Cookie } }), direct)).json()).toMatchObject({ name: 'Ama', direct: true })
  })

  it('keeps trying out direct posting apart from the real keys and sign-ins', async () => {
    const both = { ...env, TIKTOK_TEST_CLIENT_KEY: 'box-key', TIKTOK_TEST_CLIENT_SECRET: 'box-secret' }
    const login = async (query: string, settings: typeof env = both) => handleTikTok(new Request(`${SITE}/api/tiktok/login${query}`), settings)
    const asks = (response: Response) => new URL(response.headers.get('Location')!).searchParams
    expect(asks(await login('')).get('client_key')).toBe('test-key')
    expect(asks(await login('')).get('scope')).not.toContain('publish')
    expect(asks(await login('?test=1', env)).get('client_key')).toBe('test-key')
    const trying = await login('?test=1')
    expect(asks(trying).get('client_key')).toBe('box-key')
    expect(asks(trying).get('scope')).toContain('video.publish')

    const { ask, asked } = tiktok({ 'oauth/token': () => json({ access_token: 'a', refresh_token: 'b', expires_in: 7200, scope: 'user.info.basic,video.upload,video.publish' }), 'user/info': () => json({ data: { user: { display_name: 'Ama' } } }) })
    const state = asks(trying).get('state')!
    const back = await handleTikTok(new Request(`${SITE}/api/tiktok/callback?code=c&state=${state}`, { headers: { Cookie: `tiktok_state=${state}` } }), both, ask)
    expect(String(asked[0].init!.body)).toContain('client_key=box-key')
    const Cookie = back.headers.getSetCookie().find((value) => value.includes('session='))!.split(';')[0]
    expect(Cookie).toMatch(/^tiktok_test_session=/)
    const status = async (query: string) => (await handleTikTok(new Request(`${SITE}/api/tiktok/status${query}`, { headers: { Cookie } }), both)).json()
    expect(await status('?test=1')).toMatchObject({ name: 'Ama', direct: true })
    expect(await status('')).toMatchObject({ name: null, posting: false, direct: false })
  })

  it('renews an old permission and passes on why TikTok refused', async () => {
    const { ask, asked } = tiktok({ 'oauth/token': () => json({ access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 7200 }), 'inbox/video/init': () => json({ error: { code: 'spam_risk_too_many_pending_share' } }, 403) })
    const response = await handleTikTok(post('start', { size: 5 }, { Cookie: await cookieFor({ until: 0 }) }), env, ask)
    // Cloudflare replaces the body of a 502 or 504 on our own domain, and the reason with it.
    expect(response.status).toBe(424)
    expect(await response.json()).toEqual({ reason: 'spam_risk_too_many_pending_share' })
    expect((asked[1].init!.headers as Record<string, string>).Authorization).toBe('Bearer access-2')
    expect(response.headers.getSetCookie()[0]).toContain('tiktok_session=')
  })

  it('sends pieces to TikTok only', async () => {
    const { ask, asked } = tiktok({ 'open-upload': () => new Response(null, { status: 201 }) })
    const piece = async (to: string) => handleTikTok(new Request(`${SITE}/api/tiktok/piece`, { method: 'PUT', body: 'video', headers: { Origin: SITE, Cookie: await cookieFor(), 'Content-Length': '5', 'X-Upload-To': to, 'Content-Range': 'bytes 0-4/5' } }), env, ask)
    for (const to of ['https://evil.example/', 'http://open-upload.tiktokapis.com/', 'https://eviltiktokapis.com/', 'https://tiktokapis.com.evil.example/', '']) expect((await piece(to)).status).toBe(400)
    expect(asked).toHaveLength(0)
    expect((await piece('https://open-upload.tiktokapis.com/video?id=1')).status).toBe(200)
    expect((asked[0].init!.headers as Record<string, string>)['Content-Range']).toBe('bytes 0-4/5')
  })

  it('does not follow a redirect with the video, and says what TikTok answered', async () => {
    const { ask, asked } = tiktok({ 'open-upload': () => new Response(null, { status: 302, headers: { Location: 'https://evil.example/' } }) })
    const response = await handleTikTok(new Request(`${SITE}/api/tiktok/piece`, { method: 'PUT', body: 'video', headers: { Origin: SITE, Cookie: await cookieFor(), 'Content-Length': '5', 'X-Upload-To': 'https://open-upload.tiktokapis.com/x', 'Content-Range': 'bytes 0-4/5' } }), env, ask)
    expect(response.status).toBe(424)
    expect(await response.json()).toEqual({ reason: 'upload_302' })
    expect(asked[0].init!.redirect).toBe('manual')
  })
})

it('covers a whole file with its pieces', () => {
  expect(piecesOf(50_000_123, 10_000_000, 5).at(-1)).toEqual({ from: 40_000_000, to: 50_000_123 })
  expect(piecesOf(7, 7, 1)).toEqual([{ from: 0, to: 7 }])
})
