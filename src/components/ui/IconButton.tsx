import type { ButtonHTMLAttributes, ReactNode } from 'react'
import styles from './fields.module.css'

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  icon: ReactNode
  active?: boolean
  size?: 'sm' | 'md'
  /** Written beside the icon on phones, where there is no tooltip. */
  phoneName?: string
}

/** Square icon-only button with an accessible label and tooltip. */
export function IconButton({ label, icon, active, size = 'md', className, phoneName, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      data-active={active || undefined}
      data-named={phoneName ? true : undefined}
      className={`${styles.iconButton} ${size === 'sm' ? styles.iconButtonSm : ''} ${className ?? ''}`}
      {...rest}
    >
      {icon}
      {phoneName && <span className={styles.phoneName}>{phoneName}</span>}
    </button>
  )
}
