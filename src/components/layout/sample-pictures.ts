import collection from '../../assets/samples/collection.webp'
import creamPerfume from '../../assets/samples/perfume-cream.webp'
import noirPerfume from '../../assets/samples/perfume-noir.webp'
import serum from '../../assets/samples/serum-emerald.webp'
import type { ImageAsset } from '../../engine/types'

/** Product photos, rendered for MotionStudio, shown in the style previews until people add their own pictures. */
export const SAMPLE_PICTURES: ImageAsset[] = [noirPerfume, serum, collection, creamPerfume].map((dataUrl, index) => ({ id: `sample-${index}`, name: `Sample ${index + 1}`, mimeType: 'image/webp', width: 560, height: 700, dataUrl }))
