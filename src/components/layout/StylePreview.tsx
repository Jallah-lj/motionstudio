import { useEffect, useMemo, useRef, useState } from 'react'
import { autoEdit } from '../../engine/auto-edit'
import { editStyle } from '../../engine/edit-styles'
import type { EditStyleId } from '../../engine/edit-styles'
import type { PreviewPictures } from './preview-pictures'
import { TemplatePreview } from './TemplatePreview'

const POSTER_FRAME = 34

interface StylePreviewProps {
  style: EditStyleId
  pictures: PreviewPictures | null
  width: number
  height: number
  /** The style's name when empty. */
  title?: string
  playing: boolean
}

/** One style, played by the engine that makes the video. It is only there while it can be seen: there are many of them. */
export function StylePreview({ style, pictures, width, height, title = '', playing }: StylePreviewProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting), { rootMargin: '160px' })
    if (ref.current) observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  const template = useMemo(
    () =>
      pictures && {
        posterFrame: POSTER_FRAME,
        create: () => autoEdit({ items: pictures.assets.map((asset) => ({ kind: 'photo', asset })), style, width, height, seconds: null, music: null, title: title.trim() || editStyle(style).name, ending: '', keepSound: false }),
      },
    [pictures, style, width, height, title],
  )
  return (
    <span ref={ref} style={{ display: 'block', aspectRatio: `${width} / ${height}` }}>
      {seen && template && pictures && <TemplatePreview template={template} images={pictures.images} size={420} playing={playing} />}
    </span>
  )
}
