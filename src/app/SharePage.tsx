import { useCallback, useEffect, useRef, useState } from 'react'
import type { Project } from '../engine/types'
import { useScenePlayer } from '../hooks/useScenePlayer'
import { loadSharedProject } from '../services/cloud/cloud-session'
import { formatTimecode } from '../utils/format'
import { Icons } from '../components/icons'
import { MusicCredits } from '../components/ui/MusicCredits'
import { musicCredits } from '../engine/credits'
import { Logo } from '../components/ui/Logo'
import { ThemeMenu } from '../components/ui/ThemeSwitch'
import styles from './SharePage.module.css'

type LoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; project: Project }

/**
 * Public, read-only viewer for a shared animation (/share/<id>).
 * Loads the snapshot without sign-in, validates it, and plays it with the same
 * renderer used for export. Visitors cannot edit or see anything else.
 */
export function SharePage({ shareId }: { shareId: string }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' })

  useEffect(() => {
    let active = true
    loadSharedProject(shareId).then((result) => {
      if (!active) return
      setState(result.ok ? { status: 'ready', project: result.value } : { status: 'error', message: result.error })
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
        <span className={styles.badge}>View only</span>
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
        {state.status === 'ready' && <Player project={state.project} />}
      </main>
    </div>
  )
}

function Player({ project }: { project: Project }) {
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
      <div className={styles.credits}>
        <MusicCredits credits={musicCredits(project)} />
      </div>
    </div>
  )
}
