import { useEffect, useRef, useState } from 'react'
import type { SummaryWithLocation } from '../../services/persistence/synced-repository'
import { listProjects, openProject } from '../../services/project-session'
import { useProjectStore } from '../../stores/project-store'
import { Icons } from '../icons'
import styles from './TopBar.module.css'

interface ProjectMenuProps {
  onImport: () => void
  onExport: () => void
}

/** Dropdown with recent projects plus JSON import/export. */
export function ProjectMenu({ onImport, onExport }: ProjectMenuProps) {
  const [open, setOpen] = useState(false)
  const [projects, setProjects] = useState<SummaryWithLocation[]>([])
  const currentId = useProjectStore((state) => state.project.id)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    listProjects()
      .then((items) => {
        if (!cancelled) setProjects(items)
      })
      .catch(() => {
        if (!cancelled) setProjects([])
      })
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKey)
    return () => {
      cancelled = true
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKey)
    }
  }, [open])

  const run = (action: () => void) => {
    setOpen(false)
    action()
  }

  return (
    <div className={styles.menuRoot} ref={rootRef}>
      <button
        type="button"
        className={styles.textButton}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        data-testid="project-menu"
        title="Projects, import and export"
      >
        <Icons.Menu />
        <span className={styles.buttonLabel}>Projects</span>
      </button>
      {open && (
        <div className={styles.menu} role="menu">
          <div className={styles.menuSection}>Recent projects</div>
          {projects.length === 0 && <div className={styles.menuEmpty}>No saved projects</div>}
          {projects.slice(0, 8).map((project) => (
            <button
              key={project.id}
              type="button"
              role="menuitem"
              className={styles.menuItem}
              data-current={project.id === currentId || undefined}
              onClick={() => run(() => void openProject(project.id))}
            >
              <span className={styles.menuItemName}>{project.name}</span>
              {project.location !== 'local' && (
                <span className={styles.menuItemCloud} title={project.location === 'cloud' ? 'In your cloud account' : 'Synced to your cloud account'}>
                  <Icons.Cloud />
                </span>
              )}
              {project.id === currentId && <span className={styles.menuItemMeta}>Open</span>}
            </button>
          ))}
          <div className={styles.menuSeparator} />
          <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(onImport)} data-testid="import-project">
            Import project (.json)…
          </button>
          <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(onExport)} data-testid="export-project">
            Export project (.json)
          </button>
        </div>
      )}
    </div>
  )
}
