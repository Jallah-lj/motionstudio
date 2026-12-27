import { readPlan } from './contract'
import type { RequestData } from './contract'

export function isLocalServer() {
  return ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
}

export async function askOpenRouter(input: RequestData, signal: AbortSignal) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (!isLocalServer()) {
    const { getAuth } = await import('firebase/auth')
    const token = await getAuth().currentUser?.getIdToken()
    if (!token) throw Error('Sign in to use OpenRouter.')
    headers.Authorization = 'Bearer ' + token
  }
  const response = await fetch('/api/motion', {
    method: 'POST', headers,
    body: JSON.stringify(input), signal: AbortSignal.any([signal, AbortSignal.timeout(35000)]),
  })
  if (response.status === 403 && (await response.json().catch(() => null))?.reason === 'verification')
    throw Error('Verify your email in the account menu, then try Cloud again.')
  const errors: Record<number, string> = {
    401: 'Sign in again to use OpenRouter.',
    403: 'This account does not have cloud access yet.',
    429: 'Today’s cloud limit is reached. You can still use local commands.',
    502: 'OpenRouter didn’t return a usable plan. Try a shorter request.',
    504: 'OpenRouter timed out. Try again or switch to Local.',
  }
  if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json'))
    throw Error(errors[response.status] ?? 'Cloud editing is not configured here. Choose Local to continue.')
  return readPlan(await response.json())
}
