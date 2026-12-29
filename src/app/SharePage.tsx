import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Project } from '../engine/types'
import { useScenePlayer } from '../hooks/useScenePlayer'
import { loadSharedProject } from '../services/cloud/cloud-session'
import type { ShareMode } from '../services/share-template'
import { withSamples } from '../components/layout/sample-pictures'
import { formatTimecode } from '../utils/format'
import { Icons } from '../components/icons'
import { MusicCredits } from '../components/ui/MusicCredits'
import { musicCredits } from '../engine/credits'
import { Logo } from '../components/ui/Logo'
import { ThemeMenu } from '../components/ui/ThemeSwitch'
import styles from './SharePage.module.css'

type LoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; project: Project; mode: ShareMode }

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
      setState(result.ok ? { status: 'ready', project: result.value, mode: result.mode } : { status: 'error', message: result.error })
    })
    return () => {
      active = false
    }
  }, [shareId])

  useEffect(() => {
    document.title = state.status === 'ready' ? `${state.project.name} · MotionStudio` : 'Shared animation · MotionStudio'
  }, [state])

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <a className={styles.brand} href="/" title="Open MotionStudio">
          <Logo />
          MotionStudio
        </a>
        {state.status === 'ready' && (
          <h1 className={styles.title} data-testid="share-title">
            {state.project.name}
          </h1>
        )}
        {state.status === 'ready' && <span className={styles.badge}>{state.mode === 'watch' ? 'View only' : 'Template'}</span>}
        <ThemeMenu />
      </header>
      <main className={styles.main}>
        {state.status === 'loading' && (
          <div className={styles.message} role="status">
            Loading animation…
          </div>
        )}
        {state.status === 'error' && (
          <div className={styles.message} role="alert" data-testid="share-error">
            {state.message}
          </div>
        )}
        {state.status === 'ready' && <Shared project={state.project} mode={state.mode} onUse={onUse} />}
      </main>
    </div>
  )
}

function Shared({ project, mode, onUse }: { project: Project; mode: ShareMode; onUse: (template: Project) => void }) {
  // Empty spaces say little about how an edit looks, so the preview fills them with pictures of the app.
  const shown = useMemo(() => (mode === 'empty' ? withSamples(project) : project), [project, mode])
  const sampled = shown !== project
  return (
    <Player project={shown}>
      {mode !== 'watch' && (
        <div className={styles.use}>
          <button type="button" className={styles.useButton} onClick={() => onUse(project)} data-testid="use-template">
            <Icons.AutoEdit /> Use this template
          </button>
          <p>{sampled ? 'The pictures are samples. Add your own, change the words, then export. It’s free.' : 'Get your own copy, change what you like, then export. It’s free.'}</p>
        </div>
      )}
    </Player>
  )
}

function Player({ project, children }: { project: Project; children?: ReactNode }) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(1)
  const { stageRef, frame, setFrame, playing, setPlaying, soundOn, setSoundOn, hasSound, duration } = useScenePlayer(project, project.scenes[0], { autoplay: true })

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
    <div className={styles.player}>
      <div className={styles.viewport} ref={viewportRef}>
        <div
          className={styles.stage}
          style={{ width: project.width, height: project.height, transform: `translate(-50%, -50%) scale(${fit})` }}
          ref={stageRef}
          data-testid="share-stage"
          data-frame={frame}
        />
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
