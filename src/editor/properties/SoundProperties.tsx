import type { ReactNode } from 'react'
import { Icons } from '../../components/icons'
import { NO_ENHANCE } from '../../engine/sound-settings'
import { LIMITS } from '../../engine/types'
import type { SoundEffect, SoundEnhance } from '../../engine/types'
import { evenLevel } from '../../services/sound-editing'
import { SliderRow } from './rows'
import panel from './PropertiesPanel.module.css'

const TONES: { name: 'bass' | 'mid' | 'treble'; label: string }[] = [
  { name: 'bass', label: 'Bass' },
  { name: 'mid', label: 'Middle' },
  { name: 'treble', label: 'Treble' },
]

const EFFECTS: { id: SoundEffect; name: string }[] = [
  { id: 'room', name: 'Room' },
  { id: 'hall', name: 'Big hall' },
  { id: 'echo', name: 'Echo' },
  { id: 'double', name: 'Studio double' },
  { id: 'karaoke', name: 'Without the singer' },
  { id: 'phone', name: 'Telephone' },
  { id: 'radio', name: 'Old radio' },
  { id: 'megaphone', name: 'Megaphone' },
  { id: 'robot', name: 'Robot' },
  { id: 'underwater', name: 'Underwater' },
]

interface EnhanceProps {
  enhance: SoundEnhance | undefined
  /** The sound or video layer. */
  id: string
  onChange: (enhance: SoundEnhance, coalesceKey?: string) => void
  /** More things to do with this kind of sound. */
  children?: ReactNode
}

/** Cleaning up and shaping a sound. The same settings serve sounds and the sound of videos. */
export function EnhanceProperties({ enhance = NO_ENHANCE, id, onChange, children }: EnhanceProps) {
  const set = (change: Partial<SoundEnhance>, key?: string) => onChange({ ...enhance, ...change }, key && `${key}-${id}`)
  const touched = enhance !== NO_ENHANCE
  return (
    <div data-testid="enhance">
      <h4 className={panel.groupTitle}>Improve</h4>
      <SliderRow label="Remove noise" unit="%" min={0} max={100} value={enhance.clean} onChange={(clean) => set({ clean }, 'clean')} testId="enhance-clean" />
      <label className={panel.check}>
        <input type="checkbox" checked={enhance.voice} onChange={(event) => set({ voice: event.target.checked })} data-testid="enhance-voice" />
        <span>
          Clear voice
          <small>Less rumble, clearer words, steadier loudness</small>
        </span>
      </label>
      <div className={panel.pair}>
        <button type="button" className={panel.actionButton} title="Brings this sound to the usual loudness for social video" onClick={() => void evenLevel(id)} data-testid="even-level">
          <Icons.Sound /> Even loudness
        </button>
        {children}
      </div>
      {enhance.level !== 0 && <SliderRow label="Level" unit="dB" min={-LIMITS.maxLevelGain} max={LIMITS.maxLevelGain} step={0.5} decimals={1} value={enhance.level} onChange={(level) => set({ level }, 'level')} testId="enhance-level" />}
      <h4 className={panel.groupTitle}>Tone</h4>
      {TONES.map(({ name, label }) => (
        <SliderRow key={name} label={label} unit="dB" min={-LIMITS.maxEqGain} max={LIMITS.maxEqGain} step={0.5} decimals={1} value={enhance[name]} onChange={(value) => set({ [name]: value }, name)} testId={`enhance-${name}`} />
      ))}
      <SliderRow label="Pitch" unit="st" min={-LIMITS.maxPitch} max={LIMITS.maxPitch} step={0.5} decimals={1} value={enhance.pitch} onChange={(pitch) => set({ pitch }, 'pitch')} testId="enhance-pitch" />
      <h4 className={panel.groupTitle}>Effect</h4>
      <div className={panel.chips} role="group" aria-label="Sound effect">
        {EFFECTS.map(({ id: effect, name }) => (
          <button key={effect} type="button" aria-pressed={enhance.effect === effect} onClick={() => set(enhance.effect === effect ? { effect: undefined, effectAmount: undefined } : { effect, effectAmount: enhance.effectAmount ?? 60 })} data-testid={`sound-effect-${effect}`}>
            {name}
          </button>
        ))}
      </div>
      {enhance.effect && <SliderRow label="Amount" unit="%" min={1} max={100} value={enhance.effectAmount ?? 60} onChange={(effectAmount) => set({ effectAmount }, 'effect')} testId="sound-effect-amount" />}
      {touched && (
        <button type="button" className={panel.actionButton} style={{ width: '100%', marginTop: 10 }} onClick={() => onChange(NO_ENHANCE)} data-testid="enhance-reset">
          Back to the original sound
        </button>
      )}
    </div>
  )
}
