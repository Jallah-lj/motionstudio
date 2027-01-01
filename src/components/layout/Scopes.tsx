import { useEffect, useRef, useState } from 'react'
import { cinemaFrameOf } from '../../engine/cinema-frame'
import { clippingOf, drawScope, SCOPES } from '../../render/scopes'
import type { Clipping, ScopeId } from '../../render/scopes'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useEditorStore } from '../../stores/editor-store'
import styles from './ProductionPanel.module.css'

/** Wide enough to judge a picture by, small enough to read again and again. */
const READ_WIDTH = 220
const EVERY_MS = 200

/** What the canvas shows now, read from the screen. */
function readCanvas(width: number, height: number, frame: number | null): ImageData | null {
  const view = document.querySelector<HTMLElement>('[data-origin-x][data-scale]')
  const canvas = view?.querySelector('canvas')
  if (!view || !canvas) return null
  const density = canvas.width / Math.max(1, canvas.clientWidth)
  const [x, y, scale] = [view.dataset.originX, view.dataset.originY, view.dataset.scale].map((value) => Number(value) * density)
  // Black bars are not part of the picture.
  const [wide, high] = frame === null ? [width, height] : width / height < frame ? [width, width / frame] : [height * frame, height]
  const small = new OffscreenCanvas(READ_WIDTH, Math.max(1, Math.round((READ_WIDTH * high) / wide)))
  const context = small.getContext('2d', { willReadFrequently: true })!
  context.drawImage(canvas, x + ((width - wide) / 2) * scale, y + ((height - high) / 2) * scale, wide * scale, high * scale, 0, 0, small.width, small.height)
  return context.getImageData(0, 0, small.width, small.height)
}

const percent = (share: number) => (share < 0.001 ? 'none' : `${(share * 100).toFixed(1)}%`)

export function Scopes() {
  const width = useProjectStore((state) => state.project.width)
  const height = useProjectStore((state) => state.project.height)
  const project = useProjectStore((state) => state.project)
  const frame = useEditorStore((state) => state.currentFrame)
  const isPlaying = useEditorStore((state) => state.isPlaying)
  const bars = useProjectStore((state) => cinemaFrameOf(selectActiveScene(state).layers, state.project))
  const [kind, setKind] = useState<ScopeId>('waveform')
  const [clipping, setClipping] = useState<Clipping | null>(null)
  const shown = isPlaying ? null : frame
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const draw = () => {
      const context = ref.current?.getContext('2d')
      const picture = readCanvas(width, height, bars)
      if (!context || !picture) return
      drawScope(context, kind, picture)
      setClipping(clippingOf(picture.data))
    }
    // The canvas is painted after this effect; pictures and effects may take a moment longer.
    const timers = [60, 500].map((wait) => setTimeout(draw, wait))
    const repeat = isPlaying ? setInterval(draw, EVERY_MS) : undefined
    return () => {
      timers.forEach(clearTimeout)
      clearInterval(repeat)
    }
  }, [kind, width, height, bars, project, isPlaying, shown])

  return (
    <div className={styles.scopes}>
      <div className={styles.segments} role="radiogroup" aria-label="Scope">
        {SCOPES.map(({ id, name }) => (
          <button key={id} type="button" role="radio" aria-checked={kind === id} onClick={() => setKind(id)} data-testid={`scope-${id}`}>
            {name}
          </button>
        ))}
      </div>
      <canvas ref={ref} width={300} height={170} aria-label={`Scope: ${SCOPES.find(({ id }) => id === kind)!.name}`} data-testid="scope" />
      {clipping && (
        <p>
          Black without detail: {percent(clipping.dark)}. White without detail: {percent(clipping.light)}.{kind === 'vector' ? ' Skin should lie near the line.' : ''}
        </p>
      )}
    </div>
  )
}
