import { useEffect, useState } from 'react'
import type { EditItem } from '../../engine/auto-edit'
import type { ImageAsset } from '../../engine/types'
import { firstPicture } from '../../render/video-thumbnails'
import { loadPicture } from '../../services/load-picture'
import { SAMPLE_PICTURES } from './sample-pictures'

/** Enough to see the changes of picture, and light on phones. */
const SHOWN = 4
const PICTURE_SIDE = 480

export interface PreviewPictures {
  assets: ImageAsset[]
  images: Map<string, CanvasImageSource>
}

/** Small copies of the first pictures, shared by all previews. */
async function smallCopies(items: readonly EditItem[]): Promise<PreviewPictures> {
  const shown: PreviewPictures = { assets: [], images: new Map() }
  for (const item of items) {
    const { id, name, width, height } = item.asset
    if (shown.images.has(id)) continue
    try {
      const picture = item.kind === 'photo' ? await loadPicture(item.asset) : await firstPicture(item.asset, PICTURE_SIDE)
      if (!picture) continue
      const scale = Math.min(1, PICTURE_SIDE / Math.min(width, height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      canvas.getContext('2d')?.drawImage(picture, 0, 0, canvas.width, canvas.height)
      shown.assets.push({ id, name, mimeType: 'image/png', width, height, dataUrl: '' })
      shown.images.set(id, canvas)
    } catch (error) {
      console.warn('No preview of a picture', error)
    }
  }
  return shown
}

const samples = () => smallCopies(SAMPLE_PICTURES.map((asset) => ({ kind: 'photo', asset })))
const NOTHING: readonly { key: string; item: EditItem }[] = []

/** The user's first pictures, or samples as long as there are none. */
export function usePreviewPictures(items: readonly { key: string; item: EditItem }[] = NOTHING): PreviewPictures | null {
  const [shown, setShown] = useState<PreviewPictures | null>(null)
  const first = items.slice(0, SHOWN)
  const key = first.map((picked) => picked.key).join()
  useEffect(() => {
    let active = true
    void (first.length > 0 ? smallCopies(first.map(({ item }) => item)) : samples())
      .then((copies) => (copies.assets.length > 0 ? copies : samples()))
      .then((copies) => active && setShown(copies))
    return () => {
      active = false
    }
    // The key says which pictures these are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return shown
}
