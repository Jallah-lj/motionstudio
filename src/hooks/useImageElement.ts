import { useEffect, useState } from 'react'

/** Decoded images shared across renders/layers, keyed by data URL. */
const cache = new Map<string, HTMLImageElement>()

/** Loads a (validated, data:) image URL into an HTMLImageElement for Konva. */
export function useImageElement(src: string | undefined): HTMLImageElement | undefined {
  const [, setVersion] = useState(0)
  const cached = src ? cache.get(src) : undefined
  const ready = cached?.complete && cached.naturalWidth > 0

  useEffect(() => {
    if (!src || ready) return
    let image = cache.get(src)
    if (!image) {
      image = new Image()
      image.decoding = 'async'
      image.src = src
      cache.set(src, image)
    }
    let active = true
    const done = () => {
      if (active) setVersion((value) => value + 1)
    }
    image.addEventListener('load', done)
    image.addEventListener('error', done)
    return () => {
      active = false
      image.removeEventListener('load', done)
      image.removeEventListener('error', done)
    }
  }, [src, ready])

  return ready ? cached : undefined
}
