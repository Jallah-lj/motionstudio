import { create } from 'zustand'
import type { EditItem } from '../engine/auto-edit'
import type { EditStyleId } from '../engine/edit-styles'
import type { AudioAsset } from '../engine/types'
import { createId } from '../utils/id'

export interface PickedItem {
  key: string
  item: EditItem
}

interface Draft {
  items: PickedItem[]
  style: EditStyleId
  sizeId: string
  /** Null lets the number of pictures decide. */
  seconds: number | null
  /** 'new' or 'new:' and a kind of music for a song written for this video, the id of a built-in loop or of a song in the project, 'own' or 'none'. Null until something is chosen. */
  song: string | null
  ownSong: AudioAsset | null
  title: string
  ending: string
  keepSound: boolean
  /** Sound effects on the cuts. */
  effects: boolean
  /** Looks at the pictures first, to choose the best and to keep people in view. */
  smart: boolean
}

/** What was chosen for an automatic edit. It stays while the app is open, so the same pictures can be tried in another style. */
export interface AutoEditState extends Draft {
  /** The videos made from this choice. */
  made: { projectId: string; style: EditStyleId }[]
  /** The offer to try another style was put away. */
  offerHidden: boolean
  change: (draft: Partial<Draft>) => void
  addItems: (items: readonly EditItem[]) => void
  finished: (projectId: string) => void
  hideOffer: () => void
  /** Empties the choice for another occasion, keeping style and size. */
  clear: () => void
}

const EMPTY = { items: [], ownSong: null, song: null, title: '', ending: '', keepSound: false, made: [], offerHidden: false } satisfies Partial<AutoEditState>

export const useAutoEditStore = create<AutoEditState>()((set) => ({
  ...EMPTY,
  smart: true,
  effects: true,
  style: 'celebration',
  sizeId: 'reel',
  seconds: null,

  change: (draft) => set(draft),
  addItems: (items) => set((state) => ({ items: [...state.items, ...items.map((item) => ({ key: createId(), item }))] })),
  finished: (projectId) => set((state) => ({ made: [...state.made.filter((made) => made.projectId !== projectId), { projectId, style: state.style }], offerHidden: false })),
  hideOffer: () => set({ offerHidden: true }),
  clear: () => set(EMPTY),
}))
