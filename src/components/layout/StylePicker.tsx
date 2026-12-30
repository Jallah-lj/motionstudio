import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { EDIT_STYLES, editStyle, STYLE_GROUPS } from '../../engine/edit-styles'
import type { EditStyleId, StyleGroup } from '../../engine/edit-styles'
import type { PickedItem } from '../../stores/auto-edit-store'
import styles from './AutoEditDialog.module.css'
import { usePreviewPictures } from './preview-pictures'
import { useGalleryPlayback } from './gallery-playback'
import { GalleryPlayback } from './GalleryPlayback'
import { StylePreview } from './StylePreview'

interface StylePickerProps {
  items: readonly PickedItem[]
  value: EditStyleId
  onChange: (style: EditStyleId) => void
  width: number
  height: number
  title: string
  /** Styles that already have a video. */
  made: readonly EditStyleId[]
  /** The previews stand still while a video is made, which needs the processor. */
  busy: boolean
}

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/** The styles, each played with the user's own pictures by the engine that makes the video. */
export function StylePicker({ items, value, onChange, width, height, title, made, busy }: StylePickerProps) {
  const autoplay = useGalleryPlayback()
  const pictures = usePreviewPictures(items)
  const [group, setGroup] = useState<StyleGroup | 'all'>('all')
  const [hovered, setHovered] = useState<EditStyleId | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const options = EDIT_STYLES.filter((style) => group === 'all' || style.group === group)
  const chosen = editStyle(value)
  /** The one that Tab goes to; arrows do the rest. */
  const reachable = options.some(({ id }) => id === value) ? value : options[0].id

  // Typing a title shouldn't rebuild every preview at each letter.
  const [words, setWords] = useState(title)
  useEffect(() => {
    const timer = setTimeout(() => setWords(title), 400)
    return () => clearTimeout(timer)
  }, [title])

  // Another group begins at its start; otherwise the chosen one is in view. Only this list scrolls, not the window.
  useEffect(() => {
    const list = listRef.current
    const option = list?.querySelector<HTMLElement>('[aria-checked="true"]')
    if (!list) return
    list.scrollTop = option ? option.offsetTop - list.offsetTop - 6 : 0
    list.scrollLeft = option ? option.offsetLeft - list.offsetLeft - 18 : 0
  }, [group])

  const walk = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = STEPS[event.key]
    const at = options.findIndex(({ id }) => id === (event.target as HTMLElement).dataset.style)
    if (!step || at < 0) return
    event.preventDefault()
    const next = options[(at + step + options.length) % options.length]
    onChange(next.id)
    listRef.current?.querySelector<HTMLElement>(`[data-style="${next.id}"]`)?.focus()
  }

  return (
    <>
      <div className={styles.styleHead}>
        <h3>Style</h3>
          <GalleryPlayback />
        <p aria-live="polite">
          <b>{chosen.name}</b> {chosen.hint}
        </p>
      </div>
      <div className={styles.groups} role="group" aria-label="Kinds of style">
        {[{ id: 'all' as const, name: `All ${EDIT_STYLES.length}` }, ...STYLE_GROUPS].map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={group === id} onClick={() => setGroup(id)} data-testid={`auto-edit-group-${id}`}>
            {name}
          </button>
        ))}
      </div>
      <div ref={listRef} className={styles.styles} role="radiogroup" aria-label="Style" data-wide={width > height || undefined} onKeyDown={walk}>
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={value === option.id}
            tabIndex={option.id === reachable ? 0 : -1}
            className={styles.style}
            onClick={() => onChange(option.id)}
            onPointerEnter={(event) => event.pointerType === 'mouse' && setHovered(option.id)}
            onPointerLeave={() => setHovered(null)}
            data-style={option.id}
            data-testid={`auto-edit-style-${option.id}`}
          >
            <span className={styles.poster}>
              <StylePreview style={option.id} pictures={pictures} width={width} height={height} title={words} playing={busy || !autoplay ? 'paused' : (hovered ?? value) === option.id ? 'focused' : 'ambient'} />
              {made.includes(option.id) && <em>Made</em>}
            </span>
            <strong>{option.name}</strong>
            <small>{option.hint}</small>
          </button>
        ))}
      </div>
    </>
  )
}
