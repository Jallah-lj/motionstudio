import { create } from 'zustand'

/** Which layers are selected. Order matters: the last id is the "primary" selection. */
export interface SelectionStoreState {
  selectedIds: string[]
  select: (id: string, options?: { additive?: boolean }) => void
  setSelection: (ids: readonly string[]) => void
  clearSelection: () => void
  /** Drops ids that no longer exist (after delete, undo, project switch). */
  pruneSelection: (existingIds: ReadonlySet<string>) => void
}

export const useSelectionStore = create<SelectionStoreState>()((set) => ({
  selectedIds: [],
  select: (id, options = {}) =>
    set((state) => {
      if (!options.additive) {
        return state.selectedIds.length === 1 && state.selectedIds[0] === id ? state : { selectedIds: [id] }
      }
      return state.selectedIds.includes(id)
        ? { selectedIds: state.selectedIds.filter((selected) => selected !== id) }
        : { selectedIds: [...state.selectedIds, id] }
    }),
  setSelection: (ids) => set({ selectedIds: [...new Set(ids)] }),
  clearSelection: () => set((state) => (state.selectedIds.length === 0 ? state : { selectedIds: [] })),
  pruneSelection: (existingIds) =>
    set((state) => {
      const kept = state.selectedIds.filter((id) => existingIds.has(id))
      return kept.length === state.selectedIds.length ? state : { selectedIds: kept }
    }),
}))

export const selectPrimarySelectedId = (state: SelectionStoreState): string | null =>
  state.selectedIds[state.selectedIds.length - 1] ?? null
