import { useEffect, useState } from 'react'
import { BLANK_SIZES, TEMPLATES } from '../../engine/templates'
import type { ProjectTemplate } from '../../engine/templates'
import type { SummaryWithLocation } from '../../services/persistence/synced-repository'
import { createProject } from '../../engine/project-factory'
import type { Project } from '../../engine/types'
import { listProjects, openProject, startNewProject } from '../../services/project-session'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { Icons } from '../icons'
import { Modal } from '../ui/Modal'
import { InstallOffer } from './InstallDialog'
import { TemplatePreview } from './TemplatePreview'
import { canInstallDesktopApp, WINDOWS_INSTALLER } from '../../services/desktop'
import styles from './WelcomeDialog.module.css'

const RECENT_LIMIT = 5

/** Start screen: blank canvases, templates and recent projects. */
export function WelcomeDialog() {
  // Steps aside for the install steps and is there again when they close.
  const open = useEditorStore((state) => state.welcomeOpen && state.projectDialog !== 'install')
  return open ? <Welcome /> : null
}

function Welcome() {
  const setOpen = useEditorStore((state) => state.setWelcomeOpen)
  const setProjectDialog = useEditorStore((state) => state.setProjectDialog)
  const currentId = useProjectStore((state) => state.project.id)
  const [recent, setRecent] = useState<SummaryWithLocation[]>([])
  const [playingId, setPlayingId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    listProjects()
      .then((items) => {
        if (active) setRecent(items.filter((item) => item.id !== currentId).slice(0, RECENT_LIMIT))
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [currentId])

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    try {
      await action()
      setOpen(false)
    } finally {
      setBusy(false)
    }
  }
  const start = (project: Project, frame = 0) =>
    void run(async () => {
      await startNewProject(project)
      // Templates animate in from nothing, so open them where they are fully visible.
      useEditorStore.getState().setFrame(frame, project.scenes[0].durationFrames)
    })

  const card = (template: ProjectTemplate) => (
    <button
      key={template.id}
      type="button"
      className={styles.template}
      disabled={busy}
      onClick={() => start(template.create(), template.posterFrame)}
      onPointerEnter={() => setPlayingId(template.id)}
      onPointerLeave={() => setPlayingId(null)}
      onFocus={() => setPlayingId(template.id)}
      onBlur={() => setPlayingId(null)}
      data-testid={`template-${template.id}`}
    >
      <TemplatePreview template={template} playing={playingId === template.id} />
      <strong>{template.name}</strong>
      <small>{template.description}</small>
    </button>
  )

  return (
    <Modal title="Start something new" onClose={() => setOpen(false)} testId="welcome-dialog" size="wide" locked={busy}>
      <button
        type="button"
        className={styles.autoEdit}
        disabled={busy}
        onClick={() => {
          setOpen(false)
          setProjectDialog('auto-edit')
        }}
        data-testid="welcome-auto-edit"
      >
        <Icons.AutoEdit />
        <span>
          <strong>Auto edit</strong>
          <small>Add photos, clips and a song. Get a finished video, cut to the beat.</small>
        </span>
      </button>
      <InstallOffer />
      <h3 className={styles.heading}>Start empty</h3>
      <div className={styles.blanks}>
        {BLANK_SIZES.map((size) => (
          <button
            key={size.id}
            type="button"
            className={styles.blank}
            disabled={busy}
            onClick={() => start(createProject({ width: size.width, height: size.height }))}
            data-testid={`template-${size.id}`}
          >
            <span className={styles.blankShape} style={{ aspectRatio: `${size.width} / ${size.height}` }} aria-hidden="true">
              <Icons.Plus />
            </span>
            <span>
              <strong>{size.name}</strong>
              <small>
                {size.width} × {size.height}
              </small>
            </span>
          </button>
        ))}
      </div>

      <h3 className={styles.heading}>Celebrations and business</h3>
      <div className={`${styles.templates} ${styles.upright}`}>{TEMPLATES.filter(({ photos }) => photos).map(card)}</div>
      <h3 className={styles.heading}>Titles and loops</h3>
      <div className={styles.templates}>{TEMPLATES.filter(({ photos }) => !photos).map(card)}</div>

      {recent.length > 0 && (
        <>
          <h3 className={styles.heading}>Recent projects</h3>
          <ul className={styles.recent}>
            {recent.map((project) => (
              <li key={project.id}>
                <button type="button" disabled={busy} onClick={() => void run(() => openProject(project.id))} data-testid="recent-project">
                  <span className={styles.recentName}>{project.name}</span>
                  {project.location !== 'local' && <Icons.Cloud />}
                  <time dateTime={project.updatedAt}>{new Date(project.updatedAt).toLocaleDateString()}</time>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {canInstallDesktopApp() && (
        <aside className={styles.download}>
          <a href={WINDOWS_INSTALLER.url} rel="noopener" data-testid="download-windows">
            Download for Windows
          </a>
          <p>
            The same editor as an app, version {WINDOWS_INSTALLER.version} (125 MB). Windows warns about an unknown publisher because the installer isn’t signed yet: choose <b>More info</b>, then <b>Run anyway</b>. On a phone, open this website there and choose <b>Install</b>.
          </p>
        </aside>
      )}
    </Modal>
  )
}
