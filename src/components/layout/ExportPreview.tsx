import { useEffect, useMemo, useRef, useState } from 'react'
import type { Project, Scene } from '../../engine/types'
import { useStills } from '../../hooks/useStills'
import { useScenePlayer } from '../../hooks/useScenePlayer'
import { formatSeconds } from '../../utils/format'
import { Icons } from '../icons'
import styles from './ExportDialog.module.css'

/** Sharp enough beside the settings, and light enough for phones. */
const LONGEST_SIDE = 960
/** Pictures on the strip of film below it. */
const STRIP = 8

/** The finished video, in the shape it will have, above a strip of its film. While the file is made, the strip shows how far it is: `made` is a share. */
export function ExportPreview({ project, original, scene, sceneIndex, startFrame, speed, disabled, made }: { project: Project; original: Project; scene: Scene; sceneIndex: number; startFrame: number; speed: number; disabled: boolean; made: number | null }) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const scale = Math.min(1, LONGEST_SIDE / Math.max(project.width, project.height))
  const width = project.width * scale
  const height = project.height * scale
  const [fit, setFit] = useState(0)
  const { stageRef, frame, setFrame, playing, setPlaying, setSoundOn, ready, duration } = useScenePlayer(project, scene, { scale, startFrame, speed })

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    const update = () => setFit(Math.min(viewport.clientWidth / width, viewport.clientHeight / height))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [width, height])

  const jobs = useMemo(() => Array.from({ length: STRIP }, (_, index) => ({ project: original, frame: Math.min(duration - 1, Math.round(((index + 0.5) / STRIP) * duration)) })), [original, duration])
  // First the picture itself, then its film.
  const stills = useStills(jobs, sceneIndex, 200, disabled || playing || !ready)
  const at = made ?? frame / Math.max(1, duration - 1)

  // Rendering the file and playing at once would slow both down.
  useEffect(() => {
    if (disabled) setPlaying(false)
  }, [disabled, setPlaying])

  return (
    <div className={styles.preview}>
      <div ref={viewportRef} className={styles.viewport}>
        <div ref={stageRef} className={styles.stage} data-ready={ready || undefined} style={{ width, height, transform: `translate(-50%, -50%) scale(${fit})` }} data-testid="export-preview" data-frame={frame} />
      </div>
      <div className={styles.player}>
        <button
          type="button"
          className={styles.play}
          disabled={disabled}
          aria-label={playing ? 'Pause' : 'Play'}
          onClick={() => {
            setSoundOn(true)
            setPlaying(!playing)
          }}
          data-close
          data-testid="export-play"
        >
          {playing ? <Icons.Pause /> : <Icons.Play />}
        </button>
        <div className={styles.film} data-making={made !== null || undefined}>
          {stills.length === 0 ? <i /> : jobs.map(({ frame: taken }, index) => <i key={taken} style={stills[index] ? { backgroundImage: `url(${stills[index]})` } : undefined} />)}
          <b style={{ left: `${at * 100}%` }} />
          <input
            type="range"
            min={0}
            max={Math.max(1, duration - 1)}
            value={frame}
            disabled={disabled}
            aria-label="Position in the video"
            aria-valuetext={`${formatSeconds(frame / project.fps / speed)} of ${formatSeconds(duration / project.fps / speed)}`}
            onChange={(event) => {
              setPlaying(false)
              setFrame(Number(event.target.value))
            }}
            data-testid="export-scrub"
          />
        </div>
        <span>
          {formatSeconds(frame / project.fps / speed)}
          <i>{formatSeconds(duration / project.fps / speed)}</i>
        </span>
      </div>
    </div>
  )
}
