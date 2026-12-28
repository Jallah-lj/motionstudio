import { useEffect } from 'react'
import { createEffect } from '../../engine/pro-effects'
import type { ProEffectId } from '../../engine/pro-effects'
import { useOnScreen } from '../../hooks/useOnScreen'
import { drawEffect } from '../../render/effect-card'
import { playWhilePointedAt } from './play-while-pointed-at'
import { PREVIEW_AREA, preparedPicture } from './preview-picture'
import styles from './TransitionPreview.module.css'

/** The moment that says the most about an effect while it is still, in seconds. */
const STILL: Partial<Record<ProEffectId, number>> = { gateSlip: 2.05, dataMelt: 1.6, storm: 2.42, beatZoom: 1.06, cameraFlash: 2.14, cyberScan: 1.5, blockGlitch: 2.1, ripples: 1.9, pixelSort: 1 }
/** The previews are small, so what is made of pieces shows them larger than it starts with. */
const LARGER = new Set<ProEffectId>(['ledWall', 'pixelArt', 'handheld', 'ascii', 'comicDots', 'cmyk', 'newsprint', 'engraving', 'crossStitch', 'crt'])

/** The effect itself on a real picture. It moves while the pointer or focus is on the button around it. */
export function EffectPreview({ kind, picture }: { kind: ProEffectId; picture: string }) {
  const [ref, onScreen] = useOnScreen<HTMLCanvasElement>()

  useEffect(() => {
    const canvas = ref.current
    const trigger = canvas?.closest('button')
    if (!onScreen || !canvas || !trigger) return
    let running = 0
    let gone = false
    let stop = () => {}
    const effect = createEffect(kind)
    if (LARGER.has(kind)) effect.size = 82
    void preparedPicture(picture).then((source) => {
      if (gone) return
      const context = canvas.getContext('2d')
      const draw = (seconds: number) => {
        if (!context) return
        context.clearRect(0, 0, canvas.width, canvas.height)
        context.drawImage(drawEffect(source, PREVIEW_AREA, PREVIEW_AREA, PREVIEW_AREA, effect, seconds, true) ?? source, 0, 0)
      }
      const start = STILL[kind] ?? 2.3
      const still = () => {
        cancelAnimationFrame(running)
        draw(start)
      }
      const play = () => {
        if (effect.speed === undefined || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
        cancelAnimationFrame(running)
        const began = performance.now()
        const step = (time: number) => {
          draw(start + Math.max(0, time - began) / 1000)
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
  }, [ref, onScreen, kind, picture])

  return <canvas ref={ref} width={PREVIEW_AREA.width} height={PREVIEW_AREA.height} className={styles.preview} aria-hidden="true" />
}
