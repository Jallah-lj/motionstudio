import { ArrowUpRight, Blend, Pause, Play, SlidersHorizontal, Type } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Project } from '../../engine/types'
import { gradePicture } from '../../render/picture-grade'
import { SceneRenderer } from '../../render/scene-renderer'
import { fitWords } from '../../services/fit-words'
import { loadPicture } from '../../services/load-picture'
import { createFeatureFilm } from './feature-film'
import styles from './FeatureReel.module.css'

const chapters = [
  { name: 'Motion titles', detail: 'Rise by letter', icon: Type, start: 0, still: 72 },
  { name: 'Transitions', detail: 'Whip pan & light leak', icon: Blend, start: 150, still: 239 },
  { name: 'Color grading', detail: 'Noir to golden hour', icon: SlidersHorizontal, start: 300, still: 352 },
]
const reducedMotion = '(prefers-reduced-motion: reduce)'
/** A computer without a graphics card takes a second for what should take a hundredth. */
const SLOW_MS = 150
const time = (seconds: number) => '0:' + String(Math.floor(seconds)).padStart(2, '0')

/** Each colour look is constant throughout the shot. Cache it once for playback,
 * leaving the original project's adjustments, keys and assets intact for editing. */
function previewRenderer(project: Project, container: HTMLDivElement, pictures: ReadonlyMap<string, HTMLImageElement>) {
  const width = Math.min(944, Math.ceil(container.clientWidth * Math.max(window.devicePixelRatio, 1.4)))
  const scale = width / project.width
  const [scene] = project.scenes
  const images = new Map<string, CanvasImageSource>(pictures)
  const layers = scene.layers.map(layer => {
    if (layer.type !== 'image' || !layer.adjust) return layer
    const source = pictures.get(layer.assetId)
    if (!source) return layer
    const graded = gradePicture(source, layer.adjust, width, project.height * scale, scale)
    if (!graded) return layer
    // The renderer shares its GPU surface, so copy the pixels before grading the next look.
    const copy = document.createElement('canvas')
    copy.width = graded.width
    copy.height = graded.height
    const context = copy.getContext('2d')
    if (!context) return layer
    context.drawImage(graded, 0, 0)
    images.set(layer.id, copy)
    return { ...layer, assetId: layer.id, adjust: null }
  })
  return new SceneRenderer(project, { ...scene, layers }, { container, scale, images, mostMoments: 4 })
}

export function FeatureReel({ start, busy }: { start: (film: Project, frame: number, layerId?: string) => void; busy: boolean }) {
  const [film] = useState(createFeatureFilm)
  const [playing, setPlaying] = useState(() => !window.matchMedia(reducedMotion).matches)
  const [active, setActive] = useState(0)
  const [visible, setVisible] = useState(false)
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  const stage = useRef<HTMLDivElement>(null)
  const range = useRef<HTMLInputElement>(null)
  const clock = useRef<HTMLSpanElement>(null)
  /** Once somebody presses Play it goes on, however slowly. */
  const asked = useRef(false)
  const frame = useRef(playing ? 0 : chapters[0].still)
  const renderer = useRef<SceneRenderer | null>(null)
  const { durationFrames } = film.scenes[0]
  const ready = status === 'ready'

  function editFilm() {
    const at = frame.current
    const onScreen = film.scenes[0].layers.filter(layer => at >= layer.inFrame && at < (layer.outFrame ?? durationFrames))
    const subject = onScreen.find(layer => layer.type === 'text' && layer.motion) ?? onScreen.at(-1)
    start(film, at, subject?.id)
  }

  // Only the small transport controls change every frame. Keep the rest of Home still.
  const show = useCallback((next: number) => {
    frame.current = next
    renderer.current?.renderFrame(next)
    const slider = range.current
    if (!slider || !clock.current) return
    const elapsed = time(next / film.fps)
    const chapter = chapters.findLastIndex(item => next >= item.start)
    slider.value = String(next)
    slider.style.setProperty('--played', (100 * next / (durationFrames - 1)) + '%')
    slider.setAttribute('aria-valuetext', chapters[chapter].name + ', ' + elapsed)
    if (clock.current.textContent !== elapsed) clock.current.textContent = elapsed
    if (chapter !== active) setActive(chapter)
  }, [active, durationFrames, film])

  useEffect(() => {
    const container = stage.current!
    let disposed = false
    const images = Promise.all(film.assets.map(async asset => [asset.id, await loadPicture(asset)] as const))
    Promise.all([fitWords(film), images]).then(([project, pictures]) => {
      if (disposed) return
      renderer.current = previewRenderer(project, container, new Map(pictures))
      renderer.current.renderFrame(frame.current)
      setStatus('ready')
    }).catch(() => {
      if (!disposed) setStatus('failed')
    })
    return () => {
      disposed = true
      renderer.current?.destroy()
      renderer.current = null
    }
  }, [film])

  useEffect(() => {
    let inView = false
    const visibility = () => setVisible(inView && !document.hidden)
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      visibility()
    })
    observer.observe(stage.current!)
    const preference = window.matchMedia(reducedMotion)
    const stop = () => { if (preference.matches) setPlaying(false) }
    preference.addEventListener('change', stop)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      observer.disconnect()
      preference.removeEventListener('change', stop)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    show(frame.current)
    if (!visible || !playing || busy) return
    let last = performance.now()
    let slow = 0
    let request = requestAnimationFrame(function tick(now) {
      const passed = Math.floor((now - last) * film.fps / 1000)
      if (passed > 0) {
        last += passed * 1000 / film.fps
        const began = performance.now()
        show((frame.current + passed) % durationFrames)
        slow = performance.now() - began > SLOW_MS ? slow + 1 : 0
        if (slow === 3 && !asked.current) {
          const chapter = chapters.findLast(item => frame.current >= item.start)!
          show(chapter.still)
          setPlaying(false)
          return
        }
      }
      request = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(request)
  }, [ready, visible, playing, busy, show, film, durationFrames])

  return (
    <section className={styles.reel} aria-label="Editing feature preview" data-testid="feature-reel">
      <div className={styles.screen} style={{ backgroundImage: 'url(' + film.assets[0].dataUrl + ')' }}>
        <div ref={stage} className={styles.stage} aria-hidden="true" />
        {status === 'failed' ? (
          <span role="status" className={styles.error}>Preview unavailable. Reload to try again.</span>
        ) : (
          <>
            <button type="button" className={styles.edit} disabled={!ready || busy} onClick={editFilm}>
              Edit this film <ArrowUpRight size={16} />
            </button>
            <div className={styles.transport}>
              <button type="button" disabled={!ready} aria-label={playing ? 'Pause preview' : 'Play preview'} onClick={() => { asked.current = true; setPlaying(!playing) }}>
                {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
              </button>
              <input type="range" ref={range} disabled={!ready} min={0} max={durationFrames - 1} defaultValue={0}
                aria-label="Preview timeline" onPointerDown={() => setPlaying(false)}
                onChange={event => { setPlaying(false); show(event.currentTarget.valueAsNumber) }} />
              <span className={styles.time}><span ref={clock}>0:00</span> / {time(durationFrames / film.fps)}</span>
            </div>
          </>
        )}
      </div>
      {status !== 'failed' && (
        <div className={styles.chapters} role="group" aria-label="Jump to a feature">
          {chapters.map(({ name, icon: Icon, detail, start, still }, index) => (
            <button type="button" key={name} aria-pressed={active === index} disabled={!ready}
              onClick={() => show(playing ? start : still)}>
              <Icon size={18} />
              <span>{name}<small>{detail}</small></span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
