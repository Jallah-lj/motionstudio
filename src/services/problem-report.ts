import { getDesktop } from './desktop'

/** Everything a report contains. Nothing is added to it later, so the dialog can show exactly what is sent. */
export interface ProblemReport {
  message: string
  error: string
  device: string
  screen: string
  version: string
}

/** firestore.rules has the same limits. */
export const REPORT_LIMITS = { message: 1000, error: 500, device: 120, screen: 40, version: 40 } as const

export const PROBLEM_CATEGORIES = ['Exporting a video', 'Importing photos or videos', 'Editing and the timeline', 'Templates', '3D and effects', 'Sound and music', 'Saving and projects', 'Account and syncing', 'Motion AI', 'Something else'] as const
export type ProblemCategory = (typeof PROBLEM_CATEGORIES)[number]

/** What people write, in parts. Together with their headings they fit in one message, which is what the database takes. */
export interface ProblemDetails {
  category: ProblemCategory | ''
  what: string
  steps: string
  more: string
}
export const DETAIL_LIMITS = { what: 450, steps: 300, more: 150 } as const
const SHORTEST = 5

/** What still has to be filled in, by field. */
export function missingDetails({ category, what }: ProblemDetails, hasError: boolean): Partial<Record<'category' | 'what', string>> {
  return {
    ...(category ? {} : { category: 'Choose what it is about.' }),
    // The remembered error can speak for itself.
    ...(what.trim().length >= SHORTEST || (hasError && !what.trim()) ? {} : { what: 'Tell us in a few words what went wrong.' }),
  }
}

export function composeMessage({ category, what, steps, more }: ProblemDetails): string {
  return [[category && `[${category}]`, what.trim()].filter(Boolean).join(' '), steps.trim() && `Steps: ${steps.trim()}`, more.trim() && `Also: ${more.trim()}`].filter(Boolean).join('\n\n')
}

let lastError = ''

/** Error text without names of files or projects and without addresses, which could say something about the user. */
export function withoutPrivateNames(text: string): string {
  return text
    .replace(/\b(?:blob:|data:|file:|https?:)\S+/gi, '[address]')
    .replace(/[“"][^”"]*[”"]/g, '[name]')
    .replace(/^.*\.(?:jpe?g|png|webp|gif|svg|heic|avif|mp4|mov|webm|m4v|mp3|wav|m4a|ogg|aac|flac|json|motionstudio)(?=\W|$)/i, '[file]')
    .trim()
}

function describe(error: unknown): string {
  if (!(error instanceof Error)) return typeof error === 'string' ? error : ''
  const cause = error.cause instanceof Error ? ` (${error.cause.name}: ${error.cause.message})` : ''
  return `${error.name === 'Error' ? '' : `${error.name}: `}${error.message}${cause}`
}

/** Keeps the latest error on this device, in case the user wants to report it. */
export function rememberError(error: unknown): void {
  const text = withoutPrivateNames(describe(error)).slice(0, REPORT_LIMITS.error)
  if (text) lastError = text
}

export const latestError = (): string => lastError

/** Also remembers errors nobody handled. */
export function startErrorMemory(): void {
  window.addEventListener('error', (event) => rememberError(event.error))
  window.addEventListener('unhandledrejection', (event) => rememberError(event.reason))
}

/** Such as "iPhone, iOS 18.5, Safari 18". The browser's full description of itself is not needed. */
export function describeDevice(userAgent: string, touchPoints: number): string {
  const find = (pattern: RegExp) => pattern.exec(userAgent)?.[1]?.replaceAll('_', '.')
  const ipad = userAgent.includes('iPad') || (userAgent.includes('Macintosh') && touchPoints > 1)
  const kind = userAgent.includes('iPhone') ? 'iPhone' : ipad ? 'iPad' : userAgent.includes('Android') ? 'Android phone or tablet' : 'Computer'
  const ios = find(/OS (\d+(?:_\d+)?)[\d_]* like Mac/)
  const android = find(/Android (\d+(?:\.\d+)?)/)
  const system = ios ? `iOS ${ios}` : android ? `Android ${android}` : userAgent.includes('Windows') ? 'Windows' : userAgent.includes('Macintosh') && !ipad ? 'macOS' : userAgent.includes('Linux') ? 'Linux' : ''
  const browsers: [string, RegExp][] = [
    ['MotionStudio for Windows', /Electron\/(\d+)/],
    ['Facebook', /FB[AI]V\/(\d+)/],
    ['Edge', /Edg(?:e|A|iOS)?\/(\d+)/],
    ['Samsung Internet', /SamsungBrowser\/(\d+)/],
    ['Opera', /OPR\/(\d+)/],
    ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
    ['Chrome', /(?:Chrome|CriOS)\/(\d+)/],
    ['Safari', /Version\/(\d+)/],
  ]
  const browser = browsers.map(([name, pattern]) => [name, find(pattern)]).find(([, version]) => version)
  return [kind, system, browser?.join(' ')].filter(Boolean).join(', ').slice(0, REPORT_LIMITS.device)
}

export function createReport(message: string, includeError: boolean): ProblemReport {
  const installed = !getDesktop() && window.matchMedia('(display-mode: standalone)').matches
  const device = describeDevice(navigator.userAgent, navigator.maxTouchPoints)
  return {
    message: message.trim().slice(0, REPORT_LIMITS.message),
    error: includeError ? lastError : '',
    device: (installed ? `${device}, home screen app` : device).slice(0, REPORT_LIMITS.device),
    screen: `${window.innerWidth} × ${window.innerHeight}`,
    version: __APP_BUILD__,
  }
}

const HOUR = 3_600_000

/**
 * Reports need no account, so the database only has room for this many each hour. It keeps
 * somebody from filling it up. The hour and the place in it are the report's id.
 */
export const REPORTS_PER_HOUR = 100

export function reportId(now = Date.now(), random = Math.random()): string {
  return `${Math.floor(now / HOUR)}-${Math.floor(random * REPORTS_PER_HOUR)}`
}
