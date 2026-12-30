import { useMemo } from 'react'
import { autoEdit } from '../../engine/auto-edit'
import { editStyle } from '../../engine/edit-styles'
import type { EditStyleId } from '../../engine/edit-styles'
import { useOnScreen } from '../../hooks/useOnScreen'
import type { PreviewPictures } from './preview-pictures'
import { stylePictures } from './sample-pictures'
import type { PreviewMode } from './preview-clock'
import { TemplatePreview } from './TemplatePreview'

const POSTER_FRAME = 34

interface StylePreviewProps {
  style: EditStyleId
  pictures: PreviewPictures | null
  width: number
  height: number
  /** The style's name when empty. */
  title?: string
  playing: PreviewMode
}

/** One style, played by the engine that makes the video. It is only there while it can be seen: there are many of them. */
export function StylePreview({ style, pictures, width, height, title = '', playing }: StylePreviewProps) {
  const [ref, seen] = useOnScreen<HTMLSpanElement>()
  const template = useMemo(
    () =>
      pictures && {
        posterFrame: POSTER_FRAME,
        create: () => autoEdit({ items: (pictures.assets.length ? pictures.assets : stylePictures(style)).map((asset) => ({ kind: 'photo', asset })), style, width, height, seconds: null, music: null, title: title.trim() || editStyle(style).name, ending: '', keepSound: false }),
      },
    [pictures, style, width, height, title],
  )
  return (
    <span ref={ref} style={{ display: 'block', aspectRatio: `${width} / ${height}` }}>
      {seen && template && pictures && <TemplatePreview template={template} images={pictures.images} size={420} playing={playing} />}
    </span>
  )
}
