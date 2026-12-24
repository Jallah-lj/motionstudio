import { useId, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { roundTo } from '../../utils/math'
import { KeyframeButton } from './KeyframeButton'
import type { KeyframeControl } from './KeyframeButton'
import styles from './fields.module.css'

export interface NumberFieldProps {
  label: string
  value: number
  onCommit: (value: number) => void
  min?: number
  max?: number
  step?: number
  /** Short unit shown inside the field, e.g. "°" or "%". */
  suffix?: string
  decimals?: number
  disabled?: boolean
  testId?: string
  keyframe?: KeyframeControl
}

/**
 * Numeric input that keeps a local draft while typing and commits on Enter,
 * blur or arrow-key steps. Invalid text reverts to the last committed value.
 */
export function NumberField({ label, value, onCommit, min, max, step = 1, suffix, decimals = 2, disabled, testId, keyframe }: NumberFieldProps) {
  const id = useId()
  const display = String(roundTo(value, decimals))
  const [draft, setDraft] = useState<string | null>(null)

  const commit = (text: string) => {
    setDraft(null)
    const parsed = Number(text.trim().replace(',', '.'))
    if (text.trim() === '' || !Number.isFinite(parsed)) return
    let next = parsed
    if (min !== undefined) next = Math.max(min, next)
    if (max !== undefined) next = Math.min(max, next)
    if (next !== value) onCommit(next)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      commit(event.currentTarget.value)
      event.currentTarget.blur()
    } else if (event.key === 'Escape') {
      setDraft(null)
      event.currentTarget.blur()
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const delta = (event.key === 'ArrowUp' ? 1 : -1) * step * (event.shiftKey ? 10 : 1)
      commit(String(roundTo(value + delta, decimals)))
    }
  }

  return (
    <label className={styles.numberField} htmlFor={id} title={label} data-animated={keyframe && keyframe.state !== 'none' ? true : undefined}>
      <span className={styles.numberLabel}>{label}</span>
      <input
        id={id}
        className={styles.numberInput}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        value={draft ?? display}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={handleKeyDown}
        onFocus={(event) => event.target.select()}
        aria-label={label}
        data-testid={testId}
      />
      {suffix && <span className={styles.numberSuffix}>{suffix}</span>}
      {keyframe && <KeyframeButton label={label} control={keyframe} disabled={disabled} testId={testId} />}
    </label>
  )
}
