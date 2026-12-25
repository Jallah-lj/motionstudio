import { useRef } from 'react'
import { TOOLS } from '../../editor/tools'
import { usePhoneLayout } from '../../hooks/usePhoneLayout'
import { importAndPlaceMedia, MEDIA_ACCEPT_ATTRIBUTE } from '../../services/media-import'
import { addToProject } from '../../services/replace-photos'
import { useEditorStore } from '../../stores/editor-store'
import { Icons } from '../icons'
import { PhoneToolbar } from './PhoneToolbar'
import styles from './LeftToolbar.module.css'

export function LeftToolbar() {
  const activeTool = useEditorStore((state) => state.activeTool)
  const setTool = useEditorStore((state) => state.setTool)
  const isPreviewing = useEditorStore((state) => state.isPreviewing)
  const setLibraryOpen = useEditorStore((state) => state.setLibraryOpen)
  const libraryOpen = useEditorStore((state) => state.libraryOpen)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const phone = usePhoneLayout()
  const addMedia = () => imageInputRef.current?.click()

  return (
    <>
    {phone ? <PhoneToolbar onAddMedia={addMedia} /> : <nav className={styles.toolbar} aria-label="Tools">
      <div role="radiogroup" aria-label="Drawing tools" className={styles.tools}>
        {TOOLS.map((tool) => (
          <button
            key={tool.id}
            type="button"
            role="radio"
            aria-checked={activeTool === tool.id}
            aria-label={tool.label}
            title={`${tool.label} (${tool.shortcut.toUpperCase()}) — ${tool.description}`}
            className={styles.tool}
            data-active={activeTool === tool.id || undefined}
            data-testid={`tool-${tool.id}`}
            disabled={isPreviewing}
            onClick={() => setTool(tool.id)}
          >
            {tool.icon}
          </button>
        ))}
      </div>
      <div className={styles.separator} />
      <button
        type="button"
        className={styles.tool}
        disabled={isPreviewing}
        aria-label="Photo or video"
        title="Photo or video (I) — import pictures, MP4, MOV or WebM; you can also drop files on the canvas"
        data-testid="tool-image"
        onClick={addMedia}
      >
        <Icons.Image />
      </button>
      <button
        type="button"
        className={styles.tool}
        disabled={isPreviewing}
        aria-label="Library"
        title="Library (L) — sounds, text styles, transitions and stickers"
        data-testid="tool-library"
        aria-pressed={libraryOpen}
        data-active={libraryOpen || undefined}
        onClick={() => setLibraryOpen(!libraryOpen)}
      >
        <Icons.Library />
      </button>
    </nav>}
      <input
        ref={imageInputRef}
        id="image-import-input"
        type="file"
        accept={MEDIA_ACCEPT_ATTRIBUTE}
        multiple
        hidden
        data-testid="image-input"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          event.target.value = ''
          void (phone ? addToProject(files) : importAndPlaceMedia(files))
        }}
      />
    </>
  )
}
