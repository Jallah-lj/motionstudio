import { useEffect, useMemo, useRef } from 'react'
import type { ProjectTemplate } from '../../engine/templates'
import { loadPicture } from '../../services/load-picture'
import { SceneRenderer } from '../../render/scene-renderer'
import styles from './WelcomeDialog.module.css'

const PREVIEW_WIDTH = 440

/** Thumbnail drawn by the real renderer; it plays while `playing`. */
export function TemplatePreview({ template, playing }: { template: ProjectTemplate; playing: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const rendererRef = useRef<SceneRenderer | null>(null)
  const project = useMemo(() => template.create(), [template])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let renderer: SceneRenderer | null = null
    let closed = false
    const draw = (images: Map<string, CanvasImageSource>) => {
      if (closed) return
      renderer = new SceneRenderer(project, project.scenes[0], { container, scale: PREVIEW_WIDTH / Math.max(project.width, project.height), images })
      renderer.renderFrame(template.posterFrame)
      rendererRef.current = renderer
    }
    if (project.assets.length === 0) draw(new Map())
    else
      Promise.all(project.assets.map(async (asset) => [asset.id, await loadPicture(asset)] as const))
        .then((images) => draw(new Map(images)))
        .catch((error: unknown) => console.warn('Template preview failed', error))
    return () => {
      closed = true
      rendererRef.current = null
      renderer?.destroy()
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
