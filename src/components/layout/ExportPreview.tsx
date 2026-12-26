import { useEffect, useRef, useState } from 'react'
import type { Project, Scene } from '../../engine/types'
import { useScenePlayer } from '../../hooks/useScenePlayer'
import { formatSeconds } from '../../utils/format'
import { Icons } from '../icons'
import styles from './ExportDialog.module.css'

/** Sharp enough beside the settings, and light enough for phones. */
const LONGEST_SIDE = 960

/** The finished video, in the shape it will have. */
export function ExportPreview({ project, scene, startFrame, speed, disabled }: { project: Project; scene: Scene; startFrame: number; speed: number; disabled: boolean }) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const scale = Math.min(1, LONGEST_SIDE / Math.max(project.width, project.height))
  const width = project.width * scale
  const height = project.height * scale
  const [fit, setFit] = useState(0)
  const { stageRef, frame, playing, setPlaying, setSoundOn, ready, duration } = useScenePlayer(project, scene, { scale, startFrame, speed })

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    const update = () => setFit(Math.min(viewport.clientWidth / width, viewport.clientHeight / height))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [width, height])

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
        <span>
          {formatSeconds(frame / project.fps / speed)} <i>{formatSeconds(duration / project.fps / speed)}</i>
        </span>
      </div>
    </div>
  )
}
