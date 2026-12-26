import { create } from 'zustand'

/** Sizes the user chose. A missing size means the layout's own default. */
export interface PanelSizes {
  /** Width of the properties and layers column, in pixels. */
  inspectorWidth?: number
  /** Height of the timeline, in pixels. */
  timelineHeight?: number
  /** Part of the inspector's height used by the properties, from 0 to 1. */
  propertiesShare?: number
}

export type PanelSizeKey = keyof PanelSizes

const STORAGE_KEY = 'motionstudio:panels'
const LAYERS_KEY = 'motionstudio:layers-open'
const LARGEST: Record<PanelSizeKey, number> = { inspectorWidth: 10_000, timelineHeight: 10_000, propertiesShare: 1 }

/** Keeps only sensible numbers, so damaged storage can never break the layout. */
export function parsePanelSizes(json: string | null): PanelSizes {
  let saved: unknown
  try {
    saved = JSON.parse(json ?? '{}')
  } catch {
    return {}
  }
  if (typeof saved !== 'object' || saved === null) return {}
  const values = new Map<string, unknown>(Object.entries(saved))
  const sizes: PanelSizes = {}
  for (const key of Object.keys(LARGEST) as PanelSizeKey[]) {
    const value = values.get(key)
    if (typeof value === 'number' && value > 0 && value <= LARGEST[key]) sizes[key] = value
  }
  return sizes
}

function readSizes(): PanelSizes {
  try {
    return parsePanelSizes(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    return {}
  }
}

/** Folded away at first: the timeline lists the same layers, and the settings above need the room. */
function readLayersOpen(): boolean {
  try {
    return window.localStorage.getItem(LAYERS_KEY) === 'true'
  } catch {
    return false
  }
}

interface PanelState {
  /** Whether the list of layers is unfolded. Remembered on this device. */
  layersOpen: boolean
  setLayersOpen: (open: boolean) => void
  sizes: PanelSizes
  /** Changes a size on screen; `undefined` goes back to the default. */
  setSize: (key: PanelSizeKey, size: number | undefined) => void
  /** Remembers the current sizes on this device. */
  saveSizes: () => void
}

export const usePanelStore = create<PanelState>()((set, get) => ({
  layersOpen: readLayersOpen(),
  setLayersOpen: (layersOpen) => {
    set({ layersOpen })
    try {
      window.localStorage.setItem(LAYERS_KEY, String(layersOpen))
    } catch {
      // It still applies until the page closes.
    }
  },
  sizes: readSizes(),
  setSize: (key, size) => set((state) => ({ sizes: { ...state.sizes, [key]: size } })),
  saveSizes: () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(get().sizes))
    } catch {
      // The sizes still apply until the page closes.
    }
  },
}))
