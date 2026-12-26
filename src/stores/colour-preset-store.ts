import { z } from 'zod'
import { create } from 'zustand'
import { sanitizeAdjust } from '../engine/layer-looks'
import { adjustSchema } from '../engine/project-schema'
import type { PictureAdjust } from '../engine/types'
import { createId } from '../utils/id'

/** Light and colour settings the user kept under a name. They stay on this device, apart from any project. */

export interface ColourPreset {
  id: string
  name: string
  adjust: PictureAdjust
}

export const MAX_PRESETS = 40
export const MAX_PRESET_NAME = 40
/** LUTs are large, and the browser gives all of the app's small settings a few megabytes together. */
const MOST_CHARACTERS = 2_000_000
const STORAGE_KEY = 'motionstudio:colour-presets'

const presetSchema = z.object({ id: z.string().min(1).max(64), name: z.string().min(1).max(MAX_PRESET_NAME), adjust: adjustSchema })

/** Damaged ones are left out; the others stay. */
export function parsePresets(text: string | null): ColourPreset[] {
  if (!text) return []
  try {
    const list: unknown = JSON.parse(text)
    if (!Array.isArray(list)) return []
    return list.slice(0, MAX_PRESETS).flatMap((item: unknown) => {
      const result = presetSchema.safeParse(item)
      return result.success ? [result.data] : []
    })
  } catch {
    return []
  }
}

function load(): ColourPreset[] {
  try {
    return parsePresets(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    return []
  }
}

interface PresetState {
  presets: readonly ColourPreset[]
  /** Newest first. Returns false when there is no room; nothing is kept then. */
  add: (name: string, adjust: PictureAdjust) => boolean
  remove: (id: string) => void
}

function store(presets: readonly ColourPreset[]): boolean {
  const text = JSON.stringify(presets)
  if (text.length > MOST_CHARACTERS) return false
  try {
    window.localStorage.setItem(STORAGE_KEY, text)
    return true
  } catch {
    return false
  }
}

export const useColourPresetStore = create<PresetState>()((set, get) => ({
  presets: load(),
  add: (name, adjust) => {
    const kept = sanitizeAdjust(adjust)
    if (!kept || get().presets.length >= MAX_PRESETS) return false
    const presets = [{ id: createId(), name: name.trim().slice(0, MAX_PRESET_NAME) || 'My look', adjust: kept }, ...get().presets]
    if (!store(presets)) return false
    set({ presets })
    return true
  },
  remove: (id) => {
    const presets = get().presets.filter((preset) => preset.id !== id)
    store(presets)
    set({ presets })
  },
}))
