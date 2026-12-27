import { requestSchema } from '../../src/motion-ai/contract'
import { complete, result } from '../../server/openrouter'

interface Environment {
  OPENROUTER_API_KEY?: string
  OPENROUTER_MODEL?: string
  FIREBASE_API_KEY?: string
  MOTION_AI_USERS?: string
  MOTION_AI_USAGE?: {
    prepare(sql: string): { bind(...values: (string | number)[]): { first(): Promise<unknown> } }
  }
}

export async function onRequestPost({ request, env }: { request: Request; env: Environment }) {
  const { OPENROUTER_API_KEY: key, FIREBASE_API_KEY: firebase, MOTION_AI_USAGE: usage, MOTION_AI_USERS: users } = env
  if (!key || !firebase || !usage || !users) return result(503)
  if (request.headers.get('Origin') !== new URL(request.url).origin) return result(403)
  const token = request.headers.get('Authorization')?.match(/^Bearer ([\w.-]{1,8192})$/)?.[1]
  if (!token) return result(401)
  if (!request.headers.get('content-type')?.startsWith('application/json')) return result(415)
  if (Number(request.headers.get('content-length') ?? Infinity) > 16384) return result(413)
  const input = requestSchema.safeParse(await request.json().catch(() => null))
  if (!input.success) return result(400)
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(30000)])
  try {
    const account = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(firebase), {
      method: 'POST', body: JSON.stringify({ idToken: token }), headers: { 'Content-Type': 'application/json' }, signal,
    })
    if (!account.ok) return result(401)
    const user = (await account.json()).users?.[0]
    if (!user?.localId || user.disabled) return result(401)
    const allowed = users.split(',').map(value => value.trim()).filter(Boolean)
    // Email-based invitations require proof of ownership. Firebase UIDs are case-sensitive.
    const invited = typeof user.email === 'string' && allowed.some(value =>
      value.startsWith('email:') && value.slice(6).toLowerCase() === user.email.toLowerCase())
    if (!allowed.includes(user.localId)) {
      if (!invited) return result(403)
      if (user.emailVerified !== true) return result(403, { reason: 'verification' })
    }

    // Atomic quota shared by all edge locations. Store only the current day's counter per account.
    const permit = await usage.prepare(
      'INSERT INTO ai_usage (uid, day, calls) VALUES (?, ?, 1) ON CONFLICT(uid) DO UPDATE SET ' +
      'day=excluded.day, calls=CASE WHEN day=excluded.day THEN calls+1 ELSE 1 END ' +
      'WHERE day<>excluded.day OR calls<30 RETURNING calls',
    ).bind(user.localId, Math.floor(Date.now() / 86400000)).first()
    if (!permit) return result(429)

    return complete(input.data, key, env.OPENROUTER_MODEL, signal)
  } catch {
    return result(signal.aborted ? 504 : 502)
  }
}
