import { Icons } from '../icons'
import styles from './fields.module.css'

/** 'none' (static), 'animated' (has keys, none here), 'key' (keyframe at playhead). */
export interface KeyframeControl {
  state: 'none' | 'animated' | 'key'
  onToggle: () => void
}

export function KeyframeButton({ label, control, disabled, testId }: { label: string; control: KeyframeControl; disabled?: boolean; testId?: string }) {
  const isKey = control.state === 'key'
  return (
    <button
      type="button"
      className={styles.keyframeButton}
      data-state={control.state}
      aria-label={isKey ? `Remove ${label} keyframe` : `Add ${label} keyframe`}
      title={isKey ? 'Remove keyframe at playhead' : 'Add keyframe at playhead'}
      aria-pressed={isKey}
      disabled={disabled}
      data-testid={testId ? `${testId}-keyframe` : undefined}
      onClick={(event) => {
        event.preventDefault()
        control.onToggle()
      }}
    >
      {isKey ? <Icons.DiamondFilled /> : <Icons.Diamond />}
    </button>
  )
}
