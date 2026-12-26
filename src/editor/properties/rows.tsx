import type { ReactNode } from 'react'
import { NumberField } from '../../components/ui/NumberField'
import styles from './PropertiesPanel.module.css'

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <span className={styles.rowLabel}>{label}</span>
      <div className={styles.rowFields}>{children}</div>
    </div>
  )
}

interface SliderProps {
  label: string
  value: number
  min: number
  max: number
  step?: number
  decimals?: number
  unit?: string
  onChange: (value: number) => void
  testId: string
}

export function SliderRow({ label, value, min, max, step = 1, decimals = 0, unit = '', onChange, testId }: SliderProps) {
  return (
    <Row label={label}>
      <input type="range" className={styles.slider} min={min} max={max} step={step} value={value} aria-label={`${label} slider`} onChange={(event) => onChange(Number(event.target.value))} />
      <NumberField label={unit} value={value} min={min} max={max} decimals={decimals} onCommit={onChange} testId={testId} />
    </Row>
  )
}
