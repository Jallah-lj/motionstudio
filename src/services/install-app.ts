import { useSyncExternalStore } from 'react'
import { useEditorStore } from '../stores/editor-store'
import { isPhone } from '../utils/download'
import { canInstallDesktopApp, getDesktop } from './desktop'

/** Chrome's own install question. Not part of the DOM types because only some browsers have it. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/**
 * How the app gets onto the home screen here: the browser asks by itself, or the user
 * needs steps. Browsers inside other apps can't do it at all, so those come first.
 */
export type InstallWay = 'prompt' | 'iphone' | 'android' | 'other-browser'

export function installWay(userAgent: string, touchPoints: number, canPrompt: boolean): InstallWay | null {
  const phone = /iPhone|iPad|iPod|Android/.test(userAgent)
  if (phone && /FBAN|FBAV|FB_IAB|Instagram|Messenger|TikTok|musical_ly|BytedanceWebview|Snapchat|Line\/|; wv\)/i.test(userAgent)) return 'other-browser'
  if (canPrompt) return 'prompt'
  // iPads call themselves Macs, but no Mac has a touch screen.
  if (/iPhone|iPad|iPod/.test(userAgent) || (userAgent.includes('Macintosh') && touchPoints > 1)) return 'iphone'
  return userAgent.includes('Android') ? 'android' : null
}

let question: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
const setQuestion = (next: InstallPromptEvent | null) => {
  question = next
  for (const listener of listeners) listener()
}

const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true)

const currentWay = (): InstallWay | null =>
  // Windows gets the full desktop app instead.
  getDesktop() || isInstalled() || canInstallDesktopApp() ? null : installWay(navigator.userAgent, navigator.maxTouchPoints, question !== null)

export function useInstallWay(): InstallWay | null {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, currentWay)
}

/** Shows the browser's question, or the steps where there is none. */
export async function installApp(): Promise<void> {
  if (currentWay() !== 'prompt' || !question) {
    useEditorStore.getState().setProjectDialog('install')
    return
  }
  const asked = question
  // It can only be used once; the browser sends a new one if the user may be asked again.
  setQuestion(null)
  await asked.prompt()
}

/** Call once at startup: the browser announces only once, early, that it can install the app. */
export function startInstallSupport(): void {
  if (getDesktop() || !import.meta.env.PROD) return
  // Asks the phone not to clear saved projects when it runs low on space.
  if (isPhone()) void navigator.storage?.persist?.().catch(() => undefined)
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    setQuestion(event as InstallPromptEvent)
  })
  window.addEventListener('appinstalled', () => {
    setQuestion(null)
    useEditorStore.getState().notify('success', 'MotionStudio is installed. Open it from your home screen.')
  })
  // Without it the app works as before, only not offline.
  if ('serviceWorker' in navigator) window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined))
}
