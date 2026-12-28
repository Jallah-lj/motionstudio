import { useEffect, useMemo, useRef } from 'react'
import type { ProjectTemplate } from '../../engine/templates'
import { loadPicture } from '../../services/load-picture'
import { SceneRenderer } from '../../render/scene-renderer'
import styles from './WelcomeDialog.module.css'

/** Sharp on the largest posters and on dense phone screens. */
const PREVIEW_SIZE = 800

/** Thumbnail drawn by the real renderer. While `playing` it goes on from the still; with 'intro' it builds up to the still once. */
export function TemplatePreview({ template, playing, images: given, size = PREVIEW_SIZE }: { template: Pick<ProjectTemplate, 'create' | 'posterFrame'>; playing: boolean | 'intro'; images?: ReadonlyMap<string, CanvasImageSource>; size?: number }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const rendererRef = useRef<SceneRenderer | null>(null)
  const project = useMemo(() => template.create(), [template])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let renderer: SceneRenderer | null = null
    let closed = false
    const draw = (images: ReadonlyMap<string, CanvasImageSource>) => {
      if (closed) return
      renderer = new SceneRenderer(project, project.scenes[0], { container, scale: size / Math.max(project.width, project.height), images, mostMoments: 4 })
      renderer.renderFrame(template.posterFrame)
      rendererRef.current = renderer
    }
    // What is not there yet, such as the objects that come with the app, is loaded first.
    const missing = project.assets.filter(({ id }) => !given?.has(id))
    if (missing.length === 0) draw(given ?? new Map())
    else
      Promise.all(missing.map(async (asset) => [asset.id, await loadPicture(asset)] as const))
        .then((images) => draw(new Map([...(given ?? []), ...images])))
        .catch((error: unknown) => console.warn('Template preview failed', error))
    return () => {
      closed = true
      rendererRef.current = null
      renderer?.destroy()
    }
  }, [project, template, given, size])

  useEffect(() => {
    if (!playing || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const start = performance.now()
    let request = requestAnimationFrame(function tick(now) {
      const passed = Math.max(0, (now - start) / 1000) * project.fps
      const frame = playing === 'intro' ? Math.min(passed, template.posterFrame) : template.posterFrame + passed
      rendererRef.current?.renderFrame(frame % project.scenes[0].durationFrames)
      request = requestAnimationFrame(tick)
    })
    return () => {
      cancelAnimationFrame(request)
      rendererRef.current?.renderFrame(template.posterFrame)
    }
  }, [playing, project, template])

  return <div ref={containerRef} className={styles.preview} style={{ background: project.scenes[0].background, aspectRatio: `${project.width} / ${project.height}` }} aria-hidden="true" />
}
