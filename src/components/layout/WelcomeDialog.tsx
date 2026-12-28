import { useEffect, useRef, useState } from 'react'
import { EDIT_STYLES, editStyle } from '../../engine/edit-styles'
import type { EditStyleId } from '../../engine/edit-styles'
import { BLANK_SIZES, TEMPLATE_CATEGORIES, TEMPLATES } from '../../engine/templates'
import type { ProjectTemplate, TemplateCategory } from '../../engine/templates'
import type { SummaryWithLocation } from '../../services/persistence/synced-repository'
import { createProject } from '../../engine/project-factory'
import type { Project } from '../../engine/types'
import { listProjects, openProject, startNewProject } from '../../services/project-session'
import { fitWords } from '../../services/fit-words'
import { useAutoEditStore } from '../../stores/auto-edit-store'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { isPhone } from '../../utils/download'
import { Icons } from '../icons'
import { Logo } from '../ui/Logo'
import { ThemeMenu } from '../ui/ThemeSwitch'
import { AccountMenu } from './AccountMenu'
import { usePhoneLayout } from '../../hooks/usePhoneLayout'
import { InstallOffer } from './InstallDialog'
import { usePreviewPictures } from './preview-pictures'
import { StylePreview } from './StylePreview'
import { TemplatePoster } from './TemplatePoster'
import { canInstallDesktopApp, getPublicOrigin, WINDOWS_INSTALLER } from '../../services/desktop'
import styles from './WelcomeDialog.module.css'

/** More are behind a button, so the templates stay close. */
const RECENT_LIMIT = 4

const template = (id: string) => TEMPLATES.find((item) => item.id === id)!
/** The three posters at the top; the last one lies in front. */
const FAN = ['newspaper', 'phone-3d', 'fire-portrait'].map(template)
const front = FAN[FAN.length - 1]
/** Shown until a category is chosen: something of every kind, and what fits the time of the year first. */
const SEASON = ['christmas', 'new-year']
const PICKS = ['retro-tv', 'newspaper', 'fire-portrait', 'phone-3d', 'magazine-cover', 'neon-sign', 'shop-promo', 'burning-title', 'wedding', 'birthday', 'kinetic-sale', 'gold-award']
const popular = () => (isHolidaySeason() ? [...SEASON, ...PICKS] : [...PICKS, ...SEASON]).map(template)
type Shelf = TemplateCategory | 'popular' | 'all'
const shelfOf = (shelf: Shelf) => (shelf === 'popular' ? popular() : shelf === 'all' ? TEMPLATES : TEMPLATES.filter(({ category }) => category === shelf))
/** One of each kind, to show how different they are. */
const PRO_EDITS: readonly EditStyleId[] = ['up-in-flames', 'retro-tv', 'front-page', 'deep-space', 'blockbuster']
const SHORT_NAMES: Record<string, string> = { Landscape: 'Wide', Square: 'Square', Portrait: 'Tall' }

const isHolidaySeason = () => [10, 11, 0].includes(new Date().getMonth())

/** Home: unfinished projects, automatic editing, blank canvases and templates. */
export function WelcomeDialog() {
  // Steps aside for the install steps and automatic editing, and is there again when they are cancelled.
  const open = useEditorStore((state) => state.welcomeOpen && state.projectDialog === null)
  return open ? <Welcome /> : null
}

function Welcome() {
  const setOpen = useEditorStore((state) => state.setWelcomeOpen)
  const setProjectDialog = useEditorStore((state) => state.setProjectDialog)
  const currentId = useProjectStore((state) => state.project.id)
  const [recent, setRecent] = useState<SummaryWithLocation[]>([])
  const [showAll, setShowAll] = useState(false)
  // A project nobody has touched yet is nothing to continue.
  const started = useProjectStore((state) => state.project.scenes.some((scene) => scene.layers.length > 0))
  const shown = recent.filter((item) => item.id !== currentId || started)
  /** The front poster builds itself up when the page opens. */
  const [intro, setIntro] = useState(true)
  const [playingId, setPlayingId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [shelf, setShelf] = useState<Shelf>('popular')
  const phone = usePhoneLayout()
  const samples = usePreviewPictures()
  const offer = (
    <div className={styles.offer}>
      <InstallOffer />
    </div>
  )
  const pageRef = useRef<HTMLDivElement>(null)
  const close = () => {
    if (!busy) setOpen(false)
  }

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    pageRef.current?.focus()
    return () => previous?.focus?.()
  }, [])

  useEffect(() => {
    const { fps } = front.create()
    const stop = setTimeout(() => setIntro(false), (front.posterFrame / fps) * 1000 + 400)
    return () => clearTimeout(stop)
  }, [])

  useEffect(() => {
    let active = true
    listProjects()
      .then((items) => {
        if (active) setRecent(items)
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
      await startNewProject(await fitWords(project))
      // Templates animate in from nothing, so open them where they are fully visible.
      useEditorStore.getState().setFrame(frame, project.scenes[0].durationFrames)
    })

  const play = (id: string) => ({
    onPointerEnter: () => setPlayingId(id),
    onPointerLeave: () => setPlayingId(null),
    onFocus: () => setPlayingId(id),
    onBlur: () => setPlayingId(null),
  })
  const card = (item: ProjectTemplate) => (
    <button
      key={item.id}
      type="button"
      className={styles.template}
      disabled={busy}
      onClick={() => start(item.create(), item.posterFrame)}
      {...play(item.id)}
      data-testid={`template-${item.id}`}
    >
      <TemplatePoster template={item} playing={playingId === item.id} />
      <strong>{item.name}</strong>
      <small>{item.description}</small>
    </button>
  )
  const edit = (style: EditStyleId) => {
    useAutoEditStore.getState().change({ style })
    setProjectDialog('auto-edit')
  }
  const goTo = (section: string) => pageRef.current?.querySelector(`[data-section="${section}"]`)?.scrollIntoView({ behavior: 'smooth' })

  return (
    <div
      ref={pageRef}
      className={styles.page}
      role="dialog"
      aria-modal="true"
      aria-label="Home"
      tabIndex={-1}
      data-testid="welcome-dialog"
      onKeyDown={(event) => {
        if (event.key === 'Escape') close()
        // The editor underneath must not react.
        event.stopPropagation()
      }}
    >
      <header className={styles.bar}>
        <Logo size={32} />
        <strong className={styles.brand}>MotionStudio</strong>
        <nav className={styles.nav} aria-label="Home">
          {shown.length > 0 && (
            <button type="button" onClick={() => goTo('projects')}>
              Projects
            </button>
          )}
          <button type="button" onClick={() => goTo('pro-edits')}>
            Pro edits
          </button>
          <button type="button" onClick={() => goTo('templates')}>
            Templates
          </button>
          <button
            type="button"
            onClick={() => {
              close()
              useEditorStore.getState().openLibrary('brand')
            }}
            data-testid="home-brand"
          >
            My brand
          </button>
        </nav>
        <span className={styles.spacer} />
        <ThemeMenu />
        <AccountMenu />
        <button type="button" className={styles.close} onClick={close} disabled={busy} aria-label="Close" title="Back to the editor">
          <Icons.Close />
        </button>
      </header>

      {/* People on phones look for it, so there it comes first. */}
      {phone && offer}

      <section className={styles.hero}>
        <div className={styles.fan}>
          {FAN.map((item) => (
            <button key={item.id} type="button" disabled={busy} aria-label={`Use the ${item.name} template`} onClick={() => start(item.create(), item.posterFrame)} {...play(`fan-${item.id}`)}>
              <TemplatePoster template={item} size={800} playing={playingId === `fan-${item.id}` || (intro && item === front && 'intro')} />
            </button>
          ))}
        </div>
        <div className={styles.pitch}>
          <h1>Make something worth keeping.</h1>
          <p>Bring your photos, clips and a song. MotionStudio cuts them to the beat, and you make it yours.</p>
          <button type="button" className={styles.autoEdit} disabled={busy} onClick={() => setProjectDialog('auto-edit')} data-testid="welcome-auto-edit">
            Start with my photos
            <Icons.ArrowRight />
          </button>
          <div className={styles.blanks} role="group" aria-label="Blank canvas">
            <span>Blank canvas</span>
            {[...BLANK_SIZES].reverse().map((size) => (
              <button
                key={size.id}
                type="button"
                disabled={busy}
                title={`${size.width} × ${size.height}`}
                onClick={() => start(createProject({ width: size.width, height: size.height }))}
                data-testid={`template-${size.id}`}
              >
                <i style={{ aspectRatio: `${size.width} / ${size.height}` }} aria-hidden="true" />
                {SHORT_NAMES[size.name] ?? size.name}
              </button>
            ))}
          </div>
          <div className={styles.legal} data-testid="home-legal">
            <a href={`${getPublicOrigin()}/privacy.html`} target="_blank" rel="noreferrer">Privacy policy</a>
            <a href={`${getPublicOrigin()}/terms.html`} target="_blank" rel="noreferrer">Terms of service</a>
          </div>
        </div>
      </section>

      {shown.length > 0 && (
        <section className={styles.section} data-section="projects">
          <header>
            <h2>Carry on</h2>
            <p>{shown.some(({ location }) => location === 'cloud') ? 'Saved on this device or in your account' : `Saved on this ${isPhone() ? 'phone' : 'device'}`}</p>
          </header>
          <ul className={styles.recent}>
            {(showAll ? shown : shown.slice(0, RECENT_LIMIT)).map((project) => (
              <li key={project.id}>
                <button type="button" disabled={busy} onClick={() => void run(async () => project.id === currentId || openProject(project.id))} data-testid="recent-project">
                  <span className={styles.recentName}>{project.name}</span>
                  <span className={styles.recentMeta}>
                    {project.id === currentId ? <b>Open now</b> : <time dateTime={project.updatedAt}>{new Date(project.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}</time>}
                    {project.location !== 'local' && <Icons.Cloud />}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {!showAll && shown.length > RECENT_LIMIT && (
            <button type="button" className={styles.showAll} onClick={() => setShowAll(true)} data-testid="recent-show-all">
              Show all {shown.length}
            </button>
          )}
        </section>
      )}

      {!phone && offer}

      <section className={styles.section} data-section="pro-edits">
        <header>
          <h2>Pro edits</h2>
          <p>Pick one, add your photos and clips, and it cuts them to the beat</p>
          <button type="button" className={styles.seeAll} disabled={busy} onClick={() => setProjectDialog('auto-edit')} data-testid="pro-edits-all">
            See all {EDIT_STYLES.length}
          </button>
        </header>
        <div className={styles.posters}>
          {PRO_EDITS.map((id) => (
            <button key={id} type="button" className={styles.template} disabled={busy} onClick={() => edit(id)} {...play(`edit-${id}`)} data-testid={`pro-edit-${id}`}>
              <StylePreview style={id} pictures={samples} width={1080} height={1920} playing={playingId === `edit-${id}`} />
              <strong>{editStyle(id).name}</strong>
              <small>{editStyle(id).hint}</small>
            </button>
          ))}
        </div>
      </section>

      <section className={styles.section} data-section="templates">
        <header>
          <h2>Templates</h2>
          <p>Put in your own photos, videos and words</p>
        </header>
        <div className={styles.shelves} role="group" aria-label="Kinds of template">
          {[{ id: 'popular' as const, label: 'Popular' }, ...TEMPLATE_CATEGORIES, { id: 'all' as const, label: `All ${TEMPLATES.length}` }].map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={shelf === id} onClick={() => setShelf(id)} data-testid={`templates-${id}`}>
              {label}
            </button>
          ))}
        </div>
        <div className={styles.strip}>{shelfOf(shelf).map(card)}</div>
        {shelf === 'popular' && (
          <button type="button" className={styles.showAll} onClick={() => setShelf('all')} data-testid="templates-show-all">
            Show all {TEMPLATES.length} templates
          </button>
        )}
      </section>

      {canInstallDesktopApp() && (
        <footer className={styles.download}>
          <a href={WINDOWS_INSTALLER.url} rel="noopener" data-testid="download-windows">
            Download for Windows
          </a>
          <p>
            The same editor as an app, version {WINDOWS_INSTALLER.version} (125 MB). Windows warns about an unknown publisher because the installer isn’t signed yet: choose <b>More info</b>, then <b>Run anyway</b>. On a phone, open this website there and choose <b>Install</b>.
          </p>
        </footer>
      )}
    </div>
  )
}
