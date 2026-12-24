import { useEffect, useMemo, useRef } from 'react'
import type { ProjectTemplate } from '../../engine/templates'
import { SceneRenderer } from '../../render/scene-renderer'
import styles from './WelcomeDialog.module.css'

const PREVIEW_WIDTH = 440
const NO_IMAGES = new Map<string, CanvasImageSource>()

/** Thumbnail drawn by the real renderer; it plays while `playing`. */
export function TemplatePreview({ template, playing }: { template: ProjectTemplate; playing: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const rendererRef = useRef<SceneRenderer | null>(null)
  const project = useMemo(() => template.create(), [template])

  useEffect(() => {
    if (!containerRef.current) return
    const renderer = new SceneRenderer(project, project.scenes[0], {
      container: containerRef.current,
      scale: PREVIEW_WIDTH / Math.max(project.width, project.height * (16 / 9)),
      images: NO_IMAGES,
    })
    renderer.renderFrame(template.posterFrame)
    rendererRef.current = renderer
    return () => {
      rendererRef.current = null
      renderer.destroy()
    }
  }, [project, template])

  useEffect(() => {
    if (!playing || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const start = performance.now()
    let request = requestAnimationFrame(function tick(now) {
      const frame = ((now - start) / 1000) * project.fps
      rendererRef.current?.renderFrame(frame % project.scenes[0].durationFrames)
      request = requestAnimationFrame(tick)
    })
    return () => {
      cancelAnimationFrame(request)
      rendererRef.current?.renderFrame(template.posterFrame)
    }
  }, [playing, project, template])

  return <div ref={containerRef} className={styles.preview} style={{ background: project.scenes[0].background }} aria-hidden="true" />
}
