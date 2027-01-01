import { CircleHelp, Expand, Search, Settings, X } from 'lucide-react'
import { openHelp } from '../../app/help-navigation'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { EDIT_STYLES, editStyle } from '../../engine/edit-styles'
import type { EditStyleId } from '../../engine/edit-styles'
import { BLANK_SIZES, TEMPLATE_CATEGORIES, TEMPLATES } from '../../engine/templates'
import type { ProjectTemplate, TemplateCategory } from '../../engine/templates'
import type { SummaryWithLocation } from '../../services/persistence/synced-repository'
import { createProject } from '../../engine/project-factory'
import type { Project } from '../../engine/types'
import { listProjects, openProject, startNewProject } from '../../services/project-session'
import { withExamples } from '../../services/example-pictures'
import { fitWords } from '../../services/fit-words'
import { photoSlots } from '../../engine/picture-frames'
import { useAutoEditStore } from '../../stores/auto-edit-store'
import { useEditorStore } from '../../stores/editor-store'
import { useSelectionStore } from '../../stores/selection-store'
import { useProjectStore } from '../../stores/project-store'
import { isPhone } from '../../utils/download'
import { Icons } from '../icons'
import { Logo } from '../ui/Logo'
import { ThemeToggle } from '../ui/ThemeSwitch'
import { AccountMenu } from './AccountMenu'
import { usePhoneLayout } from '../../hooks/usePhoneLayout'
import { InstallOffer } from './InstallDialog'
import { usePreviewPictures } from './preview-pictures'
import { FeatureDemos } from './FeatureDemos'
import { useGalleryPlayback } from './gallery-playback'
import { GalleryPlayback } from './GalleryPlayback'
import { SolidShowcase } from './SolidShowcase'
import { TemplateDetails } from './TemplateDetails'
import { findTemplates, TEMPLATE_SHAPES } from './template-search'
import type { TemplateShape } from './template-search'
import showcase from './Showcase.module.css'
import { FeatureReel } from './FeatureReel'
import { StylePreview } from './StylePreview'
import { TemplatePoster } from './TemplatePoster'
import { canInstallDesktopApp, getPublicOrigin, MICROSOFT_STORE_URL, WINDOWS_INSTALLER } from '../../services/desktop'
import styles from './WelcomeDialog.module.css'

/** More are behind a button, so the templates stay close. */
const RECENT_LIMIT = 4

const template = (id: string) => TEMPLATES.find((item) => item.id === id)!
/** Shown until a category is chosen: something of every kind, and what fits the time of the year first. */
const SEASON = ['christmas', 'new-year']
const PICKS = ['epic-3d-title', 'product-podium', 'retro-tv', 'solid-words', 'newspaper', 'glass-gallery', 'letter-blocks', 'magazine-cover', 'neon-sign', 'shop-promo', 'prompt-to-picture', 'burning-title', 'phone-3d', 'wedding', 'birthday']
const popular = () => (isHolidaySeason() ? [...SEASON, ...PICKS] : [...PICKS, ...SEASON]).map(template)
type Shelf = TemplateCategory | 'popular' | 'all'
const shelfOf = (shelf: Shelf) => (shelf === 'popular' ? popular() : shelf === 'all' ? TEMPLATES : TEMPLATES.filter(({ category }) => category === shelf))
/** One of each kind, to show how different they are. */
const PRO_EDITS: readonly EditStyleId[] = ['epic-trailer', 'retro-tv', 'feature-film', 'up-in-flames', 'music-video']
const ratios = new Map<string, number>()
/** Width against height, which decides how much of a row a template takes. */
function ratioOf(item: ProjectTemplate): number {
  if (!ratios.has(item.id)) {
    const { width, height } = item.create()
    ratios.set(item.id, width / height)
  }
  return ratios.get(item.id)!
}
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
  const [playingId, setPlayingId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [shelf, setShelf] = useState<Shelf>('popular')
  const [query, setQuery] = useState('')
  const [shape, setShape] = useState<TemplateShape | null>(null)
  const [detailsOf, setDetailsOf] = useState<ProjectTemplate | null>(null)
  const searching = query.trim() !== ''
  // A search looks at every kind; the shape narrows whatever is shown.
  const offered = findTemplates(searching ? TEMPLATES : shelfOf(shelf), query, shape)
  const phone = usePhoneLayout()
  const samples = usePreviewPictures()
  const autoplay = useGalleryPlayback()
  const playback = (id: string) => !autoplay || busy || detailsOf ? 'paused' : playingId === id ? 'focused' : 'ambient'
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
  const start = (project: Project, frame = 0, layerId?: string) =>
    void run(async () => {
      await startNewProject(await fitWords(project))
      // Templates animate in from nothing, so open them where they are fully visible.
      useEditorStore.getState().setFrame(frame, project.scenes[0].durationFrames)
      if (layerId) useSelectionStore.getState().select(layerId)
    })

  const play = (id: string) => ({
    onPointerEnter: () => setPlayingId(id),
    onPointerLeave: () => setPlayingId(null),
    onFocus: () => setPlayingId(id),
    onBlur: () => setPlayingId(null),
  })
  const open = (item: ProjectTemplate) =>
    void run(async () => {
      const project = await withExamples(await fitWords({ ...item.create(), design: { kind: 'template', id: item.id } }), item.samples)
      await startNewProject(project)
      useEditorStore.getState().setFrame(item.posterFrame, project.scenes[0].durationFrames)
      const places = photoSlots(project.scenes[0].layers).length
      if (places > 0) useEditorStore.getState().notify('info', places === 1 ? 'The photo is an example. Double-click it to use your own.' : `The ${places} photos are examples. Double-click one to use your own.`)
    })
  const card = (item: ProjectTemplate) => (
    <div key={item.id} className={styles.card} style={{ '--ratio': ratioOf(item) } as CSSProperties}>
      <button type="button" className={styles.template} disabled={busy} onClick={() => open(item)} {...play(item.id)} data-testid={`template-${item.id}`}>
        <TemplatePoster template={item} playing={playback(item.id)} />
        <strong>{item.name}</strong>
        <small>{item.description}</small>
      </button>
      <button type="button" className={styles.look} disabled={busy} aria-label={`Preview ${item.name}`} title="Preview" onClick={() => setDetailsOf(item)} data-testid={`preview-${item.id}`}>
        <Expand size={16} />
      </button>
    </div>
  )
  const edit = (style: EditStyleId) => {
    useAutoEditStore.getState().change({ style })
    setProjectDialog('auto-edit')
  }
  const goTo = (section: string) => pageRef.current?.querySelector(`[data-section="${section}"]`)?.scrollIntoView({ behavior: 'smooth' })

  return (
    <>
    <div
      ref={pageRef}
      className={styles.page}
      inert={detailsOf !== null}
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
          <button type="button" onClick={() => goTo('depth')}>
            3D
          </button>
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
        <div className={styles.support}>
          <button type="button" data-testid="home-settings" disabled={busy} onClick={() => setProjectDialog('settings')} aria-label="Settings" title="Settings"><Settings size={18} /></button>
          <button type="button" data-testid="home-help" disabled={busy} onClick={openHelp} aria-label="Help Center" title="Help Center"><CircleHelp size={18} /></button>
        </div>
        <GalleryPlayback />
        <ThemeToggle />
        <AccountMenu />
        <button type="button" className={styles.close} onClick={close} disabled={busy} aria-label="Close" title="Back to the editor">
          <Icons.Close />
        </button>
      </header>

      {/* People on phones look for it, so there it comes first. */}
      {phone && offer}

      <section className={styles.hero}>
        <FeatureReel start={start} busy={busy} />
        <div className={styles.pitch}>
          <h1>Make something worth keeping.</h1>
          <p>Bring your photos, clips and a song. MotionStudio cuts them to the beat, and you make it yours.</p>
          <button type="button" className={styles.autoEdit} disabled={busy} onClick={() => setProjectDialog('auto-edit')} data-testid="welcome-auto-edit">
            Start with my photos
            <Icons.ArrowRight />
          </button>
          <button type="button" className={styles.produce} disabled={busy} onClick={() => setProjectDialog('production')} data-testid="welcome-production">
            <Icons.Production />
            <span>
              <b>Produce a full film</b>
              <small>Shot plan, titles, colour, music and credits for 19 kinds of video</small>
            </span>
          </button>
          <div className={styles.ways}>
            <button type="button" className={styles.produce} disabled={busy} onClick={() => setProjectDialog('script')} data-testid="welcome-script">
              <Icons.TextStyles />
              <span>
                <b>Script to video</b>
                <small>A voice reads it, captions follow</small>
              </span>
            </button>
            <button type="button" className={styles.produce} disabled={busy} onClick={() => setProjectDialog('record')} data-testid="welcome-record">
              <Icons.Video />
              <span>
                <b>Record</b>
                <small>Camera or screen, with your text</small>
              </span>
            </button>
          </div>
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
            <a href={`${getPublicOrigin()}/templates`} target="_blank" rel="noreferrer">All templates</a>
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

      <section className={styles.section} data-section="depth">
        <SolidShowcase start={start} busy={busy || detailsOf !== null} />
      </section>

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
              <StylePreview style={id} pictures={samples} width={1080} height={1920} playing={playback(`edit-${id}`)} />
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
        <div className={styles.finder}>
          <label className={styles.search}>
            <Search size={17} aria-hidden="true" />
            <input type="search" aria-label="Search templates" placeholder="Search templates" value={query} onChange={(event) => setQuery(event.target.value)} data-testid="template-search" />
            {searching && (
              <button type="button" aria-label="Clear search" onClick={() => setQuery('')}>
                <X size={16} />
              </button>
            )}
          </label>
          <div className={styles.shapes} role="group" aria-label="Shape">
            {TEMPLATE_SHAPES.map(({ id, label }) => (
              <button key={id} type="button" aria-pressed={shape === id} onClick={() => setShape(shape === id ? null : id)} data-testid={`shape-${id}`}>
                <i data-shape={id} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </div>
        {!searching && (
          <div className={styles.shelves} role="group" aria-label="Kinds of template">
            {[{ id: 'popular' as const, label: 'Popular' }, ...TEMPLATE_CATEGORIES, { id: 'all' as const, label: `All ${TEMPLATES.length}` }].map(({ id, label }) => (
              <button key={id} type="button" aria-pressed={shelf === id} onClick={() => setShelf(id)} data-testid={`templates-${id}`}>
                {label}
              </button>
            ))}
          </div>
        )}
        <p className={styles.found} role="status" data-testid="templates-found">
          {searching || shape ? `${offered.length} ${offered.length === 1 ? 'template' : 'templates'}` : ''}
        </p>
        <div key={searching ? 'search' : shelf} className={styles.strip}>{offered.map(card)}</div>
        {offered.length === 0 && (
          <div className={styles.nothing}>
            <p>{searching ? `Nothing found for “${query.trim()}”.` : 'No template of this kind has that shape.'}</p>
            <button type="button" className={styles.showAll} onClick={() => { setQuery(''); setShape(null); setShelf('all') }}>
              See all templates
            </button>
          </div>
        )}
        {shelf === 'popular' && !searching && (
          <button type="button" className={styles.showAll} onClick={() => setShelf('all')} data-testid="templates-show-all">
            Show all {TEMPLATES.length} templates
          </button>
        )}
      </section>

      <section className={styles.section} data-section="tools">
        <header>
          <h2>Made with the same tools you get</h2>
          <p>Open any of these and see how it is built</p>
        </header>
        <FeatureDemos templates={TEMPLATES} busy={busy} playback={playback} hover={play} onOpen={open} />
      </section>

      <section className={styles.section} data-section="start">
        <div className={showcase.closing}>
          <div>
            <h2>Your turn.</h2>
            <p>No account and no watermark. Your work is saved on this device while you go.</p>
            <button type="button" className={styles.autoEdit} disabled={busy} onClick={() => setProjectDialog('auto-edit')}>
              Start with my photos
              <Icons.ArrowRight />
            </button>
          </div>
          <TemplatePoster template={template('shapes-in-balance')} playing={playback('closing')} size={720} />
        </div>
      </section>

      <footer className={styles.footer}>
        <div className={styles.footerBrand}>
          <Logo size={36} />
          <strong>MotionStudio</strong>
          <p>Video editing that runs on your own device. No watermark on anything you make.</p>
        </div>
        <nav aria-label="Create">
          <h3>Create</h3>
          <button type="button" disabled={busy} onClick={() => setProjectDialog('auto-edit')}>Auto edit</button>
          <button type="button" onClick={() => goTo('templates')}>Templates</button>
          <button type="button" onClick={() => goTo('depth')}>3D words</button>
          <button type="button" onClick={() => { close(); useEditorStore.getState().openLibrary('brand') }}>My brand</button>
        </nav>
        <nav aria-label="Support">
          <h3>Support</h3>
          <button type="button" disabled={busy} onClick={openHelp}>Help Center</button>
          <button type="button" disabled={busy} onClick={() => setProjectDialog('report')} data-testid="home-report">Report a problem</button>
          <button type="button" disabled={busy} onClick={() => setProjectDialog('settings')}>Settings</button>
        </nav>
        <nav aria-label="MotionStudio">
          <h3>MotionStudio</h3>
          <a href={`${getPublicOrigin()}/templates`} target="_blank" rel="noreferrer">All templates</a>
          <a href={`${getPublicOrigin()}/privacy.html`} target="_blank" rel="noreferrer">Privacy policy</a>
          <a href={`${getPublicOrigin()}/terms.html`} target="_blank" rel="noreferrer">Terms of service</a>
        </nav>
        {canInstallDesktopApp() && (
          <div className={styles.download}>
            <a href={MICROSOFT_STORE_URL} target="_blank" rel="noopener" data-testid="windows-store">
              <Icons.Monitor />
              Get it from the Microsoft Store
            </a>
            <p>
              The same editor as a Windows app. It’s free, and the Store keeps it up to date. On a phone, open this website there and choose <b>Install</b>.
              <small>
                Can’t use the Store? <a href={WINDOWS_INSTALLER.url} rel="noopener" data-testid="download-windows">Download version {WINDOWS_INSTALLER.version}</a> (125 MB). Windows will warn about an unknown publisher: choose <b>More info</b>, then <b>Run anyway</b>.
              </small>
            </p>
          </div>
        )}
      </footer>
    </div>
    {detailsOf && <TemplateDetails template={detailsOf} onClose={() => setDetailsOf(null)} onUse={() => { setDetailsOf(null); open(detailsOf) }} />}
    </>
  )
}
