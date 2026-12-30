import { useEffect, useMemo, useRef } from 'react'
import type { ProjectTemplate } from '../../engine/templates'
import { loadPicture } from '../../services/load-picture'
import { SceneRenderer } from '../../render/scene-renderer'
import { playPreview } from './preview-clock'
import type { PreviewMode } from './preview-clock'
import styles from './WelcomeDialog.module.css'

/** Sharp on the largest posters and on dense phone screens. */
const PREVIEW_SIZE = 800

/** Draw the original project at preview resolution, including its authored animation. */
export function TemplatePreview({ template, playing, images: given, size = PREVIEW_SIZE }: { template: Pick<ProjectTemplate, 'create' | 'posterFrame'>; playing: boolean | PreviewMode; images?: ReadonlyMap<string, CanvasImageSource>; size?: number }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const rendererRef = useRef<SceneRenderer | null>(null)
  const frame = useRef(0)
  const project = useMemo(() => template.create(), [template])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let renderer: SceneRenderer | null = null
    let closed = false
    const draw = (images: ReadonlyMap<string, CanvasImageSource>) => {
      if (closed) return
      renderer = new SceneRenderer(project, project.scenes[0], { container, scale: size / Math.max(project.width, project.height), images, mostMoments: 4 })
      frame.current = Math.min(24, template.posterFrame * 0.4)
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
    if (playing === 'paused' || !playing) return
    if (playing === true && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const element = containerRef.current!
    return playPreview(element, playing !== 'ambient', elapsed => {
      if (!rendererRef.current) return
      frame.current = (frame.current + elapsed * project.fps / 1000) % project.scenes[0].durationFrames
      rendererRef.current.renderFrame(frame.current)
    })
  }, [playing, project])

  return <div ref={containerRef} className={styles.preview} style={{ background: project.scenes[0].background, aspectRatio: `${project.width} / ${project.height}` }} aria-hidden="true" />
}
