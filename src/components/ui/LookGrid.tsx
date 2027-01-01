import { useEffect, useRef } from 'react'
import { LOOKS, NEUTRAL_ADJUST } from '../../engine/layer-looks'
import type { PictureAdjust } from '../../engine/types'
import { SAMPLE_SIDE as SIDE } from '../../hooks/usePictureSample'
import { gradePicture } from '../../render/picture-grade'
import styles from './LookGrid.module.css'

/** The middle square of the sample in one look. */
export function LookSwatch({ sample, adjust }: { sample: HTMLCanvasElement; adjust: PictureAdjust | null }) {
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

const RETOUCHING = ['skin', 'skinLight', 'skinTone', 'sharpness', 'clarity', 'denoise', 'dehaze'] as const

/** What the user retouched themselves, on top of the look that is chosen: it belongs to the picture and stays with the next look. */
function retouchedBy(value: PictureAdjust | null): Partial<PictureAdjust> {
  if (!value) return {}
  const names = Object.keys(NEUTRAL_ADJUST) as (keyof typeof NEUTRAL_ADJUST)[]
  const colours = names.filter((name) => !(RETOUCHING as readonly string[]).includes(name))
  const chosen = LOOKS.map(({ adjust }) => adjust ?? NEUTRAL_ADJUST).find((look) => colours.every((name) => look[name] === value[name])) ?? NEUTRAL_ADJUST
  return Object.fromEntries(RETOUCHING.filter((name) => value[name] !== chosen[name] && value[name] !== 0).map((name) => [name, value[name]]))
}

/** Ready-made looks, each shown on the user's own picture. They set the sliders; curves, wheels and LUTs stay, except with "Original". */
export function LookGrid({ sample, value, onChoose }: { sample: HTMLCanvasElement | null; value: PictureAdjust | null; onChoose: (adjust: PictureAdjust | null) => void }) {
  const grade = value?.grade
  const current = JSON.stringify(value)
  const kept = retouchedBy(value)
  const withGrade = (look: PictureAdjust | null) => (look ? { ...look, ...kept, ...(grade ? { grade } : {}) } : look)
  return (
    <div className={styles.looks} role="group" aria-label="Looks">
      {LOOKS.map((look) => (
        <button key={look.id} type="button" aria-pressed={JSON.stringify(withGrade(look.adjust)) === current} onClick={() => onChoose(withGrade(look.adjust))} data-testid={`look-${look.id}`}>
          <span>{sample && <LookSwatch sample={sample} adjust={look.adjust} />}</span>
          {look.label}
        </button>
      ))}
    </div>
  )
}
