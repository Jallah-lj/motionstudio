import type { ImageAsset } from '../engine/types'

export function loadPicture(asset: ImageAsset): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('The photo could not be read.'))
    image.src = asset.dataUrl
  })
}
