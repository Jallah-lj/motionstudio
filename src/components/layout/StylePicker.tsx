import { useEffect, useMemo, useState } from 'react'
import { autoEdit } from '../../engine/auto-edit'
import type { EditItem } from '../../engine/auto-edit'
import { EDIT_STYLES } from '../../engine/edit-styles'
import type { EditStyleId } from '../../engine/edit-styles'
import type { ImageAsset } from '../../engine/types'
import { loadPicture } from '../../services/load-picture'
import { firstPicture } from '../../render/video-thumbnails'
import type { PickedItem } from '../../stores/auto-edit-store'
import styles from './AutoEditDialog.module.css'
import { SAMPLE_PICTURES } from './sample-pictures'
import { TemplatePreview } from './TemplatePreview'

/** Enough to see the changes of picture, and light on phones. */
const SHOWN = 4
const PICTURE_SIDE = 480
const POSTER_FRAME = 34

interface Shown {
  assets: ImageAsset[]
  images: Map<string, CanvasImageSource>
}

/** Small copies of the first pictures, shared by all previews. */
async function smallCopies(items: readonly EditItem[]): Promise<Shown> {
  const shown: Shown = { assets: [], images: new Map() }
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

interface StylePickerProps {
  items: readonly PickedItem[]
  value: EditStyleId
  onChange: (style: EditStyleId) => void
  width: number
  height: number
  title: string
  /** Styles that already have a video. */
  made: readonly EditStyleId[]
}

/** The styles, each played with the user's own pictures by the engine that makes the video. */
export function StylePicker({ items, value, onChange, width, height, title, made }: StylePickerProps) {
  const [shown, setShown] = useState<Shown | null>(null)
  const [hovered, setHovered] = useState<EditStyleId | null>(null)
  const first = items.slice(0, SHOWN)
  const key = first.map((picked) => picked.key).join()

  useEffect(() => {
    let active = true
    void smallCopies(first.length > 0 ? first.map(({ item }) => item) : SAMPLE_PICTURES.map((asset) => ({ kind: 'photo', asset })))
      .then((copies) => (copies.assets.length > 0 ? copies : smallCopies(SAMPLE_PICTURES.map((asset) => ({ kind: 'photo', asset })))))
      .then((copies) => active && setShown(copies))
    return () => {
      active = false
    }
    // The key says which pictures these are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // Typing a title shouldn't rebuild every preview at each letter.
  const [words, setWords] = useState(title)
  useEffect(() => {
    const timer = setTimeout(() => setWords(title), 400)
    return () => clearTimeout(timer)
  }, [title])

  const previews = useMemo(
    () =>
      shown &&
      EDIT_STYLES.map(({ id, name }) => ({
        posterFrame: POSTER_FRAME,
        create: () => autoEdit({ items: shown.assets.map((asset) => ({ kind: 'photo', asset })), style: id, width, height, seconds: null, music: null, title: words.trim() || name, ending: '', keepSound: false }),
      })),
    [shown, width, height, words],
  )

  return (
    <div className={styles.styles} role="radiogroup" aria-label="Style" data-wide={width > height || undefined}>
      {EDIT_STYLES.map((option, index) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={value === option.id}
          className={styles.style}
          onClick={() => onChange(option.id)}
          onPointerEnter={(event) => event.pointerType === 'mouse' && setHovered(option.id)}
          onPointerLeave={() => setHovered(null)}
          data-testid={`auto-edit-style-${option.id}`}
        >
          <span className={styles.poster} style={{ aspectRatio: `${width} / ${height}` }}>
            {previews && shown && <TemplatePreview template={previews[index]} images={shown.images} size={420} playing={(hovered ?? value) === option.id} />}
            {made.includes(option.id) && <em>Made</em>}
          </span>
          <strong>{option.name}</strong>
          <small>{option.hint}</small>
        </button>
      ))}
    </div>
  )
}
