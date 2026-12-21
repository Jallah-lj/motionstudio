import { TOOLS } from '../../editor/tools'
import { useEditorStore } from '../../stores/editor-store'
import { Icons } from '../icons'
import styles from './LeftToolbar.module.css'

export function LeftToolbar() {
  const activeTool = useEditorStore((state) => state.activeTool)
  const setTool = useEditorStore((state) => state.setTool)
  const isPreviewing = useEditorStore((state) => state.isPreviewing)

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
      {/* Image import arrives in Milestone 2; shown disabled so the layout is final. */}
      <button type="button" className={styles.tool} disabled aria-label="Image (coming in Milestone 2)" title="Image — coming in Milestone 2" data-testid="tool-image">
        <Icons.Image />
        <span className={styles.soon}>soon</span>
      </button>
    </nav>
  )
}
