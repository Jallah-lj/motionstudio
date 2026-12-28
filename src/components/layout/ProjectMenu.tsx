import { useEffect, useRef, useState } from 'react'
import type { SummaryWithLocation } from '../../services/persistence/synced-repository'
import { listProjects, openProject } from '../../services/project-session'
import { useAuthStore } from '../../stores/auth-store'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { canInstallDesktopApp, getDesktop, WINDOWS_INSTALLER } from '../../services/desktop'
import { installApp, useInstallWay } from '../../services/install-app'
import { useSlimBar } from '../../hooks/usePhoneLayout'
import { isPhone } from '../../utils/download'
import { Icons } from '../icons'
import { IconButton } from '../ui/IconButton'
import { ThemeSwitch } from '../ui/ThemeSwitch'
import { AccountItems } from './AccountMenu'
import { DeleteAccountDialog } from './DeleteAccountDialog'
import { DeleteProjectDialog } from './DeleteProjectDialog'
import styles from './TopBar.module.css'

interface ProjectMenuProps {
  onImport: () => void
  onExport: () => void
  /** Shown in the menu on phones, where the top bar has no room for them. */
  onNew: () => void
  onExportAnimation: () => void
  onShare: () => void
}

/** Dropdown with recent projects plus JSON import/export. */
export function ProjectMenu({ onImport, onExport, onNew, onExportAnimation, onShare }: ProjectMenuProps) {
  const [open, setOpen] = useState(false)
  const installable = useInstallWay() !== null
  const [projects, setProjects] = useState<SummaryWithLocation[]>([])
  const [deleting, setDeleting] = useState<SummaryWithLocation | null>(null)
  const currentId = useProjectStore((state) => state.project.id)
  const account = useAuthStore((state) => state.status)
  const user = useAuthStore((state) => state.user)
  const syncFailed = useAuthStore((state) => state.syncStatus === 'error')
  const openAuthDialog = useAuthStore((state) => state.openAuthDialog)
  const canReport = account !== 'disabled'
  /** The top bar has no room for the account there, so this menu has it. */
  const withAccount = useSlimBar() && canReport
  const [deletingAccount, setDeletingAccount] = useState(false)
  const setProjectDialog = useEditorStore((state) => state.setProjectDialog)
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
      if (event.key !== 'Escape') return
      setOpen(false)
      rootRef.current?.querySelector('button')?.focus()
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
        {withAccount && user && syncFailed ? <Icons.Alert aria-label="Sync failed." /> : <Icons.Projects />}
        <span className={styles.buttonLabel}>Projects</span>
      </button>
      {open && (
        <div className={styles.menu} role="menu">
          <div className={styles.phoneOnly}>
            <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(onNew)}>
              <Icons.File /> New project…
            </button>
            <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(onExportAnimation)}>
              <Icons.Download /> Export animation…
            </button>
            <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(onShare)}>
              <Icons.Link /> Share…
            </button>
            <div className={styles.menuTheme}>
              <ThemeSwitch />
            </div>
            {withAccount && (
              <>
                <div className={styles.menuSeparator} />
                {user ? (
                  <AccountItems user={user} onChosen={() => setOpen(false)} onDelete={() => setDeletingAccount(true)} />
                ) : (
                  <button type="button" role="menuitem" className={styles.menuItem} disabled={account === 'loading'} onClick={() => run(openAuthDialog)} data-testid="menu-sign-in">
                    <Icons.User /> Sign in…
                  </button>
                )}
              </>
            )}
            <div className={styles.menuSeparator} />
          </div>
          <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(() => setProjectDialog('auto-edit'))} data-testid="menu-auto-edit">
            <Icons.AutoEdit /> Auto edit…
          </button>
          <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(() => setProjectDialog('resize'))} data-testid="menu-resize">
            <Icons.Resize /> Make other sizes…
          </button>
          <div className={styles.menuSeparator} />
          <div className={styles.menuSection}>{isPhone() ? 'Projects on this phone' : 'Recent projects'}</div>
          {projects.length === 0 && <div className={styles.menuEmpty}>No saved projects</div>}
          {projects.slice(0, 8).map((project) => (
            <div key={project.id} className={styles.menuRow}>
            <button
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
            <IconButton size="sm" label={`Delete ${project.name}`} icon={<Icons.Trash />} onClick={() => run(() => setDeleting(project))} data-testid="delete-project" />
            </div>
          ))}
          <div className={styles.menuSeparator} />
          <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(onImport)} data-testid="import-project">
            <Icons.Upload /> {getDesktop() ? 'Open project file…' : isPhone() ? 'Open a project file' : 'Import project file…'}
          </button>
          <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(onExport)} data-testid="export-project">
            <Icons.SaveFile /> {getDesktop() ? 'Save project file as…' : isPhone() ? 'Save project file to phone' : 'Export project file'}
          </button>
          {installable && (
            <>
              <div className={styles.menuSeparator} />
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={() => {
                  setOpen(false)
                  void installApp()
                }}
                data-testid="menu-install"
              >
                <Icons.Phone /> Get the app
              </button>
            </>
          )}
          {canReport && (
            <>
              <div className={styles.menuSeparator} />
              <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(() => setProjectDialog('report'))} data-testid="menu-report">
                <Icons.Report /> Report a problem…
              </button>
            </>
          )}
          {canInstallDesktopApp() && (
            <>
              <div className={styles.menuSeparator} />
              <a role="menuitem" className={styles.menuItem} href={WINDOWS_INSTALLER.url} rel="noopener" onClick={() => setOpen(false)} data-testid="menu-download-windows">
                <Icons.DesktopApp /> Download for Windows
              </a>
            </>
          )}
        </div>
      )}
      {deletingAccount && user && <DeleteAccountDialog user={user} onClose={() => setDeletingAccount(false)} />}
      {deleting && <DeleteProjectDialog project={deleting} onClose={() => setDeleting(null)} />}
    </div>
  )
}
