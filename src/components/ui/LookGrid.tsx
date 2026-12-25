import { useEffect, useRef } from 'react'
import { LOOKS } from '../../engine/layer-looks'
import type { PictureAdjust } from '../../engine/types'
import { SAMPLE_SIDE as SIDE } from '../../hooks/usePictureSample'
import { gradePicture } from '../../render/picture-grade'
import styles from './LookGrid.module.css'

/** The middle square of the sample in one look. */
function Swatch({ sample, adjust }: { sample: HTMLCanvasElement; adjust: PictureAdjust | null }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const context = ref.current?.getContext('2d')
    if (!context) return
    const { width, height } = sample
    const picture = (adjust && gradePicture(sample, adjust, width, height, 0.4)) ?? sample
    // Faces are usually above the middle.
    context.drawImage(picture, (width - SIDE) / 2, (height - SIDE) * 0.35, SIDE, SIDE, 0, 0, SIDE, SIDE)
  }, [sample, adjust])
  return <canvas ref={ref} width={SIDE} height={SIDE} aria-hidden="true" />
}

/** Ready-made looks, each shown on the user's own picture. */
export function LookGrid({ sample, value, onChoose }: { sample: HTMLCanvasElement | null; value: PictureAdjust | null; onChoose: (adjust: PictureAdjust | null) => void }) {
  const current = JSON.stringify(value)
  return (
    <div className={styles.looks} role="group" aria-label="Looks">
      {LOOKS.map((look) => (
        <button key={look.id} type="button" aria-pressed={JSON.stringify(look.adjust) === current} onClick={() => onChoose(look.adjust)} data-testid={`look-${look.id}`}>
          <span>{sample && <Swatch sample={sample} adjust={look.adjust} />}</span>
          {look.label}
        </button>
      ))}
    </div>
  )
}
