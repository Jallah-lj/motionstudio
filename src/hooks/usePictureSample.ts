import { useEffect, useState } from 'react'
import type { ImageLayer, Project, VideoLayer } from '../engine/types'
import { videoAssetOf } from '../engine/video-operations'
import { firstPicture } from '../render/video-thumbnails'
import { loadPicture } from '../services/load-picture'

/** The shorter side of a sample. */
export const SAMPLE_SIDE = 132

/** A small copy of a layer's photo, or of the beginning of its video. */
export function usePictureSample(project: Project, layer: ImageLayer | VideoLayer | null): HTMLCanvasElement | null {
  const [sample, setSample] = useState<HTMLCanvasElement | null>(null)
  const asset = !layer ? undefined : layer.type === 'image' ? project.assets.find(({ id }) => id === layer.assetId) : videoAssetOf(project, layer)

  useEffect(() => {
    if (!asset) return
    let active = true
    const picture = 'dataUrl' in asset ? loadPicture(asset) : firstPicture(asset, SAMPLE_SIDE * 2)
    picture
      .then((source) => {
        if (!source || !active) return
        const scale = SAMPLE_SIDE / Math.min(asset.width, asset.height)
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(asset.width * scale)
        canvas.height = Math.round(asset.height * scale)
        canvas.getContext('2d', { willReadFrequently: true })?.drawImage(source, 0, 0, canvas.width, canvas.height)
        setSample(canvas)
      })
      .catch((error: unknown) => console.warn('No sample of the picture', error))
    return () => {
      active = false
    }
  }, [asset])
  return asset ? sample : null
}
