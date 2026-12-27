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
    if (!token) throw Error('Please sign in again to ask a new question.')
    headers.Authorization = 'Bearer ' + token
  }
  const response = await fetch('/api/motion', {
    method: 'POST', headers,
    body: JSON.stringify(input), signal: AbortSignal.any([signal, AbortSignal.timeout(35000)]),
  })
  if (response.status === 403 && (await response.json().catch(() => null))?.reason === 'verification')
    throw Error('Verify your email in the account menu, then send your question again.')
  const errors: Record<number, string> = {
    401: 'Please sign in again, then ask me once more.',
    403: 'On this account I can only follow short requests for now, like “cut the first 3 seconds” or “make the title bigger”.',
    429: 'We’ve talked a lot today, so I can only follow short requests until tomorrow. Try “make it brighter” or “add a title”.',
    502: 'I got stuck on that one. Could you say it another way, or ask for one change at a time?',
    504: 'That took too long, sorry. Please send it again.',
  }
  if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json'))
    throw Error(errors[response.status] ?? 'I can’t answer that one right now, but I can follow short requests, like “add a title” or “make it brighter”.')
  return readPlan(await response.json())
}
