// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { onRequestPost } from '../../functions/api/motion'

afterEach(() => vi.unstubAllGlobals())

function mockRequest() {
  const body = JSON.stringify({ prompt: 'Go gold', context: { width: 400, height: 600, fps: 30, frame: 0, frames: 150, layers: 1, audio: 0, selected: [{ type: 'text', locked: false }] } })
  const request = new Request('https://demo.example/api/motion', { method: 'POST', body, headers: {
    Origin: 'https://demo.example', Authorization: 'Bearer simulated', 'Content-Type': 'application/json', 'Content-Length': String(body.length),
  } })
  const first = vi.fn().mockResolvedValue({ calls: 3 })
  const env = { FIREBASE_API_KEY: 'firebase', OPENROUTER_API_KEY: 'private-key', MOTION_AI_USERS: 'editor',
    MOTION_AI_USAGE: { prepare: () => ({ bind: () => ({ first }) }) } }
  const upstream = vi.fn().mockResolvedValueOnce(Response.json({ users: [{ localId: 'editor' }] }))
  vi.stubGlobal('fetch', upstream)
  return { request, env, first, upstream }
}

it('only sends the service key to OpenRouter and validates the returned actions', async () => {
  const ctx = mockRequest()
  const plan = { message: 'Try this.', edits: [{ action: 'colour', value: '#e8c25a' }] }
  ctx.upstream.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: JSON.stringify(plan) } }] }))
  const response = await onRequestPost(ctx)
  expect(await response.json()).toEqual(plan)
  const [url, options] = ctx.upstream.mock.calls[1]
  expect(url).toBe('https://openrouter.ai/api/v1/chat/completions')
  expect(options.headers.Authorization).toBe('Bearer private-key')
  expect(options.body).not.toContain('simulated')
  expect(JSON.parse(options.body).response_format.json_schema.strict).toBe(true)
})

it('does not pay for requests without access or over quota', async () => {
  const denied = mockRequest()
  denied.env.MOTION_AI_USERS = 'other'
  expect((await onRequestPost(denied)).status).toBe(403)
  expect(denied.upstream).toHaveBeenCalledTimes(1)
  const limited = mockRequest()
  limited.first.mockResolvedValue(null)
  expect((await onRequestPost(limited)).status).toBe(429)
  expect(limited.upstream).toHaveBeenCalledTimes(1)
  const anonymous = mockRequest()
  anonymous.request.headers.delete('Authorization')
  expect((await onRequestPost(anonymous)).status).toBe(401)
  expect(anonymous.upstream).not.toHaveBeenCalled()
})

it('fails closed on a malformed provider response', async () => {
  const ctx = mockRequest()
  ctx.upstream.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: '{"message":"done","edits":[{"action":"delete","value":"all"}]}' } }] }))
  expect((await onRequestPost(ctx)).status).toBe(502)
})

it('requires a verified match to use an email invitation', async () => {
  for (const [email, verified, expected] of [['editor@example.com', false, 403], ['other@example.com', true, 403], ['Editor@Example.com', true, 200]] as const) {
    const ctx = mockRequest()
    ctx.env.MOTION_AI_USERS = 'email:editor@example.com'
    ctx.upstream.mockReset().mockResolvedValueOnce(Response.json({ users: [{ localId: 'tester', email, emailVerified: verified }] }))
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: '{"message":"Ready","edits":[]}' } }] }))
    expect((await onRequestPost(ctx)).status).toBe(expected)
    expect(ctx.first).toHaveBeenCalledTimes(expected === 200 ? 1 : 0)
  }
})
