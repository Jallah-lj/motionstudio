import { useEffect, useRef } from 'react'
import { layerOnCanvas } from '../../engine/layer-transitions'
import type { Layer } from '../../engine/types'
import styles from './MotionPreview.module.css'

interface MotionPreviewProps {
  /** Layers on a small stage, animated with ordinary keyframes. */
  layers: readonly Layer[]
  width: number
  height: number
  fps: number
  durationFrames: number
  /** The frame shown while still. */
  stillFrame: number
  /** Drawn in the theme's colours instead of the layers' own. */
  themed?: boolean
  /** On a night sky, for light things such as snow. */
  dark?: boolean
  /** Two pictures underneath, the second one from this frame on. */
  changesAt?: number
  pictures?: string[]
  /** Grows to the width of what it is in. */
  fill?: boolean
}

function pictureStyle(url?: string) {
  return url ? { backgroundImage: 'url("' + url + '")', backgroundSize: 'cover', backgroundPosition: 'center' } : undefined
}

function styleAt(layer: Layer, frame: number, durationFrames: number): Keyframe {
  const at = layerOnCanvas(layer, frame, durationFrames)
  return {
    width: `${at.width}px`,
    height: `${at.height}px`,
    opacity: at.visible ? at.opacity : 0,
    transform: `translate(${at.x}px, ${at.y}px) rotate(${at.rotation}deg) scale(${at.scale})`,
    clipPath: at.reveal < 1 ? `inset(0 ${(1 - at.reveal) * 100}% 0 0)` : 'none',
  }
}

/**
 * Plays the engine's own keyframes in miniature while the pointer or focus is
 * on the surrounding button, so a preview always matches what the button adds.
 */
export function MotionPreview({ layers, width, height, fps, durationFrames, stillFrame, themed, dark, changesAt, pictures, fill }: MotionPreviewProps) {
  const stageRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const stage = stageRef.current
    const box = stage?.parentElement
    if (!fill || !stage || !box || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      stage.style.transform = `scale(${box.clientWidth / width})`
    })
    observer.observe(box)
    return () => observer.disconnect()
  }, [fill, width])

  useEffect(() => {
    const stage = stageRef.current
    const trigger = stage?.closest('button')
    if (!stage || !trigger) return
    let running: Animation[] = []
    const stop = () => {
      for (const animation of running) animation.cancel()
      running = []
    }
    const play = () => {
      if (running.length > 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const after = stage.querySelector<HTMLElement>('[data-after]')
      const timing = { duration: (durationFrames / fps) * 1000, iterations: Infinity }
      const change = changesAt === undefined ? [] : [{ opacity: 0 }, { opacity: 0, offset: changesAt / durationFrames }, { opacity: 1, offset: changesAt / durationFrames }, { opacity: 1 }]
      running = [...stage.querySelectorAll('[data-shape]')].flatMap((element, index) => {
        const layer = layers[index]
        if (!layer || typeof element.animate !== 'function') return []
        const frames = Array.from({ length: durationFrames }, (_, frame) => styleAt(layer, frame, durationFrames))
        return [element.animate(frames, timing)]
      })
      if (after && typeof after.animate === 'function') running.push(after.animate(change, timing))
    }
    trigger.addEventListener('pointerenter', play)
    trigger.addEventListener('focus', play)
    trigger.addEventListener('pointerleave', stop)
    trigger.addEventListener('blur', stop)
    return () => {
      stop()
      trigger.removeEventListener('pointerenter', play)
      trigger.removeEventListener('focus', play)
      trigger.removeEventListener('pointerleave', stop)
      trigger.removeEventListener('blur', stop)
    }
  }, [layers, fps, durationFrames, changesAt])

  const stage = (
    <span ref={stageRef} className={styles.stage} data-dark={dark || undefined} style={{ width, height }} aria-hidden="true">
      {changesAt !== undefined && (
        <>
          <span className={styles.before} style={pictureStyle(pictures?.[0])} />
          <span className={styles.after} data-after style={pictureStyle(pictures?.[1])} />
        </>
      )}
      {layers.map((layer, index) => (
        <span
          key={layer.id}
          className={styles.shape}
          data-shape
          data-themed={themed || undefined}
          data-text={layer.type === 'text' || undefined}
          style={{
            ...(styleAt(layer, stillFrame, durationFrames) as object),
            borderRadius: layer.type === 'circle' ? '50%' : layer.type === 'rectangle' ? layer.cornerRadius : 0,
            background: themed ? undefined : layer.fill,
            ...(changesAt === undefined && pictureStyle(pictures?.[index])),
          }}
        >
          {layer.type === 'text' ? layer.text : null}
        </span>
      ))}
    </span>
  )
  return fill ? (
    <span className={styles.fill} style={{ aspectRatio: `${width} / ${height}` }}>
      {stage}
    </span>
  ) : (
    stage
  )
}
