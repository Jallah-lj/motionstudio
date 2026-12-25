import { IMAGE_MIME_TYPES, LIMITS } from '../engine/types'
import type { ImageAsset, ImageMimeType } from '../engine/types'
import { createId } from '../utils/id'

/**
 * Turns a user-chosen file into a safe ImageAsset.
 *
 * The browser decodes the file as a bitmap (no script, no SVG), we draw it to
 * a canvas and re-encode it ourselves. Only our own re-encoded pixels are
 * stored, so metadata and any crafted file structure are discarded.
 */

const ACCEPTED_INPUT_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const
export const IMAGE_ACCEPT_ATTRIBUTE = ACCEPTED_INPUT_TYPES.join(',')

export type ImageImportResult = { ok: true; asset: ImageAsset } | { ok: false; error: string; blank?: boolean }

export function validateImageFile(file: Pick<File, 'type' | 'size' | 'name'>): string | null {
  if (!(ACCEPTED_INPUT_TYPES as readonly string[]).includes(file.type)) {
    return 'Unsupported image type. Use PNG, JPEG, WebP or GIF.'
  }
  if (file.size === 0) return 'The image file is empty.'
  if (file.size > LIMITS.maxImportImageBytes) return 'Image is too large (max 15 MB).'
  return null
}

/** Scales (width, height) down to fit within `max` on both axes, preserving aspect ratio. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Display name from a filename: extension stripped, control characters removed. */
export function imageNameFromFile(fileName: string): string {
  const base = [...fileName.replace(/\.[^.]+$/, '')]
    .filter((char) => char.charCodeAt(0) > 0x1f && char.charCodeAt(0) !== 0x7f)
    .join('')
    .trim()
  return (base || 'Image').slice(0, 80)
}

function encode(canvas: HTMLCanvasElement, preferAlpha: boolean, quality: number): { url: string; mime: ImageMimeType } {
  const webp = canvas.toDataURL('image/webp', quality)
  if (webp.startsWith('data:image/webp;')) return { url: webp, mime: 'image/webp' }
  // Browsers without WebP encoding fall back to PNG (alpha) or JPEG (opaque).
  if (preferAlpha) return { url: canvas.toDataURL('image/png'), mime: 'image/png' }
  return { url: canvas.toDataURL('image/jpeg', quality), mime: 'image/jpeg' }
}

export async function importImageFile(file: File): Promise<ImageImportResult> {
  const invalid = validateImageFile(file)
  if (invalid) return { ok: false, error: invalid }

  const name = imageNameFromFile(file.name)
  const alpha = file.type !== 'image/jpeg'
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    return { ok: false, error: 'The file could not be decoded as an image.' }
  }

  try {
    const result = encodePicture(bitmap, name, alpha)
    if (result.ok || !result.blank) return result
  } finally {
    bitmap.close()
  }
  // A browser short of memory can hand back an empty picture without saying so. The other way of decoding often still works.
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return encodePicture(image, name, alpha)
  } catch {
    return BLANK
  } finally {
    URL.revokeObjectURL(url)
  }
}

const BLANK = { ok: false, blank: true, error: 'The photo came out empty. Close other apps or tabs and add it again.' } as const

/** A photo covers its whole canvas, so a see-through spot in the middle means nothing was drawn. */
function isBlank(context: CanvasRenderingContext2D, { width, height }: { width: number; height: number }): boolean {
  return context.getImageData(Math.floor(width / 2), Math.floor(height / 2), 1, 1).data[3] === 0
}

/** Stores a picture, made smaller until the encoded result fits the per-asset storage budget. */
export function encodePicture(source: ImageBitmap | HTMLCanvasElement | HTMLImageElement, name: string, preferAlpha: boolean): ImageImportResult {
  const whole = source instanceof HTMLImageElement ? { width: source.naturalWidth, height: source.naturalHeight } : source
  let size = fitWithin(whole.width, whole.height, LIMITS.maxImageDimension)
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    // Kept in normal memory, as it is read back at once.
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return { ok: false, error: 'Image processing is not available in this browser.' }
    context.drawImage(source, 0, 0, size.width, size.height)
    if (!preferAlpha && isBlank(context, size)) return BLANK
    const { url, mime } = encode(canvas, preferAlpha, 0.86)
    if (url.length <= LIMITS.maxAssetDataUrlLength && (IMAGE_MIME_TYPES as readonly string[]).includes(mime)) {
      return { ok: true, asset: { id: createId(), name, mimeType: mime, width: size.width, height: size.height, dataUrl: url } }
    }
    size = fitWithin(size.width, size.height, Math.round(Math.max(size.width, size.height) * 0.7))
  }
  return { ok: false, error: 'The image is too detailed to store. Try a smaller image.' }
}
