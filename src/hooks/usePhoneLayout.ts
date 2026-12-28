import { useSyncExternalStore } from 'react'

function mediaHook(condition: string): () => boolean {
  const query = typeof window === 'undefined' ? undefined : window.matchMedia?.(condition)
  const subscribe = (listener: () => void) => {
    query?.addEventListener('change', listener)
    return () => query?.removeEventListener('change', listener)
  }
  return () => useSyncExternalStore(subscribe, () => query?.matches ?? false, () => false)
}

/** Phones held upright: every button has a name, and rarely used ones wait in the More sheet. The styles move the tools under the canvas at the same width. */
export const usePhoneLayout = mediaHook('(max-width: 700px)')

/** The top bar only has room for the project's name when the account moves into the Projects menu. */
export const useSlimBar = mediaHook('(max-width: 430px)')
