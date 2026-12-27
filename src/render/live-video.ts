import { isOnScreen } from '../engine/animation'
import type { VideoAsset, VideoLayer } from '../engine/types'
import { rateAt, videoTimeAt } from '../engine/clip-timing'
import { mediaBlob } from '../media/media-library'
import { clamp } from '../utils/math'
import { isPhone } from '../utils/download'

/** While playing, the picture may run this far from the playhead before it is pulled back. */
const MAX_DRIFT_SECONDS = 0.2

/** Chrome refuses anything outside these. */
const SLOWEST_RATE = 0.0625
const FASTEST_RATE = 16

/** Videos open at once. Phones can only decode a few; a film that was split often has many clips. */
const MOST_OPEN = () => (isPhone() ? 3 : 12)
/** A clip is opened this long before its turn, so it starts without a pause. */
const LEAD_SECONDS = 1.5
/** Phones that save power load nothing until a video plays, so it is started for a moment after this. */
const WAKE_AFTER_MS = 500

/** The open ones, with those that were needed longest ago first. */
const opened = new Set<LiveVideo>()

/**
 * One layer's video on screen, following the playhead. It plays freely while the
 * scene plays (seeking every frame would stutter) and seeks while it is still.
 * Always silent: sound goes through the audio mixer. Export doesn't use this; it
 * decodes exact frames instead (video-frames.ts).
 */
export class LiveVideo {
  readonly element = document.createElement('video')
  private readonly asset: VideoAsset
  private readonly onPicture: () => void
  private url: string | null = null
  /** On screen now, or about to be. */
  private needed = false
  private wanted: number | null = null
  private target = 0
  private plays = false
  private wakeTimer: ReturnType<typeof setTimeout> | undefined

  constructor(asset: VideoAsset, onPicture: () => void) {
    this.asset = asset
    this.onPicture = onPicture
    this.element.muted = true
    this.element.playsInline = true
    this.element.preload = 'auto'
    this.element.width = asset.width
    this.element.height = asset.height
    this.element.addEventListener('loadeddata', this.onPicture)
    this.element.addEventListener('loadedmetadata', this.handleMetadata)
    this.element.addEventListener('seeked', this.handleSeeked)
  }

  sync(layer: VideoLayer, frame: number, fps: number, playing: boolean, speed = 1): void {
    const shown = layer.visible && isOnScreen(layer, frame)
    const wait = layer.inFrame - frame
    this.needed = shown || (layer.visible && wait > 0 && wait <= LEAD_SECONDS * fps)
    if (!this.open()) return
    // Off screen it rests on its first or last picture. Following the playhead there would keep every clip of a film busy.
    const last = layer.outFrame === null ? Infinity : Math.max(layer.inFrame, layer.outFrame - 1)
    const at = shown ? frame : clamp(frame, layer.inFrame, last)
    const time = videoTimeAt(layer, at, fps)
    const rate = rateAt(layer, at) * speed
    // Slower than browsers can play, or backwards, which none can: step through the pictures instead.
    const playable = rate >= SLOWEST_RATE && rate <= FASTEST_RATE && !layer.reversed
    // Along a speed curve it changes all the time, and every change costs the browser a little.
    if (playable && (layer.ramp ? Math.abs(this.element.playbackRate / rate - 1) > 0.04 : this.element.playbackRate !== rate)) this.element.playbackRate = rate
    const finished = Number.isFinite(this.element.duration) && time >= this.element.duration
    this.plays = playing && playable && shown && !finished
    if (this.plays) {
      this.wanted = null
      if (Math.abs(this.element.currentTime - time) > MAX_DRIFT_SECONDS) this.element.currentTime = time
      // Rejected when a pause follows straight away, which is fine.
      if (this.element.paused) this.element.play().catch(() => undefined)
      this.onPicture()
      return
    }
    if (!this.element.paused) this.element.pause()
    // Landing in the middle of a frame avoids showing the one before because of rounding.
    this.target = time + 0.5 / fps
    this.seek(this.target)
  }

  /** Makes sure the file is loaded, if it is needed or there is room for it. */
  private open(): boolean {
    if (this.url !== null) {
      if (this.needed) {
        opened.delete(this)
        opened.add(this)
      }
      return true
    }
    if (opened.size >= MOST_OPEN()) {
      if (!this.needed) return false
      const idle = [...opened].find((video) => !video.needed)
      idle?.release()
    }
    this.url = URL.createObjectURL(mediaBlob(this.asset.id) ?? new Blob())
    this.element.src = this.url
    opened.add(this)
    return true
  }

  /** Gives the decoder back. The next time it is needed, the file is opened again. */
  private release(): void {
    clearTimeout(this.wakeTimer)
    opened.delete(this)
    if (this.url === null) return
    this.wanted = null
    this.element.pause()
    this.element.removeAttribute('src')
    this.element.load()
    URL.revokeObjectURL(this.url)
    this.url = null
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

  private readonly handleMetadata = () => {
    clearTimeout(this.wakeTimer)
    this.wakeTimer = setTimeout(this.wake, WAKE_AFTER_MS)
  }

  private readonly wake = () => {
    if (this.url === null || this.plays || this.element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return
    this.element.play().then(
      () => {
        if (this.plays) return
        this.element.pause()
        this.element.currentTime = this.target
      },
      // Some only allow it during a tap.
      () => document.addEventListener('pointerup', this.wake, { once: true }),
    )
  }

  dispose(): void {
    this.element.removeEventListener('loadeddata', this.onPicture)
    this.element.removeEventListener('loadedmetadata', this.handleMetadata)
    this.element.removeEventListener('seeked', this.handleSeeked)
    document.removeEventListener('pointerup', this.wake)
    this.release()
  }
}
