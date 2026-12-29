import type { ImageAsset, Layer } from './types'

/** Objects and materials for templates, modelled and rendered for MotionStudio. `hole` is where a frame shows the user's picture. */
export const PROPS = {
  billboard: { width: 1400, height: 1080, hole: { x: 75, y: 95, width: 1250, height: 650 } },
  brick: { width: 720, height: 1280 },
  cake: { width: 900, height: 760 },
  candle: { width: 420, height: 900 },
  cassette: { width: 1100, height: 720 },
  clapper: { width: 900, height: 860 },
  cork: { width: 720, height: 1280 },
  crescent: { width: 760, height: 800 },
  diya: { width: 860, height: 520 },
  dumbbell: { width: 900, height: 480 },
  fanous: { width: 560, height: 1060 },
  football: { width: 700, height: 700 },
  frame: { width: 960, height: 1160, hole: { x: 155, y: 155, width: 650, height: 850 } },
  gift: { width: 760, height: 820 },
  headphones: { width: 900, height: 900 },
  heart: { width: 700, height: 760 },
  key: { width: 860, height: 460 },
  kraft: { width: 720, height: 1280 },
  lantern: { width: 640, height: 960 },
  laptop: { width: 1500, height: 960, hole: { x: 210, y: 50, width: 1080, height: 685 } },
  leaf: { width: 560, height: 760 },
  marble: { width: 720, height: 1280 },
  marigold: { width: 620, height: 620 },
  mic: { width: 620, height: 1060 },
  newsprint: { width: 720, height: 1280 },
  paper: { width: 720, height: 1280 },
  phone: { width: 620, height: 1240, hole: { x: 50, y: 60, width: 520, height: 1120 } },
  plane: { width: 960, height: 620 },
  pumpkin: { width: 860, height: 800 },
  rocket: { width: 620, height: 1160 },
  scratches: { width: 720, height: 1280 },
  stick: { width: 160, height: 520 },
  stone: { width: 720, height: 1280 },
  torn: { width: 1080, height: 160 },
  trophy: { width: 860, height: 980 },
  tv: { width: 1100, height: 1020, hole: { x: 128, y: 343, width: 624, height: 534 } },
  wood: { width: 720, height: 1280 },
} as const satisfies Record<string, { width: number; height: number; hole?: { x: number; y: number; width: number; height: number } }>
export type PropId = keyof typeof PROPS
export type FrameId = { [K in PropId]: (typeof PROPS)[K] extends { hole: object } ? K : never }[PropId]

const FILES = import.meta.glob<string>('../assets/props/*.webp', { eager: true, query: '?url', import: 'default' })

/** The picture itself is a file of the app until a project is started with it; see `embedPictures`. */
export function propAsset(id: PropId): ImageAsset {
  const { width, height } = PROPS[id]
  return { id: `prop-${id}`, name: id, mimeType: 'image/webp', width, height, dataUrl: FILES[`../assets/props/${id}.webp`] }
}

export const isPropAsset = (assetId: string): boolean => assetId.startsWith('prop-')

/** Every object of the app that these layers show. */
export function propAssetsOf(layers: readonly Layer[]): ImageAsset[] {
  const ids = new Set(layers.flatMap((layer) => (layer.type === 'image' && isPropAsset(layer.assetId) ? [layer.assetId.slice(5) as PropId] : [])))
  return [...ids].map(propAsset)
}
