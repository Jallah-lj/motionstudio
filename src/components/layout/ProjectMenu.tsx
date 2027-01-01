import { useEffect, useRef, useState } from 'react'
import { BookOpen, ChevronDown, Flag, Search, Settings, X } from 'lucide-react'
import { openHelp } from '../../app/help-navigation'
import type { SummaryWithLocation } from '../../services/persistence/synced-repository'
import { listProjects, openProject } from '../../services/project-session'
import { signOut } from '../../services/cloud/cloud-session'
import { useAuthStore } from '../../stores/auth-store'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { getDesktop } from '../../services/desktop'
import { usePhoneLayout } from '../../hooks/usePhoneLayout'
import { isPhone } from '../../utils/download'
import { Icons } from '../icons'
import { IconButton } from '../ui/IconButton'
import { DeleteAccountDialog } from './DeleteAccountDialog'
import { DeleteProjectDialog } from './DeleteProjectDialog'
import { ProjectName } from './ProjectName'
import styles from './TopBar.module.css'

/** The menu starts with the latest ones; the rest are one press away. */
const RECENT = 5
type Order = 'recent' | 'name'

interface ProjectMenuProps {
  onImport: () => void
  onExport: () => void
  onNew: () => void
  onShare: () => void
}

export function ProjectMenu({ onImport, onExport, onNew, onShare }: ProjectMenuProps) {
  const [open, setOpen] = useState(false)
  const [projects, setProjects] = useState<SummaryWithLocation[] | null>(null)
  const [failure, setFailure] = useState(false)
  const [search, setSearch] = useState('')
  const [all, setAll] = useState(false)
  const [order, setOrder] = useState<Order>('recent')
  const [leaving, setLeaving] = useState(false)
  const phone = usePhoneLayout()
  const account = useAuthStore(state => state.status)
  const user = useAuthStore(state => state.user)
  const openAuthDialog = useAuthStore(state => state.openAuthDialog)
  const [deleting, setDeleting] = useState<SummaryWithLocation | null>(null)
  const currentId = useProjectStore(state => state.project.id)
  const name = useProjectStore(state => state.project.name)
  const setProjectDialog = useEditorStore(state => state.setProjectDialog)
  const rootRef = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const found = projects?.filter(project => project.name.toLowerCase().includes(search.trim().toLowerCase()))
  if (order === 'name' && all) found?.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  const matches = all || search ? found : found?.slice(0, RECENT)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    listProjects()
      .then(items => { if (!cancelled) setProjects(items) })
      .catch(() => { if (!cancelled) setFailure(true) })
    const dismiss = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(false)
      trigger.current?.focus()
    }
    window.addEventListener('pointerdown', dismiss)
    window.addEventListener('focusin', dismiss)
    window.addEventListener('keydown', escape, true)
    return () => {
      cancelled = true
      window.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('focusin', dismiss)
      window.removeEventListener('keydown', escape, true)
    }
  }, [open])

  const run = (action: () => void) => {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
    action()
  }

  return (
    <div className={styles.menuRoot} ref={rootRef}>
      <button
        ref={trigger}
        type="button"
        className={phone ? styles.projectTitle : styles.textButton}
        aria-label={phone ? `Projects, ${name}` : 'Projects'}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setSearch('')
          setAll(false)
          setFailure(false)
          setProjects(null)
          setOpen(!open)
        }}
        data-testid="project-menu"
        title="Projects"
      >
        {phone ? (
          <>
            <span>{name}</span>
            <ChevronDown size={17} aria-hidden="true" />
          </>
        ) : (
          <>
            <Icons.Projects />
            <span className={styles.buttonLabel}>Projects</span>
            <ChevronDown size={13} className={styles.projectArrow} />
          </>
        )}
      </button>
      {open && (
        <div className={`${styles.menu} ${styles.projectMenu}`} role="menu" aria-label="Projects"
          onKeyDown={event => {
            if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
            event.preventDefault()
            const items = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input')]
              .filter(item => item.getClientRects().length)
            const index = items.indexOf(document.activeElement as HTMLElement)
            items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
          }}>
          {phone && (
            <label className={styles.renameField}>
              Project name
              <ProjectName />
            </label>
          )}
          <div role="group" aria-label="Start or open a project">
            <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(onNew)}>
              <Icons.File /> New project…
            </button>
            <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(onImport)} data-testid="import-project">
              <Icons.Upload /> {getDesktop() ? 'Open project file…' : isPhone() ? 'Open a project file' : 'Import project file…'}
            </button>
          </div>
          <div className={styles.menuSeparator} />
          <div role="group" aria-label="Current project">
            <div className={styles.menuSection}>Current project</div>
            <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(onExport)} data-testid="export-project">
              <Icons.SaveFile /> {getDesktop() ? 'Save project file as…' : isPhone() ? 'Save project file to phone' : 'Export project file'}
            </button>
            <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(() => setProjectDialog('resize'))} data-testid="menu-resize">
              <Icons.Resize /> Make other sizes…
            </button>
            <div className={styles.phoneOnly}>
              <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(onShare)}>
                <Icons.Link /> Share…
              </button>
            </div>
          </div>
          <div className={styles.menuSeparator} />
          <div role="group" aria-label={all ? 'All projects' : 'Recent projects'}>
            <div className={`${styles.menuSection} ${styles.menuHeading}`}>
              {all ? 'All projects' : 'Recent projects'}
              {all && (
                <button type="button" onClick={() => setOrder(order === 'recent' ? 'name' : 'recent')} data-testid="project-order">
                  {order === 'recent' ? 'Latest first' : 'By name'}
                </button>
              )}
            </div>
            {projects && projects.length > 5 && (
              <div className={styles.projectSearch}>
                <Search size={15} />
                <input aria-label="Search projects" placeholder="Search projects" value={search} onChange={event => setSearch(event.target.value)} />
                {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><X size={15} /></button>}
              </div>
            )}
            {!matches?.length && <div className={styles.menuEmpty} role="status">
              {failure ? 'Couldn’t load projects. Reopen this menu to retry.' : !projects ? 'Loading projects…' : search ? 'No matching projects' : 'No saved projects yet'}
            </div>}
            {matches?.map(project => (
              <div key={project.id} className={styles.menuRow}>
                <button type="button" role="menuitem" className={styles.menuItem} aria-label={project.name} title={project.name}
                  aria-current={project.id === currentId || undefined} onClick={() => run(() => {
                    if (project.id !== currentId) void openProject(project.id)
                  })}>
                  <Icons.Projects />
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
            {!all && !search && projects && projects.length > RECENT && (
              <button type="button" className={`${styles.menuItem} ${styles.menuMore}`} onClick={() => setAll(true)} data-testid="all-projects">
                All projects ({projects.length})
              </button>
            )}
          </div>
          <div className={styles.menuSeparator} />
          <div role="group" aria-label="Help and settings">
            <div className={styles.menuSection}>Help and settings</div>
            <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(openHelp)} data-testid="projects-help">
              <BookOpen /> Help Center
            </button>
            <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(() => setProjectDialog('report'))} data-testid="projects-report">
              <Flag /> Report a problem…
            </button>
            <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(() => setProjectDialog('settings'))} data-testid="projects-settings">
              <Settings /> Settings…
            </button>
          </div>
          {/* On phones the account button in the bar does all of this. */}
          {!phone && (account === 'signed-in' || account === 'signed-out') && (
            <>
              <div className={styles.menuSeparator} />
              <div role="group" aria-label="Your account">
                <div className={styles.menuSection}>Your account</div>
                {account === 'signed-in' && user ? (
                  <>
                    <div className={styles.menuWho} title={user.email ?? undefined}>{user.email ?? 'Signed in'}</div>
                    <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(() => void signOut())} data-testid="projects-sign-out">
                      <Icons.SignOut /> Sign out
                    </button>
                    <div className={styles.menuDanger}>
                      <button type="button" role="menuitem" className={`${styles.menuItem} ${styles.menuItemDanger}`} onClick={() => run(() => setLeaving(true))} data-testid="projects-delete-account">
                        <Icons.Trash /> Delete account…
                      </button>
                      <small>Asks you to confirm first</small>
                    </div>
                  </>
                ) : (
                  <button type="button" role="menuitem" className={styles.menuItem} onClick={() => run(openAuthDialog)} data-testid="projects-sign-in">
                    <Icons.User /> Sign in or create an account
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
      {leaving && user && <DeleteAccountDialog user={user} onClose={() => setLeaving(false)} />}
      {deleting && <DeleteProjectDialog project={deleting} onClose={() => setDeleting(null)} />}
    </div>
  )
}
