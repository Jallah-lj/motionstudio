import { useState } from 'react'
import { useBrandStore } from '../../stores/brand-store'
import { KeyframeButton } from './KeyframeButton'
import type { KeyframeControl } from './KeyframeButton'
import styles from './fields.module.css'

export interface ColorFieldProps {
  label: string
  /** #RRGGBB (an #RRGGBBAA value shows its RGB part in the swatch). */
  value: string
  onCommit: (value: string) => void
  disabled?: boolean
  testId?: string
  keyframe?: KeyframeControl
}

const HEX = /^#?([0-9a-fA-F]{6})$/

/** Colour swatch (native picker) plus a hex text input. */
export function ColorField({ label, value, onCommit, disabled, testId, keyframe }: ColorFieldProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const rgb = value.slice(0, 7)
  const brandColors = useBrandStore((state) => state.colors)

  const commitText = (text: string) => {
    setDraft(null)
    const match = HEX.exec(text.trim())
    if (match) onCommit(`#${match[1].toLowerCase()}`)
  }

  const field = (
    <div className={styles.colorField} data-animated={keyframe && keyframe.state !== 'none' ? true : undefined}>
      <input
        type="color"
        className={styles.colorSwatch}
        value={rgb}
        disabled={disabled}
        aria-label={`${label} colour picker`}
        onChange={(event) => onCommit(event.target.value)}
      />
      <input
        type="text"
        className={styles.colorText}
        value={draft ?? rgb.toUpperCase()}
        disabled={disabled}
        maxLength={7}
        spellCheck={false}
        aria-label={label}
        data-testid={testId}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => commitText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            commitText(event.currentTarget.value)
            event.currentTarget.blur()
          } else if (event.key === 'Escape') {
            setDraft(null)
            event.currentTarget.blur()
          }
        }}
      />
      {keyframe && <KeyframeButton label={label} control={keyframe} disabled={disabled} testId={testId} />}
    </div>
  )
  if (brandColors.length === 0) return field
  return (
    <div className={styles.colorStack}>
      {field}
      <div className={styles.brandColors} role="group" aria-label={`${label}: your brand colours`}>
        {brandColors.map((color, index) => (
          <button key={index} type="button" style={{ background: color }} disabled={disabled} aria-pressed={color === rgb.toLowerCase()} aria-label={`Brand colour ${index + 1}, ${color}`} onClick={() => onCommit(color)} data-testid="brand-swatch" />
        ))}
      </div>
    </div>
  )
}
