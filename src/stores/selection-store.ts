import { create } from 'zustand'
import type { KeyframeRef } from '../engine/types'

const sameRef = (a: KeyframeRef, b: KeyframeRef) =>
  a.layerId === b.layerId && a.property === b.property && a.keyframeId === b.keyframeId

/**
 * Which layers and keyframes are selected. For layers, order matters: the
 * last id is the "primary" selection.
 */
export interface SelectionStoreState {
  selectedIds: string[]
  selectedKeyframes: KeyframeRef[]
  /** The selected sound clip. Selecting one clears the layers, and the other way round. */
  selectedAudioId: string | null
  selectAudio: (id: string | null) => void
  /** Replaces (or, with `additive`, toggles) the keyframe selection. */
  selectKeyframes: (refs: readonly KeyframeRef[], options?: { additive?: boolean }) => void
  clearKeyframeSelection: () => void
  select: (id: string, options?: { additive?: boolean }) => void
  setSelection: (ids: readonly string[]) => void
  clearSelection: () => void
  /** Drops ids that no longer exist (after delete, undo, project switch). */
  pruneSelection: (existingIds: ReadonlySet<string>) => void
  /** Drops keyframe refs that no longer exist. */
  pruneKeyframes: (exists: (ref: KeyframeRef) => boolean) => void
}

export const useSelectionStore = create<SelectionStoreState>()((set) => ({
  selectedIds: [],
  selectedKeyframes: [],
  selectedAudioId: null,
  selectAudio: (id) => set(id ? { selectedAudioId: id, selectedIds: [], selectedKeyframes: [] } : { selectedAudioId: null }),
  selectKeyframes: (refs, options = {}) =>
    set((state) => {
      if (!options.additive) return { selectedKeyframes: [...refs], selectedAudioId: null }
      const allSelected = refs.every((ref) => state.selectedKeyframes.some((selected) => sameRef(selected, ref)))
      if (allSelected) {
        return { selectedKeyframes: state.selectedKeyframes.filter((selected) => !refs.some((ref) => sameRef(selected, ref))) }
      }
      const additions = refs.filter((ref) => !state.selectedKeyframes.some((selected) => sameRef(selected, ref)))
      return { selectedKeyframes: [...state.selectedKeyframes, ...additions] }
    }),
  clearKeyframeSelection: () => set((state) => (state.selectedKeyframes.length === 0 ? state : { selectedKeyframes: [] })),
  pruneKeyframes: (exists) =>
    set((state) => {
      const kept = state.selectedKeyframes.filter(exists)
      return kept.length === state.selectedKeyframes.length ? state : { selectedKeyframes: kept }
    }),
  select: (id, options = {}) =>
    set((state) => {
      if (!options.additive) {
        return state.selectedIds.length === 1 && state.selectedIds[0] === id ? state : { selectedIds: [id], selectedAudioId: null }
      }
      return state.selectedIds.includes(id)
        ? { selectedIds: state.selectedIds.filter((selected) => selected !== id) }
        : { selectedIds: [...state.selectedIds, id], selectedAudioId: null }
    }),
  setSelection: (ids) => set({ selectedIds: [...new Set(ids)], selectedAudioId: null }),
  clearSelection: () => set((state) => (state.selectedIds.length === 0 && !state.selectedAudioId ? state : { selectedIds: [], selectedAudioId: null })),
  pruneSelection: (existingIds) =>
    set((state) => {
      const kept = state.selectedIds.filter((id) => existingIds.has(id))
      return kept.length === state.selectedIds.length ? state : { selectedIds: kept }
    }),
}))

export const selectPrimarySelectedId = (state: SelectionStoreState): string | null =>
  state.selectedIds[state.selectedIds.length - 1] ?? null
