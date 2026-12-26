import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { Icons } from '../../components/icons'
import { Section } from '../../components/ui/Section'
import { CENTRED, HUE_BANDS, NO_HUE_CHANGE, parseCube, TONE_RANGES } from '../../engine/colour-grade'
import type { ColourGrade, HueBand, HueChange, ToneRange, WheelSetting } from '../../engine/colour-grade'
import { NEUTRAL_ADJUST } from '../../engine/layer-looks'
import type { LayerPatch, PictureAdjust } from '../../engine/types'
import { useEditorStore } from '../../stores/editor-store'
import { useDoublePress } from '../../utils/double-press'
import { CurveEditor } from './CurveEditor'
import { SliderRow } from './rows'
import styles from './ColourGrade.module.css'
import panel from './PropertiesPanel.module.css'

type Update = (patch: LayerPatch, coalesceKey?: string) => void

const BANDS: Record<HueBand, { label: string; color: string }> = {
  red: { label: 'Red', color: '#e5484d' },
  orange: { label: 'Orange and skin', color: '#f0883e' },
  yellow: { label: 'Yellow', color: '#eac54f' },
  green: { label: 'Green', color: '#46a758' },
  aqua: { label: 'Aqua', color: '#33b8c4' },
  blue: { label: 'Blue', color: '#3e7bfa' },
  purple: { label: 'Purple', color: '#8e5cf0' },
  pink: { label: 'Pink', color: '#e254b0' },
}
const RANGES: Record<ToneRange, string> = { shadows: 'Shadows', midtones: 'Midtones', highlights: 'Highlights' }
/** Larger files are not colour tables. */
const MOST_BYTES = 64 * 1024 * 1024

function ColourMix({ mix = {}, onChange }: { mix: ColourGrade['mix']; onChange: (mix: ColourGrade['mix'], dragging: boolean) => void }) {
  const [band, setBand] = useState<HueBand>('red')
  const value = mix[band] ?? NO_HUE_CHANGE
  const set = (patch: Partial<HueChange>) => onChange({ ...mix, [band]: { ...value, ...patch } }, true)
  return (
    <>
      <div className={styles.bands} role="group" aria-label="Colour to change">
        {HUE_BANDS.map((name) => (
          <button key={name} type="button" title={BANDS[name].label} aria-label={BANDS[name].label} aria-pressed={band === name} data-used={mix[name] ? '' : undefined} style={{ '--band': BANDS[name].color } as React.CSSProperties} onClick={() => setBand(name)} data-testid={`band-${name}`} />
        ))}
      </div>
      <div className={styles.under}>
        <strong>{BANDS[band].label}</strong>
        <button type="button" disabled={!mix[band]} onClick={() => onChange({ ...mix, [band]: undefined }, false)} data-testid="band-reset">
          <Icons.Undo /> Reset
        </button>
      </div>
      {([['hue', 'Hue'], ['saturation', 'Saturation'], ['lightness', 'Lightness']] as const).map(([name, label]) => (
        <SliderRow key={name} label={label} min={-100} max={100} value={value[name]} onChange={(amount) => set({ [name]: amount })} testId={`band-${name}`} />
      ))}
    </>
  )
}

function Wheel({ range, value, onChange }: { range: ToneRange; value: WheelSetting; onChange: (value: WheelSetting) => void }) {
  const isDouble = useDoublePress()
  const label = RANGES[range]
  const place = (event: ReactPointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - box.left) / box.width) * 2 - 1
    const y = 1 - ((event.clientY - box.top) / box.height) * 2
    const reach = Math.max(1, Math.hypot(x, y))
    onChange({ ...value, x: x / reach, y: y / reach })
  }
  const handleKey = (event: KeyboardEvent) => {
    const step = event.shiftKey ? 0.1 : 0.02
    const [dx, dy] = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[event.key] ?? [0, 0]
    if (event.key === 'Delete' || event.key === 'Backspace') onChange({ ...value, x: 0, y: 0 })
    else if (dx || dy) onChange({ ...value, x: value.x + dx, y: value.y + dy })
    else return
    event.preventDefault()
    event.stopPropagation()
  }
  return (
    <div className={styles.wheel}>
      <button
        type="button"
        className={styles.disc}
        aria-label={`Colour of the ${label.toLowerCase()}: ${Math.round(Math.hypot(value.x, value.y) * 100)} percent. Arrow keys move it, Delete takes it back.`}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          if (isDouble(event)) return onChange({ ...value, x: 0, y: 0 })
          event.currentTarget.setPointerCapture(event.pointerId)
          place(event)
        }}
        onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && place(event)}
        onKeyDown={handleKey}
        data-testid={`wheel-${range}`}
      >
        <i style={{ left: `${(value.x + 1) * 50}%`, top: `${(1 - value.y) * 50}%` }} />
      </button>
      <input type="range" min={-100} max={100} value={value.light} aria-label={`Light of the ${label.toLowerCase()}`} onChange={(event) => onChange({ ...value, light: Number(event.target.value) })} data-testid={`wheel-${range}-light`} />
      <span>{label}</span>
    </div>
  )
}

function LutControls({ lut, onChange }: { lut: ColourGrade['lut']; onChange: (lut: ColourGrade['lut'], dragging: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const read = async (file: File) => {
    const { notify } = useEditorStore.getState()
    try {
      if (file.size > MOST_BYTES) throw new Error('This file is too large to be a LUT.')
      onChange(parseCube(await file.text(), file.name), false)
    } catch (error) {
      notify('error', error instanceof Error ? error.message : 'This LUT could not be read.')
    }
  }
  return (
    <>
      {lut && (
        <>
          <div className={styles.lut} data-testid="lut-name">
            <Icons.Adjustment />
            <span title={lut.name}>{lut.name}</span>
            <button type="button" onClick={() => onChange(undefined, false)} aria-label={`Remove ${lut.name}`} data-testid="lut-remove">
              <Icons.Close />
            </button>
          </div>
          <SliderRow label="Strength" unit="%" min={0} max={100} value={lut.strength} onChange={(strength) => onChange({ ...lut, strength }, true)} testId="lut-strength" />
        </>
      )}
      <button type="button" className={panel.actionButton} style={{ width: '100%' }} onClick={() => input.current?.click()} data-testid="lut-import">
        <Icons.Upload /> {lut ? 'Choose another LUT' : 'Import a LUT'}
      </button>
      {!lut && <p className={styles.tip}>A .cube file from another program or a colour pack. It is saved inside this project.</p>}
      <input
        ref={input}
        type="file"
        accept=".cube"
        hidden
        data-testid="lut-file"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void read(file)
        }}
      />
    </>
  )
}

/** Curves, single colours, colour wheels and LUTs of a picture or an adjustment layer. */
export function GradeSections({ layerId, adjust, sample, onUpdate }: { layerId: string; adjust: PictureAdjust | null; sample: HTMLCanvasElement | null; onUpdate: Update }) {
  const grade = adjust?.grade
  const set = (patch: ColourGrade, dragging: boolean) => onUpdate({ adjust: { ...(adjust ?? NEUTRAL_ADJUST), grade: { ...grade, ...patch } } }, dragging ? `grade-${Object.keys(patch)[0]}-${layerId}` : undefined)
  const { wheels = {} } = grade ?? {}
  return (
    <>
      <Section id="curves" title="Curves" defaultOpen={grade?.curves !== undefined}>
        <CurveEditor key={layerId} curves={grade?.curves} sample={sample} onChange={(curves, dragging) => set({ curves }, dragging)} />
      </Section>
      <Section id="colour-mix" title="Single colours" defaultOpen={grade?.mix !== undefined}>
        <ColourMix mix={grade?.mix} onChange={(mix, dragging) => set({ mix }, dragging)} />
      </Section>
      <Section id="wheels" title="Colour wheels" defaultOpen={grade?.wheels !== undefined}>
        <div className={styles.wheels}>
          {TONE_RANGES.map((range) => (
            <Wheel key={range} range={range} value={wheels[range] ?? CENTRED} onChange={(value) => set({ wheels: { ...wheels, [range]: value } }, true)} />
          ))}
        </div>
        <div className={styles.under}>
          <span>Press a wheel twice to centre it</span>
          <button type="button" disabled={!grade?.wheels} onClick={() => set({ wheels: undefined }, false)} data-testid="wheels-reset">
            <Icons.Undo /> Reset
          </button>
        </div>
      </Section>
      <Section id="lut" title="LUT" defaultOpen={grade?.lut !== undefined}>
        <LutControls lut={grade?.lut} onChange={(lut, dragging) => set({ lut }, dragging)} />
      </Section>
    </>
  )
}
