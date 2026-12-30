import { useSyncExternalStore } from 'react'
import { create } from 'zustand'

const preference = () => window.matchMedia('(prefers-reduced-motion: reduce)')
const subscribe = (update: () => void) => {
  const media = preference()
  media.addEventListener('change', update)
  return () => media.removeEventListener('change', update)
}
const useOverride = create<boolean | null>(() => null)

/** Home and the Pro edits picker remember one playback choice for this session. */
export function useGalleryPlayback(): boolean {
  const reduced = useSyncExternalStore(subscribe, () => preference().matches)
  const override = useOverride()
  return override ?? !reduced
}

export const setGalleryPlayback = (playing: boolean) => useOverride.setState(playing, true)
