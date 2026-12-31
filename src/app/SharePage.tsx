import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { Project } from '../engine/types'
import type { ProjectTemplate } from '../engine/templates'
import { fitWords } from '../services/fit-words'
import { templateSummary, templateTitle } from '../site/template-text'
import { designLink } from '../services/design-link'
import { useScenePlayer } from '../hooks/useScenePlayer'
import { loadSharedProject } from '../services/cloud/cloud-session'
import type { ShareMode } from '../services/share-template'
import { withSamples } from '../components/layout/sample-pictures'
import { photoSlots } from '../engine/picture-frames'
import { formatTimecode } from '../utils/format'
import { Icons } from '../components/icons'
import { MusicCredits } from '../components/ui/MusicCredits'
import { musicCredits } from '../engine/credits'
import { Logo } from '../components/ui/Logo'
import { ThemeToggle } from '../components/ui/ThemeSwitch'
import styles from './SharePage.module.css'

type LoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; project: Project; mode: ShareMode; maker: string }

/**
 * Public, read-only viewer for a shared animation (/share/<id>).
 * Loads the snapshot without sign-in, validates it, and plays it with the same
 * renderer used for export. Visitors cannot see anything else. If the owner
 * shared it as a template, `onUse` gets it, to be opened as a project of the visitor's own.
 */
export function SharePage({ shareId, onUse }: { shareId: string; onUse: (template: Project) => void }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' })

  useEffect(() => {
    let active = true
    loadSharedProject(shareId).then((result) => {
      if (!active) return
      setState(result.ok ? { status: 'ready', project: result.value, mode: result.mode, maker: result.maker } : { status: 'error', message: result.error })
    })
    return () => {
      active = false
    }
  }, [shareId])

  return <Viewer state={state} onUse={onUse} />
}

/** The public gallery preview never reads the editor's project or any shared media. */
export function GalleryPage({ item, onUse }: { item: ProjectTemplate; onUse: (project: Project) => void }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  useEffect(() => {
    let active = true
    const project: Project = { ...item.create(), design: { kind: 'template', id: item.id } }
    const show = (ready: Project) => active && setState({ status: 'ready', project: ready, mode: 'empty', maker: '' })
    void fitWords(project).then(show, () => show(project))
    return () => {
      active = false
    }
  }, [item])
  return <Viewer state={state} item={item} onUse={onUse} />
}

function Viewer({ state, item, onUse }: { state: LoadState; item?: ProjectTemplate; onUse: (project: Project) => void }) {
  useEffect(() => {
    document.title = item ? templateTitle(item) : state.status === 'ready' ? `${state.project.name} · MotionStudio` : 'Shared animation · MotionStudio'
  }, [state, item])

  if (state.status === 'loading') return null

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <a className={styles.brand} href="/" title="Open MotionStudio">
          <Logo />
          MotionStudio
        </a>
        {state.status === 'ready' && state.mode === 'watch' && (
          <h1 className={styles.title} data-testid="share-title">
            {state.project.name}
          </h1>
        )}
        {state.status === 'ready' && <span className={styles.badge}>{state.mode === 'watch' ? 'View only' : 'Template'}</span>}
        {item && <a className={styles.all} href="/templates">All templates</a>}
        <ThemeToggle />
      </header>
      <main className={styles.main}>
        {state.status === 'error' && (
          <div className={styles.message} role="alert" data-testid="share-error">
            {state.message}
          </div>
        )}
        {state.status === 'ready' && <Shared project={state.project} mode={state.mode} maker={state.maker} item={item} onUse={onUse} />}
      </main>
    </div>
  )
}

function Shared({ project, mode, maker, item, onUse }: { project: Project; mode: ShareMode; maker: string; item?: ProjectTemplate; onUse: (template: Project) => void }) {
  // Empty spaces say little about how an edit looks, so the preview fills them with pictures of the app.
  const shown = useMemo(() => (mode === 'empty' ? withSamples(project, item?.samples) : project), [project, mode, item])
  const sampled = shown !== project
  if (mode === 'watch') return <Player project={project} />
  return (
    <Player project={shown} beside>
      <section className={styles.about} aria-labelledby="template-name">
        <div className={styles.name}>
          <h1 id="template-name" title={project.name} data-testid="share-title">
            {project.name}
          </h1>
          {maker && <p data-testid="share-maker-name">Made by {maker}</p>}
          {item && <p>{templateSummary(item)}</p>}
        </div>
        <dl className={styles.facts} data-testid="template-facts">
          {templateFacts(project, mode).map(({ name, value, ratio }) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                {ratio && <i className={styles.shape} style={{ aspectRatio: ratio }} aria-hidden="true" />}
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <div className={styles.use}>
          <button type="button" className={styles.useButton} onClick={() => onUse(project)} data-testid="use-template">
            <Icons.AutoEdit /> Use this template
          </button>
          <p>{sampled ? 'The pictures are samples. Add your own, change the words, then export. It’s free.' : 'Get your own copy, change what you like, then export. It’s free.'}</p>
        </div>
      </section>
    </Player>
  )
}

/** What somebody wants to know before they start: what to bring, and what comes out. */
function templateFacts(project: Project, mode: ShareMode): { name: string; value: string; ratio?: number }[] {
  const { width, height, fps, scenes } = project
  const spaces = scenes.reduce((total, scene) => total + photoSlots(scene.layers).length, 0)
  const pictures = scenes.some(({ layers }) => layers.some(({ type }) => type === 'image' || type === 'video'))
  const seconds = Math.round((scenes[0].durationFrames / fps) * 10) / 10
  const shape = width === height ? 'Square' : width > height ? 'Wide' : 'Tall'
  return [
    { name: 'Photos or videos', value: spaces > 0 ? `${spaces} to add` : mode === 'full' && pictures ? 'Included' : 'None needed' },
    { name: 'Length', value: seconds < 60 ? `${seconds} ${seconds === 1 ? 'second' : 'seconds'}` : `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s` },
    { name: 'Shape', value: `${shape}, ${proportions(width, height)}`, ratio: width / height },
    ...(scenes.some(({ audio }) => audio.length > 0) ? [{ name: 'Sound', value: 'Included' }] : []),
  ]
}

function proportions(width: number, height: number): string {
  const divisor = (a: number, b: number): number => (b === 0 ? a : divisor(b, a % b))
  const by = divisor(Math.round(width), Math.round(height))
  // 9:16 says something; 683:384 does not.
  return Math.max(width, height) / by <= 21 ? `${width / by}:${height / by}` : `${width} × ${height}`
}

/** With `beside`, what is said about the edit stands next to it where there is room. */
function Player({ project, beside = false, children }: { project: Project; beside?: boolean; children?: ReactNode }) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(1)
  const { stageRef, frame, setFrame, playing, setPlaying, soundOn, setSoundOn, hasSound, duration } = useScenePlayer(project, project.scenes[0], { autoplay: true })

  const design = beside ? null : designLink(project.design)
  // Scale the full-resolution stage to fit the window.
  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    const update = () => {
      const { width, height } = viewport.getBoundingClientRect()
      setFit(Math.min(1, width / project.width, height / project.height))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [project.width, project.height])

  const scrub = useCallback(
    (value: number) => {
      setPlaying(false)
      setFrame(Math.min(duration - 1, Math.max(0, value)))
    },
    [duration, setFrame, setPlaying],
  )

  return (
    <div className={beside ? `${styles.player} ${styles.beside}` : styles.player} style={{ '--ratio': project.width / project.height } as CSSProperties}>
      <div className={styles.viewport} ref={viewportRef}>
        <div
          className={styles.stage}
          style={{ width: project.width, height: project.height, transform: `translate(-50%, -50%) scale(${fit})`, borderRadius: beside ? 14 / fit : undefined }}
          ref={stageRef}
          data-testid="share-stage"
          data-frame={frame}
        />
        {design && (
          <a className={styles.tryDesign} data-testid="try-design" href={design.path} title={design.name}
            style={{ bottom: `max(8px, calc(50% - ${project.height * fit / 2}px + 12px))` }}>
            <Icons.AutoEdit /> {design.kind === 'template' ? 'Use this template' : 'Try this style'} <Icons.ChevronRight />
          </a>
        )}
      </div>
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.play}
          onClick={() => setPlaying((value) => !value)}
          aria-label={playing ? 'Pause' : 'Play'}
          data-testid="share-play"
        >
          {playing ? <Icons.Pause /> : <Icons.Play />}
        </button>
        {hasSound && (
          <button
            type="button"
            className={styles.play}
            onClick={() => setSoundOn((value) => !value)}
            aria-label={soundOn ? 'Turn sound off' : 'Turn sound on'}
            title={soundOn ? 'Turn sound off' : 'Turn sound on'}
            aria-pressed={soundOn}
            data-testid="share-sound"
          >
            {soundOn ? <Icons.Sound /> : <Icons.SoundOff />}
          </button>
        )}
        <input
          type="range"
          className={styles.scrubber}
          min={0}
          max={duration - 1}
          step={1}
          value={frame}
          aria-label="Playback position"
          onChange={(event) => scrub(Number(event.target.value))}
        />
        <span className={styles.time}>
          {formatTimecode(frame, project.fps)} / {formatTimecode(duration - 1, project.fps)}
        </span>
      </div>
      {children}
      <div className={styles.credits}>
        <MusicCredits credits={musicCredits(project)} />
      </div>
    </div>
  )
}
