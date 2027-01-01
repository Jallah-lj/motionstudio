import { useEffect } from 'react'
import { Icons } from '../../components/icons'
import { IconButton } from '../../components/ui/IconButton'
import { Section } from '../../components/ui/Section'
import { showCanvas } from '../../services/show-section'
import { NEUTRAL_ADJUST } from '../../engine/layer-looks'
import { createSpot, RETOUCH_TOOLS, retouchTool } from '../../engine/retouch'
import { LIMITS } from '../../engine/types'
import type { AdjustAmount, ImageLayer, LayerPatch, PictureAdjust, RetouchSpot, VideoLayer } from '../../engine/types'
import { startTracking } from '../../services/motion-track'
import { useEditorStore } from '../../stores/editor-store'
import { useStageStore } from '../../stores/stage-store'
import { SliderRow } from './rows'
import { CompareButton } from './SavedLooks'
import panel from './PropertiesPanel.module.css'
import grading from './ColourGrade.module.css'
import styles from './RetouchProperties.module.css'

type Look = Partial<Record<AdjustAmount, number>>

/** One press for the whole picture. Each sets only its own sliders, so the colours stay. */
const QUICK: { id: string; name: string; hint: string; look: Look }[] = [
  { id: 'natural', name: 'Natural', hint: 'Light touch, pores stay', look: { skin: 28, skinLight: 10, skinTone: 0 } },
  { id: 'glow', name: 'Glow', hint: 'Soft, lit from within', look: { skin: 45, skinLight: 34, skinTone: 12 } },
  { id: 'studio', name: 'Studio', hint: 'Even skin, crisp eyes', look: { skin: 62, skinLight: 22, skinTone: 4 } },
]
const CRISP: { id: string; name: string; hint: string; look: Look }[] = [
  { id: 'crisp', name: 'Crisp', hint: 'Clear edges', look: { sharpness: 38, clarity: 14, denoise: 0, dehaze: 0 } },
  { id: 'clean', name: 'Clean', hint: 'Less noise', look: { sharpness: 26, clarity: 6, denoise: 55, dehaze: 0 } },
  { id: 'deep', name: 'Deep', hint: 'Texture and depth', look: { sharpness: 30, clarity: 40, denoise: 10, dehaze: 20 } },
]
const SKIN: [AdjustAmount, string, number][] = [['skin', 'Smooth skin', 0], ['skinLight', 'Skin light', 0], ['skinTone', 'Skin tone', -100]]
const DETAIL: [AdjustAmount, string, number][] = [['sharpness', 'Sharpness', 0], ['clarity', 'Clarity', 0], ['denoise', 'Remove noise', 0], ['dehaze', 'Clear haze', -100]]
const GROUPS = [{ id: 'skin', name: 'Face and skin' }, { id: 'shape', name: 'Body and shape' }, { id: 'detail', name: 'Detail' }] as const

/** Skin, detail and single places of a photo or video. */
export function RetouchProperties({ layer, onUpdate }: { layer: ImageLayer | VideoLayer; onUpdate: (patch: LayerPatch, coalesceKey?: string) => void }) {
  const notify = useEditorStore((state) => state.notify)
  const { spotId, setSpot } = useStageStore()
  const adjust = layer.adjust ?? NEUTRAL_ADJUST
  const spots = layer.retouch ?? []
  const setAdjust = (patch: Partial<PictureAdjust>, key?: string) => onUpdate({ adjust: { ...adjust, ...patch } }, key)
  const setSpots = (next: RetouchSpot[], key?: string) => onUpdate({ retouch: next }, key)
  // The handles belong to this part of the properties.
  useEffect(() => () => useStageStore.getState().setSpot(null), [])

  const add = (kind: RetouchSpot['kind']) => {
    if (spots.length >= LIMITS.retouchSpots) return notify('info', `A picture can have ${LIMITS.retouchSpots} retouched places.`)
    const spot = createSpot(kind, layer)
    setSpots([...spots, spot])
    setSpot(spot.id)
    showCanvas()
  }
  const change = (id: string, patch: Partial<RetouchSpot>, key?: string) => setSpots(spots.map((spot) => (spot.id === id ? { ...spot, ...patch } : spot)), key)
  const quick = (list: typeof QUICK, testId: string) => (
    <div className={styles.quick}>
      {list.map(({ id, name, hint, look }) => {
        const on = Object.entries(look).every(([key, value]) => adjust[key as AdjustAmount] === value)
        return (
          <button key={id} type="button" aria-pressed={on} onClick={() => setAdjust(on ? Object.fromEntries(Object.keys(look).map((key) => [key, 0])) : look)} data-testid={`${testId}-${id}`}>
            <b>{name}</b>
            <small>{hint}</small>
          </button>
        )
      })}
    </div>
  )
  const sliders = (list: typeof SKIN) =>
    list.map(([name, label, min]) => <SliderRow key={name} label={label} min={min} max={100} value={adjust[name]} onChange={(value) => setAdjust({ [name]: value }, `adjust-${layer.id}`)} testId={`retouch-${name}`} />)

  return (
    <>
      <Section id="retouch-skin" title="Skin">
        <div className={grading.single}><CompareButton layerId={layer.id} disabled={!layer.adjust && spots.length === 0} /></div>
        {quick(QUICK, 'skin')}
        {sliders(SKIN)}
        <p className={panel.note} style={{ padding: '4px 0 0' }}>Finds skin by itself, from very light to very dark, in every picture of a video. Eyes, hair and clothes stay sharp.</p>
      </Section>
      <Section id="retouch-detail" title="Sharp and clean">
        {quick(CRISP, 'crisp')}
        {sliders(DETAIL)}
      </Section>
      <Section id="retouch-spots" title="Touch up one place">
        {GROUPS.map((group) => (
          <div key={group.id}>
            <h4 className={panel.groupTitle}>{group.name}</h4>
            <div className={panel.chips} role="group" aria-label={group.name}>
              {RETOUCH_TOOLS.filter((tool) => tool.group === group.id).map(({ kind, name, hint }) => (
                <button key={kind} type="button" title={hint} disabled={layer.locked} onClick={() => add(kind)} data-testid={`spot-add-${kind}`}>
                  {name}
                </button>
              ))}
            </div>
          </div>
        ))}
        {spots.length === 0 ? (
          <p className={panel.note} style={{ padding: 0 }}>Choose one, then drag the oval onto the place. In a video it can follow a face as it moves.</p>
        ) : (
          <ul className={styles.spots}>
            {spots.map((spot) => {
              const { name, ends } = retouchTool(spot.kind)
              const open = spot.id === spotId
              return (
                <li key={spot.id} data-open={open || undefined} data-testid="retouch-spot">
                  <div className={styles.spotHead}>
                    <button type="button" aria-expanded={open} onClick={() => setSpot(open ? null : spot.id)}>
                      <b>{name}</b>
                      <small>{spot.path ? 'Follows the video' : ends ? (spot.amount < 0 ? ends[0] : ends[1]) : `${spot.amount}%`}</small>
                    </button>
                    <IconButton size="sm" label={`Remove ${name}`} icon={<Icons.Trash />} onClick={() => setSpots(spots.filter(({ id }) => id !== spot.id))} data-testid="spot-remove" />
                  </div>
                  {open && (
                    <>
                      <SliderRow label="Amount" min={ends ? -100 : 0} max={100} value={spot.amount} onChange={(amount) => change(spot.id, { amount }, `spot-${spot.id}`)} testId="spot-amount" />
                      {ends && <p className={styles.ends}><span>{ends[0]}</span><span>{ends[1]}</span></p>}
                      {layer.type === 'video' && !layer.still && (
                        <div className={panel.pair}>
                          <button type="button" className={panel.actionButton} onClick={() => { startTracking(layer.id, 'spot', spot.id); showCanvas() }} data-testid="spot-follow">
                            <Icons.Track /> {spot.path ? 'Follow again' : 'Follow the video'}
                          </button>
                          {spot.path && (
                            <button type="button" className={panel.actionButton} onClick={() => change(spot.id, { path: undefined })} data-testid="spot-stay">
                              Stay in place
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Section>
    </>
  )
}
