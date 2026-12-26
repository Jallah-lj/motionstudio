import { create } from 'zustand'

interface SectionState {
  /** Which sections of the properties the user opened or closed, kept while they move between layers. */
  open: Readonly<Record<string, boolean>>
  setOpen: (id: string, open: boolean) => void
}

export const useSectionStore = create<SectionState>()((set) => ({
  open: {},
  setOpen: (id, open) => set((state) => ({ open: { ...state.open, [id]: open } })),
}))
