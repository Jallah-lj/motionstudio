import { useCallback, useEffect, useRef, useState } from 'react'
import { AudioPlayer } from '../audio/audio-player'
import { sortByZIndex } from '../engine/layer-operations'
import type { Project, VideoLayer } from '../engine/types'
import { soundClips, videoAssetOf } from '../engine/video-operations'
import { LiveVideo } from '../render/live-video'
import { loadProjectImages, SceneRenderer } from '../render/scene-renderer'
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
  const scene = project.scenes[0]
  const stageRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const rendererRef = useRef<SceneRenderer | null>(null)
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [fit, setFit] = useState(1)
  const [ready, setReady] = useState(false)
  const duration = scene.durationFrames
  const videosRef = useRef(new Map<VideoLayer, LiveVideo>())
  const hasSound = soundClips(project, scene).length > 0
  // Browsers only allow sound after a click, so it starts off when the page opens.
  const [soundOn, setSoundOn] = useState(false)

  // Build the renderer once images are decoded.
  useEffect(() => {
    let active = true
    const videos = videosRef.current
    for (const layer of sortByZIndex(scene.layers)) {
      const asset = videoAssetOf(project, layer)
      if (layer.type === 'video' && asset) videos.set(layer, new LiveVideo(asset, () => rendererRef.current?.redraw()))
    }
    loadProjectImages(project).then((images) => {
      if (!active || !stageRef.current) return
      rendererRef.current = new SceneRenderer(project, scene, {
        container: stageRef.current,
        images,
        videos: new Map([...videos].map(([layer, video]) => [layer.id, video.element])),
      })
      rendererRef.current.renderFrame(0)
      setReady(true)
    })
    return () => {
      active = false
      for (const video of videos.values()) video.dispose()
      videos.clear()
      rendererRef.current?.destroy()
      rendererRef.current = null
    }
  }, [project, scene])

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

  useEffect(() => {
    if (!ready) return
    for (const [layer, video] of videosRef.current) video.sync(layer, frame, project.fps, playing)
    rendererRef.current?.renderFrame(frame)
  }, [frame, ready, playing, project.fps])

  // Playback clock: advance by elapsed time so speed is right at any refresh rate.
  useEffect(() => {
    if (!playing || !ready) return
    let raf = 0
    let last = performance.now()
    let position = frame
    const audio = new AudioPlayer()
    const playSound = () => {
      if (!soundOn) return
      void audio.play(project, scene, () => ((position + ((performance.now() - last) / 1000) * project.fps) % duration) / project.fps)
    }
    playSound()
    const tick = (now: number) => {
      const next = position + ((now - last) / 1000) * project.fps
      position = next % duration
      last = now
      if (next >= duration) playSound()
      setFrame(Math.floor(position))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      audio.dispose()
    }
    // `frame` is only the starting point; restarting on every frame would stall playback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, ready, project, scene, duration, soundOn])

  const scrub = useCallback(
    (value: number) => {
      setPlaying(false)
      setFrame(Math.min(duration - 1, Math.max(0, value)))
    },
    [duration],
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
