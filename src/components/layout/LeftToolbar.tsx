import { useRef } from 'react'
import { TOOLS } from '../../editor/tools'
import { usePhoneLayout } from '../../hooks/usePhoneLayout'
import { importAndPlaceMedia, MEDIA_ACCEPT_ATTRIBUTE } from '../../services/media-import'
import { addToProject } from '../../services/replace-photos'
import { useEditorStore } from '../../stores/editor-store'
import { Icons } from '../icons'
import { PhoneToolbar } from './PhoneToolbar'
import styles from './LeftToolbar.module.css'

/** The parts of the library that people look for most. */
const SHORTCUTS = [
  { tab: 'music', name: 'Music', title: 'Songs, your own sounds and voice recordings', icon: Icons.Music },
  { tab: 'shapes', name: 'Shapes', title: 'Stars, hearts, arrows, speech bubbles and more', icon: Icons.Shapes },
  { tab: 'decor', name: 'Effects', title: 'Snow, lights, fireworks and more', icon: Icons.Effect },
  { tab: 'brand', name: 'Brand', title: 'Your logo, colours and fonts', icon: Icons.Brand },
] as const

export function LeftToolbar() {
  const activeTool = useEditorStore((state) => state.activeTool)
  const setTool = useEditorStore((state) => state.setTool)
  const isPreviewing = useEditorStore((state) => state.isPreviewing)
  const setLibraryOpen = useEditorStore((state) => state.setLibraryOpen)
  const openLibrary = useEditorStore((state) => state.openLibrary)
  const setProjectDialog = useEditorStore((state) => state.setProjectDialog)
  const libraryOpen = useEditorStore((state) => state.libraryOpen)
  const libraryTab = useEditorStore((state) => state.libraryTab)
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
            <span>{tool.label}</span>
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
        <span>Photos</span>
      </button>
      <button type="button" className={styles.tool} disabled={isPreviewing} title="Auto edit: your photos and videos cut to a song" data-testid="tool-auto-edit" onClick={() => setProjectDialog('auto-edit')}>
        <Icons.AutoEdit />
        <span>Auto edit</span>
      </button>
      {SHORTCUTS.map(({ tab, name, title, icon: Glyph }) => {
        const active = libraryOpen && libraryTab === tab
        return (
          <button
            key={tab}
            type="button"
            className={styles.tool}
            disabled={isPreviewing}
            title={title}
            aria-pressed={active}
            data-active={active || undefined}
            data-testid={`tool-library-${tab}`}
            onClick={() => (active ? setLibraryOpen(false) : openLibrary(tab))}
          >
            <Glyph />
            <span>{name}</span>
          </button>
        )
      })}
      <button
        type="button"
        className={styles.tool}
        disabled={isPreviewing}
        aria-label="Library"
        title="Library (L) — sounds, text styles, transitions and stickers"
        data-testid="tool-library"
        aria-pressed={libraryOpen}
        data-active={(libraryOpen && !SHORTCUTS.some(({ tab }) => tab === libraryTab)) || undefined}
        onClick={() => setLibraryOpen(!libraryOpen)}
      >
        <Icons.Library />
        <span>Library</span>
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
