import { useRef } from 'react'
import { TOOLS } from '../../editor/tools'
import { IMAGE_ACCEPT_ATTRIBUTE } from '../../services/image-import'
import { importAndPlaceImage } from '../../services/image-placement'
import { useEditorStore } from '../../stores/editor-store'
import { Icons } from '../icons'
import styles from './LeftToolbar.module.css'

export function LeftToolbar() {
  const activeTool = useEditorStore((state) => state.activeTool)
  const setTool = useEditorStore((state) => state.setTool)
  const isPreviewing = useEditorStore((state) => state.isPreviewing)
  const setLibraryOpen = useEditorStore((state) => state.setLibraryOpen)
  const libraryOpen = useEditorStore((state) => state.libraryOpen)
  const imageInputRef = useRef<HTMLInputElement>(null)

  return (
    <nav className={styles.toolbar} aria-label="Tools">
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
        aria-label="Image"
        title="Image (I) — import a PNG, JPEG, WebP or GIF; you can also drop files on the canvas"
        data-testid="tool-image"
        onClick={() => imageInputRef.current?.click()}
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
      <input
        ref={imageInputRef}
        id="image-import-input"
        type="file"
        accept={IMAGE_ACCEPT_ATTRIBUTE}
        hidden
        data-testid="image-input"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void importAndPlaceImage(file)
        }}
      />
    </nav>
  )
}
