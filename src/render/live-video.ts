import { isOnScreen } from '../engine/animation'
import type { VideoAsset, VideoLayer } from '../engine/types'
import { rateAt, videoTimeAt } from '../engine/clip-timing'
import { mediaBlob } from '../media/media-library'

/** While playing, the picture may run this far from the playhead before it is pulled back. */
const MAX_DRIFT_SECONDS = 0.2

/** Chrome refuses anything outside these. */
const SLOWEST_RATE = 0.0625
const FASTEST_RATE = 16

/**
 * One layer's video on screen, following the playhead. It plays freely while the
 * scene plays (seeking every frame would stutter) and seeks while it is still.
 * Always silent: sound goes through the audio mixer. Export doesn't use this; it
 * decodes exact frames instead (video-frames.ts).
 */
export class LiveVideo {
  readonly element = document.createElement('video')
  private readonly url: string
  private readonly onPicture: () => void
  private wanted: number | null = null

  constructor(asset: VideoAsset, onPicture: () => void) {
    this.onPicture = onPicture
    this.url = URL.createObjectURL(mediaBlob(asset.id) ?? new Blob())
    this.element.muted = true
    this.element.playsInline = true
    this.element.preload = 'auto'
    this.element.width = asset.width
    this.element.height = asset.height
    this.element.addEventListener('loadeddata', this.onPicture)
    this.element.addEventListener('seeked', this.handleSeeked)
    this.element.src = this.url
  }

  sync(layer: VideoLayer, frame: number, fps: number, playing: boolean, speed = 1): void {
    const time = videoTimeAt(layer, frame, fps)
    const rate = rateAt(layer, frame) * speed
    // Slower than browsers can play, or backwards, which none can: step through the pictures instead.
    const plays = rate >= SLOWEST_RATE && rate <= FASTEST_RATE && !layer.reversed
    // Along a speed curve it changes all the time, and every change costs the browser a little.
    if (plays && (layer.ramp ? Math.abs(this.element.playbackRate / rate - 1) > 0.04 : this.element.playbackRate !== rate)) this.element.playbackRate = rate
    const finished = Number.isFinite(this.element.duration) && time >= this.element.duration
    if (playing && plays && layer.visible && isOnScreen(layer, frame) && !finished) {
      this.wanted = null
      if (Math.abs(this.element.currentTime - time) > MAX_DRIFT_SECONDS) this.element.currentTime = time
      // Rejected when a pause follows straight away, which is fine.
      if (this.element.paused) this.element.play().catch(() => undefined)
      this.onPicture()
      return
    }
    if (!this.element.paused) this.element.pause()
    // Landing in the middle of a frame avoids showing the one before because of rounding.
    this.seek(time + 0.5 / fps)
  }

  /** One seek at a time: while scrubbing, only the latest position matters. */
  private seek(time: number): void {
    if (Math.abs(this.element.currentTime - time) < 0.001) return
    if (this.element.seeking) this.wanted = time
    else this.element.currentTime = time
  }

  private readonly handleSeeked = () => {
    this.onPicture()
    const next = this.wanted
    this.wanted = null
    if (next !== null) this.seek(next)
  }

  dispose(): void {
    this.element.removeEventListener('loadeddata', this.onPicture)
    this.element.removeEventListener('seeked', this.handleSeeked)
    this.element.pause()
    this.element.removeAttribute('src')
    this.element.load()
    URL.revokeObjectURL(this.url)
  }
}
