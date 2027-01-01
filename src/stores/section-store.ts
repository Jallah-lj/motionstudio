import { create } from 'zustand'
import type { Layer } from '../engine/types'

export type PropertyPart = 'text' | 'basic' | 'speed' | 'audio' | 'look' | 'retouch' | 'cutout' | 'motion'

interface SectionState {
  /** Which sections of the properties the user opened or closed, kept while they move between layers. */
  open: Readonly<Record<string, boolean>>
  setOpen: (id: string, open: boolean) => void
  /** The part of the properties last chosen for each kind of layer. */
  parts: Partial<Record<Layer['type'], PropertyPart>>
  setPart: (type: Layer['type'], part: PropertyPart) => void
}

export const useSectionStore = create<SectionState>()((set) => ({
  open: {},
  setOpen: (id, open) => set((state) => ({ open: { ...state.open, [id]: open } })),
  parts: {},
  setPart: (type, part) => set((state) => ({ parts: { ...state.parts, [type]: part } })),
}))
