import { create } from 'zustand'

/** How the timeline behaves, remembered on this device. It is a way of working, not part of any project. */
interface TimelineState {
  /** Clips stay joined: deleting, trimming and moving one takes the others along. */
  magnetic: boolean
  toggleMagnetic: () => void
  /** Frame at which a dragged edge has snapped or a clip will be dropped. */
  guide: { frame: number; kind: 'snap' | 'drop' } | null
  setGuide: (guide: TimelineState['guide']) => void
  /** The clip whose end is being dragged, as long as it would be now. The canvas shows it like this. */
  trimming: { id: string; inFrame: number; outFrame: number } | null
  setTrimming: (trimming: TimelineState['trimming']) => void
  /** True for a moment after clips closed up, so that they glide instead of jump. */
  settling: boolean
  settle: () => void
}

const KEY = 'motionstudio:magnetic-timeline'
const SETTLE_MS = 320
let timer: ReturnType<typeof setTimeout> | undefined

function remembered(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on'
  } catch {
    return false
  }
}

export const useTimelineStore = create<TimelineState>()((set, get) => ({
  magnetic: remembered(),
  toggleMagnetic: () => {
    const magnetic = !get().magnetic
    set({ magnetic })
    try {
      localStorage.setItem(KEY, magnetic ? 'on' : 'off')
    } catch {
      // It then only lasts until the page is closed.
    }
  },
  guide: null,
  setGuide: (guide) => {
    const now = get().guide
    if (now?.frame !== guide?.frame || now?.kind !== guide?.kind) set({ guide })
  },
  trimming: null,
  setTrimming: (trimming) => set({ trimming }),
  settling: false,
  settle: () => {
    clearTimeout(timer)
    set({ settling: true })
    timer = setTimeout(() => set({ settling: false }), SETTLE_MS)
  },
}))
