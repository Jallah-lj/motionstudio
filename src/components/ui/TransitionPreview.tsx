import { useEffect } from 'react'
import { proTransition } from '../../engine/pro-transitions'
import type { Direction, ProTransitionId } from '../../engine/pro-transitions'
import { drawCut } from '../../render/transition-card'
import { useOnScreen } from '../../hooks/useOnScreen'
import { playWhilePointedAt } from './play-while-pointed-at'
import styles from './TransitionPreview.module.css'

const WIDTH = 240
const HEIGHT = 150
const STAGE = { x: 0, y: 0, width: WIDTH, height: HEIGHT }
/** Seconds each picture is seen on its own. */
const HOLD = 0.45

/** The moment that says the most about a transition while it is still. */
const STILL: Partial<Record<ProTransitionId, number>> = {
  dipBlack: 0.3, dipWhite: 0.26, exposure: 0.34, shutter: 0.3, blink: 0.27, tvOff: 0.22, tvStatic: 0.27, clouds: 0.27, smoke: 0.19,
  flip: 0.3, shake: 0.44, flash: 0.45, whip: 0.24, stretch: 0.42, swing: 0.62, melt: 0.52, twistZoom: 0.26, punchIn: 0.3, noir: 0.62,
}

const pictures = new Map<string, Promise<HTMLCanvasElement>>()

/** A picture cut to the size of the preview, once for all previews. */
function prepared(url: string): Promise<HTMLCanvasElement> {
  let picture = pictures.get(url)
  if (!picture) {
    picture = new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => {
        const canvas = document.createElement('canvas')
        canvas.width = WIDTH
        canvas.height = HEIGHT
        const scale = Math.max(WIDTH / image.width, HEIGHT / image.height)
        canvas.getContext('2d')?.drawImage(image, (WIDTH - image.width * scale) / 2, (HEIGHT - image.height * scale) / 2, image.width * scale, image.height * scale)
        resolve(canvas)
      }
      image.onerror = reject
      image.src = url
    })
    pictures.set(url, picture)
    picture.catch(() => pictures.delete(url))
  }
  return picture
}

interface TransitionPreviewProps {
  kind: ProTransitionId
  /** The old picture and the new one. */
  from: string
  to: string
  direction?: Direction
  color?: string
}

/** Two real pictures and the transition itself between them, playing while the pointer or focus is on the button around it. */
export function TransitionPreview({ kind, from, to, direction, color }: TransitionPreviewProps) {
  const [ref, onScreen] = useOnScreen<HTMLCanvasElement>()

  useEffect(() => {
    const canvas = ref.current
    const trigger = canvas?.closest('button')
    if (!onScreen || !canvas || !trigger) return
    let running = 0
    let gone = false
    let stop = () => {}
    const entry = proTransition(kind)
    const look = { kind, whole: true, direction: direction ?? entry.direction, color: color ?? entry.color }
    void Promise.all([prepared(from), prepared(to)]).then(([before, after]) => {
      if (gone) return
      const context = canvas.getContext('2d')
      const draw = (now: number) => {
        if (!context) return
        context.clearRect(0, 0, WIDTH, HEIGHT)
        context.drawImage(before, 0, 0)
        const old = drawCut(before, STAGE, STAGE, STAGE, { ...look, now, arriving: false, under: true })
        if (old) context.drawImage(old, 0, 0)
        const fresh = drawCut(after, STAGE, STAGE, STAGE, { ...look, now, arriving: true, under: false })
        context.globalAlpha = fresh ? 1 : now
        context.drawImage(fresh ?? after, 0, 0)
        context.globalAlpha = 1
      }
      const still = () => {
        cancelAnimationFrame(running)
        draw(STILL[kind] ?? 0.42)
      }
      const play = () => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
        cancelAnimationFrame(running)
        const began = performance.now()
        const step = (time: number) => {
          const at = (Math.max(0, time - began) / 1000) % (entry.seconds + HOLD * 2)
          const share = Math.min(1, Math.max(0, (at - HOLD / 2) / entry.seconds))
          draw(share * share * (3 - 2 * share))
          running = requestAnimationFrame(step)
        }
        running = requestAnimationFrame(step)
      }
      still()
      stop = playWhilePointedAt(trigger, play, still)
    }, () => {})
    return () => {
      gone = true
      cancelAnimationFrame(running)
      stop()
    }
  }, [ref, onScreen, kind, from, to, direction, color])

  return <canvas ref={ref} width={WIDTH} height={HEIGHT} className={styles.preview} aria-hidden="true" />
}
