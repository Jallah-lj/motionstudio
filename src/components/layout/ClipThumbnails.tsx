import { memo, useEffect, useRef } from 'react'
import type { VideoAsset, VideoLayer } from '../../engine/types'
import { videoTimeAt } from '../../engine/video-operations'
import { keptThumbnail, makeThumbnail } from '../../render/video-thumbnails'
import styles from './BottomTimeline.module.css'
import type { TimelineView } from './timeline-scale'

const HEIGHT = 36

interface ClipThumbnailsProps {
  layer: VideoLayer
  asset: VideoAsset
  fps: number
  scale: number
  /** Edges of the bar, in frames. */
  start: number
  end: number
  view: TimelineView
}

/** Pictures along a video's bar. Only the part on screen is drawn, so hour-long clips cost no more than short ones. */
export const ClipThumbnails = memo(function ClipThumbnails({ layer, asset, fps, scale, start, end, view }: ClipThumbnailsProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const tile = Math.max(12, (HEIGHT * asset.width) / asset.height)
  const barLeft = start * scale
  const barWidth = (end - start) * scale
  const first = Math.max(0, Math.floor((view.left - barLeft) / tile))
  const last = Math.min(Math.ceil(barWidth / tile), Math.ceil((view.left + view.width - barLeft) / tile))
  const count = Math.max(0, last - first)
  const { startFrame, inFrame, speed, from, reversed, still, ramp } = layer

  useEffect(() => {
    const context = canvasRef.current?.getContext('2d')
    if (!context || count === 0) return
    let active = true
    // Rounded to a step that suits the zoom, so nearby zoom levels share pictures.
    const step = Math.max(0.25, 2 ** Math.floor(Math.log2((tile / scale / fps) * speed)))
    const wanted = Array.from({ length: count }, (_, index) => {
      const frame = start + ((first + index + 0.5) * tile) / scale
      const time = videoTimeAt({ startFrame, inFrame, speed, from, reversed, still, ramp }, frame, fps)
      return Math.min(Math.round(time / step) * step, Math.max(0, asset.durationSeconds - 0.1))
    })
    const draw = (index: number) => {
      const picture = keptThumbnail(asset, wanted[index])
      if (picture) context.drawImage(picture, index * tile, 0, tile, HEIGHT)
    }
    context.clearRect(0, 0, count * tile, HEIGHT)
    wanted.forEach((_, index) => draw(index))
    void (async () => {
      for (let index = 0; index < count && active; index += 1) {
        // Also drawn when it was there already: an earlier run may have finished it after the first drawing above.
        if (keptThumbnail(asset, wanted[index]) === undefined) await makeThumbnail(asset, wanted[index], () => active)
        if (active) wanted.forEach((time, other) => time === wanted[index] && draw(other))
      }
    })()
    return () => {
      active = false
    }
  }, [asset, fps, scale, start, startFrame, inFrame, speed, from, reversed, still, ramp, first, count, tile])

  if (count === 0) return null
  return <canvas ref={canvasRef} className={styles.thumbnails} style={{ left: first * tile, width: count * tile }} width={Math.ceil(count * tile)} height={HEIGHT} aria-hidden="true" data-testid="clip-thumbnails" />
})
