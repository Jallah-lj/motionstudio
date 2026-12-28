import { useRef } from 'react'
import { TOOLS } from '../../editor/tools'
import { usePhoneLayout } from '../../hooks/usePhoneLayout'
import { MEDIA_ACCEPT_ATTRIBUTE } from '../../services/media-import'
import { addToProject } from '../../services/replace-photos'
import { useEditorStore } from '../../stores/editor-store'
import { Icons } from '../icons'
import { groupOf, LIBRARY_GROUPS } from './library-groups'
import { PhoneToolbar } from './PhoneToolbar'
import styles from './LeftToolbar.module.css'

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
      <button
        type="button"
        className={styles.tool}
        disabled={isPreviewing}
        aria-label="Photo or video"
        title="Photo or video (I) — import pictures, MP4, MOV or WebM; you can also drop files on the canvas"
        data-testid="tool-image"
        onClick={addMedia}
      >
        <Icons.Upload />
        <span>Import</span>
      </button>
      <button type="button" className={styles.tool} disabled={isPreviewing} title="Auto edit: your photos and videos cut to a song" data-testid="tool-auto-edit" onClick={() => setProjectDialog('auto-edit')}>
        <Icons.AutoEdit />
        <span>Auto edit</span>
      </button>
      <div className={styles.separator} />
      {LIBRARY_GROUPS.map((group) => {
        const active = libraryOpen && groupOf(libraryTab) === group
        return (
          <button
            key={group.id}
            type="button"
            className={styles.tool}
            disabled={isPreviewing}
            title={group.title}
            aria-pressed={active}
            data-active={active || undefined}
            data-testid={`tool-library-${group.id}`}
            onClick={() => (active ? setLibraryOpen(false) : openLibrary(group.tabs[0].id))}
          >
            <group.icon />
            <span>{group.name}</span>
          </button>
        )
      })}
      <div className={styles.separator} />
      <div role="radiogroup" aria-label="Drawing tools" className={styles.drawing}>
        {TOOLS.map((tool) => (
          <button
            key={tool.id}
            type="button"
            role="radio"
            aria-checked={activeTool === tool.id}
            aria-label={tool.label}
            title={`${tool.label} (${tool.shortcut.toUpperCase()}) — ${tool.description}`}
            className={styles.draw}
            data-active={activeTool === tool.id || undefined}
            data-testid={`tool-${tool.id}`}
            disabled={isPreviewing}
            onClick={() => setTool(tool.id)}
          >
            {tool.icon}
          </button>
        ))}
      </div>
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
          void addToProject(files)
        }}
      />
    </>
  )
}
