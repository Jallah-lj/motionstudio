import { createLayer } from '../engine/project-factory'
import { FONTS } from '../engine/text-styles'
import type { ImageAsset, Layer, LayerPatch, TextLayer } from '../engine/types'
import type { Brand } from '../stores/brand-store'
import { encodePicture, fitWithin, importImageFile } from './image-import'
import type { ImageImportResult } from './image-import'
import { loadPicture } from './load-picture'

/** Sharp in any video, small enough to keep with the other settings. */
const LOGO_SIDE = 720
/** Share of the shorter side of the canvas. */
const LOGO_SHARE = 0.22
const MARGIN_SHARE = 0.05
/** Text at least this large compared with the largest counts as a title. */
const TITLE_SHARE = 0.6

export async function importLogo(file: File): Promise<ImageImportResult> {
  const result = await importImageFile(file)
  if (!result.ok || Math.max(result.asset.width, result.asset.height) <= LOGO_SIDE) return result
  const size = fitWithin(result.asset.width, result.asset.height, LOGO_SIDE)
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext('2d')
  if (!context) return result
  context.imageSmoothingQuality = 'high'
  context.drawImage(await loadPicture(result.asset), 0, 0, size.width, size.height)
  return encodePicture(canvas, result.asset.name, result.asset.mimeType !== 'image/jpeg')
}

/** Top right corner, clear of the edges. */
export function logoBounds(logo: Pick<ImageAsset, 'width' | 'height'>, canvas: { width: number; height: number }) {
  const short = Math.min(canvas.width, canvas.height)
  const scale = (short * LOGO_SHARE) / Math.max(logo.width, logo.height)
  const width = Math.max(1, Math.round(logo.width * scale))
  const height = Math.max(1, Math.round(logo.height * scale))
  const margin = Math.round(short * MARGIN_SHARE)
  return { x: canvas.width - margin - width, y: margin, width, height }
}

export function createBrandText(kind: 'title' | 'text', brand: Brand, canvas: { width: number; height: number }): Layer {
  const fontSize = Math.max(12, Math.round(Math.min(canvas.width, canvas.height) * (kind === 'title' ? 0.11 : 0.055)))
  const width = Math.round(canvas.width * 0.84)
  const height = Math.ceil(fontSize * 1.2)
  const y = Math.round((canvas.height - height) / 2 + (kind === 'title' ? 0 : fontSize * 2.2))
  const layer = createLayer('text', { name: kind === 'title' ? 'Brand title' : 'Brand text', x: Math.round((canvas.width - width) / 2), y, width, height })
  const color = kind === 'title' ? brand.colors[0] : (brand.colors[1] ?? brand.colors[0])
  return {
    ...layer,
    text: kind === 'title' ? brand.name || 'Your title' : 'Your text',
    fontSize,
    align: 'center',
    fontStyle: kind === 'title' ? 'bold' : 'normal',
    fontFamily: kind === 'title' ? brand.titleFont : brand.textFont,
    ...(color ? { fill: color } : {}),
  } as TextLayer
}

/** Changes the fonts of all text to the brand's: the largest gets the title font. Stickers are text too, but keep theirs. */
export function brandFontPatches(layers: readonly Layer[], brand: Brand): Map<string, LayerPatch> {
  const texts = layers.filter((layer): layer is TextLayer => layer.type === 'text' && !layer.locked && !/emoji/i.test(layer.fontFamily))
  const largest = Math.max(0, ...texts.map((layer) => layer.fontSize))
  return new Map(
    texts
      .map((layer) => [layer.id, layer.fontSize >= largest * TITLE_SHARE ? brand.titleFont : brand.textFont, layer.fontFamily] as const)
      .filter(([, next, before]) => next !== before)
      .map(([id, fontFamily]) => [id, { fontFamily }]),
  )
}

export const fontLabel = (family: string) => FONTS.find((font) => font.family === family)?.label ?? family.split(',')[0]
