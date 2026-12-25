import { useState } from 'react'
import { Icons } from '../../components/icons'
import { ColorField } from '../../components/ui/ColorField'
import { NumberField } from '../../components/ui/NumberField'
import { Section } from '../../components/ui/Section'
import { NO_BLEND } from '../../engine/layer-looks'
import { matchColors } from '../../engine/match-colors'
import type { BlendMode, FadeSide, ImageLayer, LayerPatch, PictureBlend, VideoLayer } from '../../engine/types'
import { usePictureSample } from '../../hooks/usePictureSample'
import { pictureBehind } from '../../services/behind-picture'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import styles from './PropertiesPanel.module.css'

const SIDES: [FadeSide, string][] = [
  ['around', 'All around'],
  ['bottom', 'Bottom'],
  ['top', 'Top'],
  ['left', 'Left'],
  ['right', 'Right'],
]

const MODES: [BlendMode, string][] = [
  ['normal', 'Normal'],
  ['multiply', 'Darken'],
  ['screen', 'Lighten'],
  ['overlay', 'Rich'],
  ['soft-light', 'Soft'],
]

/** A fade that is clearly there as soon as a side is chosen. */
const FIRST_AMOUNT = 45

/** Making a photo or video one with what is behind it: faded edges, mixed and matched colours. */
export function BlendProperties({ layer, onUpdate }: { layer: ImageLayer | VideoLayer; onUpdate: (patch: LayerPatch, coalesceKey?: string) => void }) {
  const project = useProjectStore((state) => state.project)
  const notify = useEditorStore((state) => state.notify)
  const sample = usePictureSample(project, layer)
  const [matching, setMatching] = useState(false)
  const blend = layer.blend ?? NO_BLEND
  const set = (patch: Partial<PictureBlend>, coalesce = false) => onUpdate({ blend: { ...blend, ...patch } }, coalesce ? `blend-${layer.id}` : undefined)

  const match = async () => {
    const own = sample?.getContext('2d')?.getImageData(0, 0, sample.width, sample.height).data
    if (!own) return
    setMatching(true)
    try {
      const behind = await pictureBehind(project, selectActiveScene(useProjectStore.getState()), layer, useEditorStore.getState().currentFrame)
      const adjust = behind && matchColors(own, behind.pixels, layer.adjust)
      if (!adjust) return notify('error', 'The colours could not be matched.')
      onUpdate({ adjust })
      notify('success', behind.empty ? 'Matched to the canvas colour. For more, put a picture on a layer below this one.' : 'The colours match what is behind. Fine-tune them in Light and colour.')
    } catch (error) {
      console.warn('Matching colours failed', error)
      notify('error', 'The colours could not be matched.')
    } finally {
      setMatching(false)
    }
  }

  return (
    <Section id="blend" title="Blend">
      <button type="button" className={styles.actionButton} style={{ width: '100%', marginBottom: 14 }} disabled={layer.locked || !sample || matching} onClick={() => void match()} data-testid="match-colors">
        <Icons.Blend /> {matching ? 'Matching…' : 'Match colours with what is behind'}
      </button>
      <h4 className={styles.groupTitle}>Fade the edges</h4>
      <div className={styles.chips} role="group" aria-label="Fade the edges">
        <button type="button" aria-pressed={blend.amount === 0} onClick={() => set({ amount: 0 })} data-testid="fade-off">
          Off
        </button>
        {SIDES.map(([side, label]) => (
          <button key={side} type="button" aria-pressed={blend.amount > 0 && blend.side === side} onClick={() => set({ side, amount: blend.amount || FIRST_AMOUNT })} data-testid={`fade-${side}`}>
            {label}
          </button>
        ))}
      </div>
      {blend.amount > 0 && (
        <>
          <div className={styles.row}>
            <span className={styles.rowLabel}>Amount</span>
            <div className={styles.rowFields}>
              <input type="range" className={styles.slider} min={1} max={100} value={blend.amount} aria-label="Fade amount slider" onChange={(event) => set({ amount: Number(event.target.value) }, true)} />
              <NumberField label="" value={blend.amount} min={1} max={100} decimals={0} onCommit={(amount) => set({ amount })} testId="fade-amount" />
            </div>
          </div>
          <div className={styles.row}>
            <span className={styles.rowLabel}>Fade into</span>
            <div className={styles.rowFields}>
              <select className={styles.select} value={blend.color === null ? 'behind' : 'color'} aria-label="Fade into" onChange={(event) => set({ color: event.target.value === 'color' ? '#000000' : null })} data-testid="fade-into">
                <option value="behind">What is behind it</option>
                <option value="color">A colour</option>
              </select>
            </div>
          </div>
          {blend.color !== null && (
            <div className={styles.row}>
              <span className={styles.rowLabel}>Colour</span>
              <div className={styles.rowFields}>
                <ColorField label="Fade colour" value={blend.color} onCommit={(color) => set({ color: color.slice(0, 7) }, true)} testId="fade-color" />
              </div>
            </div>
          )}
        </>
      )}
      <h4 className={styles.groupTitle}>Mix with what is behind</h4>
      <div className={styles.chips} role="group" aria-label="Mix with what is behind">
        {MODES.map(([mode, label]) => (
          <button key={mode} type="button" aria-pressed={blend.mode === mode} onClick={() => set({ mode })} data-testid={`mix-${mode}`}>
            {label}
          </button>
        ))}
      </div>
    </Section>
  )
}
