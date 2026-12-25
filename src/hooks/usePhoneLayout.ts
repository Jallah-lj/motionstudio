import { useSyncExternalStore } from 'react'

/** The same width at which the styles move the tools under the canvas. */
const query = typeof window === 'undefined' ? undefined : window.matchMedia?.('(max-width: 700px)')

const subscribe = (listener: () => void) => {
  query?.addEventListener('change', listener)
  return () => query?.removeEventListener('change', listener)
}

/** Phones held upright: every button has a name, and rarely used ones wait in the More sheet. */
export const usePhoneLayout = (): boolean => useSyncExternalStore(subscribe, () => query?.matches ?? false, () => false)
