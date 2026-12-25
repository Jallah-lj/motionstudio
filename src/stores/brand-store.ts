import { z } from 'zod'
import { create } from 'zustand'
import { imageAssetSchema } from '../engine/project-schema'
import { FONTS } from '../engine/text-styles'
import type { ImageAsset } from '../engine/types'

/** The user's own name, logo, colours and fonts. Kept on this device, apart from any project. */

export const MAX_BRAND_COLORS = 8
export const MAX_BRAND_NAME = 60
const STORAGE_KEY = 'motionstudio:brand'

const font = z.string().refine((family) => FONTS.some((known) => known.family === family))
const brandSchema = z.object({
  name: z.string().max(MAX_BRAND_NAME).catch(''),
  colors: z.array(z.string().regex(/^#[0-9a-f]{6}$/)).max(MAX_BRAND_COLORS).catch([]),
  titleFont: font.catch(FONTS[0].family),
  textFont: font.catch(FONTS[0].family),
  logo: imageAssetSchema.nullable().catch(null),
})

export interface Brand {
  name: string
  /** #rrggbb, the main colour first. */
  colors: readonly string[]
  titleFont: string
  textFont: string
  logo: ImageAsset | null
}

interface BrandState extends Brand {
  /** Returns false when the device has no room to remember it; it then lasts until the app closes. */
  update: (patch: Partial<Brand>) => boolean
}

const EMPTY: Brand = { name: '', colors: [], titleFont: FONTS[0].family, textFont: FONTS[0].family, logo: null }

export function parseBrand(text: string | null): Brand {
  if (!text) return EMPTY
  try {
    const result = brandSchema.safeParse(JSON.parse(text))
    return result.success ? result.data : EMPTY
  } catch {
    return EMPTY
  }
}

function load(): Brand {
  try {
    return parseBrand(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    return EMPTY
  }
}

export const useBrandStore = create<BrandState>()((set, get) => ({
  ...load(),
  update: (patch) => {
    set(patch)
    const { name, colors, titleFont, textFont, logo } = get()
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ name, colors, titleFont, textFont, logo }))
      return true
    } catch {
      return false
    }
  },
}))
