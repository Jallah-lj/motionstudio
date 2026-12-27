import s from './MotionMark.module.css'

/**
 * The assistant is the playhead of MotionStudio's own curve: a bright point that
 * rests at the end of the movement, and runs along it while it is thinking.
 */
export function MotionMark({ size = 26, thinking = false }: { size?: number; thinking?: boolean }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 40 40" className={s.mark} data-thinking={thinking || undefined}>
      <path className={s.ghost} d="M6 32C20 32 17 11 30 11" />
      <path className={s.trail} pathLength={100} d="M6 32C20 32 17 11 30 11" />
      <rect className={s.key} x="2.6" y="28.6" width="6.8" height="6.8" rx="1.2" transform="rotate(45 6 32)" />
      <g className={s.head}>
        <circle className={s.halo} r="8.5" />
        <circle className={s.point} r="5" />
      </g>
    </svg>
  )
}
