import { ArrowUpRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { fade, HEAVY, lift, pool, rect, solid, TALL, words } from '../../engine/pro/parts'
import { assemble } from '../../engine/template-parts'
import type { Project, SolidMaterial } from '../../engine/types'
import { SceneRenderer } from '../../render/scene-renderer'
import { fitWords } from '../../services/fit-words'
import { useGalleryPlayback } from './gallery-playback'
import { playPreview } from './preview-clock'
import styles from './Showcase.module.css'

const LENGTH = 121
const MIDDLE = (LENGTH - 1) / 2
/** Furthest it turns to each side, in degrees. */
const REACH = 58
const LONGEST = 10

const LOOKS: Record<Exclude<SolidMaterial, 'metal'>, { label: string; font: string; fill: string; wall: [string, string]; light: string }> = {
  gold: { label: 'Gold', font: HEAVY, fill: '#ffe9ae', wall: ['#3a2712', '#0c0805'], light: '#ffb84d' },
  chrome: { label: 'Chrome', font: TALL, fill: '#ffffff', wall: ['#2b3344', '#090b10'], light: '#8fa9d8' },
  gloss: { label: 'Glossy', font: TALL, fill: '#ff5533', wall: ['#ffd9c4', '#f0a17e'], light: '#ffffff' },
  matte: { label: 'Clay', font: HEAVY, fill: '#5f8f6b', wall: ['#efe9dc', '#cfc3aa'], light: '#ffffff' },
}
type Look = keyof typeof LOOKS

/** One word as a solid object. Its turn is an ordinary animation, so dragging it only moves through time. */
function scene(word: string, look: Look): Project {
  const { font, fill, wall, light } = LOOKS[look]
  const size = Math.min(320, 1800 / Math.max(4, word.length))
  return assemble(word, LENGTH, wall[1], [
    rect('Wall', 0, 0, 1600, 900, wall[0], fade(wall[0], wall[1], 90)),
    pool(800, 420, 1500, light, 0.42),
    words('Word', 0, 440 - size * 0.6, 1600, size, word, {
      align: 'center', fontFamily: font, fontStyle: 'bold', letterSpacing: 6, fill,
      ...solid(look, Math.round(size * 0.3), Math.max(4, Math.round(size * 0.035)), 80), ...lift(60, 34), tiltX: -9,
      animate: { tiltY: [[0, -REACH, 'linear'], [LENGTH - 1, REACH]] },
    }),
  ], { width: 1600, height: 900 })
}

/** What is opened in the editor: the same object with a movement that looks finished. */
function forEditor(word: string, look: Look): Project {
  const project = scene(word, look)
  const [first] = project.scenes
  const layers = first.layers.map((layer) => {
    const turn = layer.animation.tracks.tiltY
    if (!turn) return layer
    return { ...layer, animation: { tracks: { ...layer.animation.tracks, tiltY: turn.map((key, index) => ({ ...key, value: index ? 16 : -REACH, easing: 'easeOut' as const })) } } }
  })
  return { ...project, scenes: [{ ...first, layers }] }
}

/** A solid word that visitors type and turn themselves, drawn by the editor's own renderer. */
export function SolidShowcase({ start, busy }: { start: (project: Project, frame: number) => void; busy: boolean }) {
  const [word, setWord] = useState('MOTION')
  const [look, setLook] = useState<Look>('gold')
  const autoplay = useGalleryPlayback()
  const shown = word.trim() || 'MOTION'
  const project = useMemo(() => scene(shown, look), [shown, look])
  const stage = useRef<HTMLDivElement>(null)
  const renderer = useRef<SceneRenderer | null>(null)
  const frame = useRef(MIDDLE + 16)
  const clock = useRef(0.5)
  const drag = useRef<{ x: number; from: number } | null>(null)
  const [held, setHeld] = useState(false)

  useEffect(() => {
    let closed = false
    let made: SceneRenderer | null = null
    // Only once typing pauses, as every letter needs a new object.
    const timer = setTimeout(() => {
      void fitWords(project).then((fitted) => {
        const container = stage.current
        if (closed || !container) return
        const scale = Math.min(1, (container.clientWidth * Math.min(window.devicePixelRatio, 1.5)) / project.width)
        renderer.current?.destroy()
        made = new SceneRenderer(fitted, fitted.scenes[0], { container, scale: Math.max(0.3, scale), images: new Map() })
        made.renderFrame(frame.current)
        renderer.current = made
      })
    }, renderer.current ? 140 : 0)
    return () => {
      closed = true
      clearTimeout(timer)
    }
  }, [project])

  useEffect(() => () => {
    renderer.current?.destroy()
    renderer.current = null
  }, [])

  useEffect(() => {
    if (!autoplay || held || busy || !stage.current) return
    return playPreview(stage.current, true, (elapsed) => {
      clock.current += elapsed / 1000
      const goal = MIDDLE + Math.sin(clock.current * 0.75) * MIDDLE * 0.62
      // Comes back from where it was dragged to without a jump.
      frame.current += (goal - frame.current) * Math.min(1, elapsed / 320)
      renderer.current?.renderFrame(frame.current)
    })
  }, [autoplay, held, busy])

  const turnTo = (next: number) => {
    frame.current = Math.max(0, Math.min(LENGTH - 1, next))
    renderer.current?.renderFrame(frame.current)
  }
  const letGo = () => {
    drag.current = null
    setHeld(false)
  }

  return (
    <section className={styles.solid} data-light={look === 'gloss' || look === 'matte' || undefined} style={{ background: LOOKS[look].wall[1] }} aria-label="3D objects" data-testid="solid-showcase">
      <div
        ref={stage}
        className={styles.stage}
        role="slider"
        tabIndex={0}
        aria-label={`Turn the word ${shown}`}
        aria-valuemin={-REACH}
        aria-valuemax={REACH}
        aria-valuenow={0}
        aria-valuetext="Use the arrow keys to turn it"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = { x: event.clientX, from: frame.current }
          setHeld(true)
        }}
        onPointerMove={(event) => {
          if (drag.current) turnTo(drag.current.from + ((event.clientX - drag.current.x) / event.currentTarget.clientWidth) * LENGTH * 1.3)
        }}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onKeyDown={(event) => {
          const step = { ArrowLeft: -6, ArrowRight: 6 }[event.key]
          if (!step) return
          event.preventDefault()
          setHeld(true)
          turnTo(frame.current + step)
        }}
        onBlur={letGo}
      />
      <div className={styles.solidWords}>
        <h2>Any word, solid.</h2>
        <p>Real thickness, light and reflections, on text, logos, shapes and photos. Drag it to turn it.</p>
      </div>
      <div className={styles.controls}>
        <label>
          <span>Your word</span>
          <input value={word} maxLength={LONGEST} spellCheck={false} onChange={(event) => setWord(event.target.value.toUpperCase())} data-testid="solid-word" />
        </label>
        <div role="radiogroup" aria-label="Material" className={styles.materials}>
          {(Object.keys(LOOKS) as Look[]).map((id) => (
            <button key={id} type="button" role="radio" aria-checked={look === id} data-material={id} onClick={() => setLook(id)} data-testid={`solid-look-${id}`}>
              <i aria-hidden="true" />
              {LOOKS[id].label}
            </button>
          ))}
        </div>
        <button type="button" className={styles.open} disabled={busy} onClick={() => start(forEditor(shown, look), 90)} data-testid="solid-open">
          Edit this <ArrowUpRight size={16} />
        </button>
      </div>
    </section>
  )
}
