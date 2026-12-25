import { readFirebaseConfig } from './cloud/firebase-config'
import { getDesktop } from './desktop'
import { describeDevice } from './problem-report'

/**
 * Daily totals that show whether the app is used and where it fails. Each one
 * is a number that goes up by one. Nothing says who it was: no names, no ids,
 * no addresses, nothing about projects, and nothing is written to be read back
 * on the device except the date of the last visit. Only the owner of the
 * Firebase project can read the totals. firestore.rules has the same names.
 */
export const COUNTS = ['visits', 'newPeople', 'phones', 'computers', 'homeScreenApp', 'windowsApp', 'autoEdits', 'exports', 'exportsFailed'] as const
export type Count = (typeof COUNTS)[number]

const LAST_VISIT = 'motionstudio:last-visit'

/** The request that adds one to each of the totals of a day. */
export function countRequest(projectId: string, day: string, counts: readonly Count[]) {
  const document = `projects/${projectId}/databases/(default)/documents/usage/${day}`
  return {
    url: `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:commit`,
    body: { writes: [{ transform: { document, fieldTransforms: counts.map((fieldPath) => ({ fieldPath, increment: { integerValue: '1' } })) } }] },
  }
}

/** The day everywhere, so that one day has one set of totals. */
const today = (now: Date) => now.toISOString().slice(0, 10)

/** People who ask not to be tracked aren't counted either, although this follows nobody. */
function allowed(): boolean {
  const { globalPrivacyControl, doNotTrack, webdriver } = navigator as Navigator & { globalPrivacyControl?: boolean }
  const developing = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !getDesktop()
  return !developing && !webdriver && !globalPrivacyControl && doNotTrack !== '1'
}

/** Adds one, if it can. A failure is of no concern to the user. */
export function count(...counts: Count[]): void {
  const config = readFirebaseConfig()
  if (!config || !allowed() || !navigator.onLine) return
  const { url, body } = countRequest(config.projectId, today(new Date()), counts)
  // Goes on after the page is closed, and never holds up anything else.
  void fetch(url, { method: 'POST', keepalive: true, credentials: 'omit', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) }).catch(() => undefined)
}

/** What a visit adds to: once a day for each device. */
export function visitCounts(lastVisit: string | null, day: string, device: { phone: boolean; installed: boolean; desktopApp: boolean }): Count[] {
  if (lastVisit === day) return []
  const kind: Count = device.phone ? 'phones' : 'computers'
  return ['visits', kind, ...(lastVisit ? [] : (['newPeople'] as const)), ...(device.desktopApp ? (['windowsApp'] as const) : device.installed ? (['homeScreenApp'] as const) : [])]
}

export function countVisit(): void {
  try {
    if (!allowed()) return
    const day = today(new Date())
    const kind = describeDevice(navigator.userAgent, navigator.maxTouchPoints)
    const counts = visitCounts(localStorage.getItem(LAST_VISIT), day, { phone: !kind.startsWith('Computer'), installed: window.matchMedia('(display-mode: standalone)').matches, desktopApp: getDesktop() !== null })
    if (counts.length === 0) return
    localStorage.setItem(LAST_VISIT, day)
    count(...counts)
  } catch {
    // Without storage every visit would look like a new one, so it isn't counted.
  }
}
