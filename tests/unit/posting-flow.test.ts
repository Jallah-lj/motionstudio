// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { handleTikTok, seal } from '../../server/tiktok'
import { sendToTikTok } from '../../src/services/tiktok'

afterEach(() => vi.unstubAllGlobals())

const origin = 'https://studio.example'
const settings = { TIKTOK_CLIENT_KEY: 'test', TIKTOK_CLIENT_SECRET: 'test', TIKTOK_DIRECT: 'yes' }
const selection = {
  title: 'À Monrovia 🎬', audience: 'SELF_ONLY', duet: false, comment: true,
  stitch: false, ownBrand: false, paid: false,
} as const

// Exercise the real client and server together. All network requests end at this test double.
it.each(['draft', 'direct'])('keeps the video bytes and creator choices intact for a %s upload', async mode => {
  const direct = mode === 'direct'
  const cookie = await seal({ access: 'test', refresh: 'test', until: Date.now() + 3600000, name: 'Tester', direct }, settings.TIKTOK_CLIENT_SECRET)
  const target = 'https://open-upload.tiktokapis.com/test'
  const received: ArrayBuffer[] = []
  const calls: string[] = []
  let info: unknown
  const provider: typeof fetch = async (input, init) => {
    const url = String(input)
    calls.push(url)
    if (url === target) {
      received.push(init!.body as ArrayBuffer)
      return new Response(null, { status: 201 })
    }
    if (url.endsWith('/status/fetch/')) {
      return Response.json({ data: { status: direct ? 'PUBLISH_COMPLETE' : 'SEND_TO_USER_INBOX' } })
    }
    info = JSON.parse(String(init!.body)).post_info
    return Response.json({ data: { publish_id: 'example', upload_url: target } })
  }
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const request = new Request(new URL(url, origin), init)
    request.headers.set('Origin', origin)
    request.headers.set('Cookie', 'tiktok_session=' + cookie)
    if (init.body instanceof Blob) request.headers.set('Content-Length', String(init.body.size))
    return handleTikTok(request, settings, provider)
  })
  const bytes = new Uint8Array(direct ? 20_000_003 : 4096)
  bytes.set([0, 0, 0, 24, 102, 116, 121, 112])
  bytes[bytes.length - 1] = 42
  const file = new File([bytes], 'sample.mp4', { type: 'video/mp4' })
  const progress = vi.fn()
  expect(await sendToTikTok(file, progress, new AbortController().signal, direct ? selection : undefined)).toBe(true)
  expect(calls[0]).toBe('https://open.tiktokapis.com/v2/post/publish/' + (direct ? 'video' : 'inbox/video') + '/init/')
  expect(info).toEqual(direct ? {
    title: selection.title, privacy_level: 'SELF_ONLY', disable_duet: true, disable_comment: false,
    disable_stitch: true, brand_organic_toggle: false, brand_content_toggle: false,
  } : undefined)
  expect(received).toHaveLength(direct ? 2 : 1)
  expect(Buffer.concat(received.map(data => Buffer.from(data))).equals(Buffer.from(bytes))).toBe(true)
  expect(progress).toHaveBeenLastCalledWith(1)
})

it('stops before sending a file if the upload route returns an HTML fallback', async () => {
  const fetch = vi.fn(async () => new Response('<html></html>'))
  vi.stubGlobal('fetch', fetch)
  await expect(sendToTikTok(new File(['x'], 'clip.mp4'), vi.fn(), new AbortController().signal)).rejects.toThrow('No video was sent')
  expect(fetch).toHaveBeenCalledTimes(1)
})
