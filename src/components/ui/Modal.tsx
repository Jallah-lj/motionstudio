import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { Icons } from '../icons'
import styles from './Modal.module.css'

interface ModalProps {
  title: string
  onClose: () => void
  children: ReactNode
  testId?: string
  /** Prevent closing (e.g. while an export is running). */
  locked?: boolean
  size?: 'normal' | 'wide' | 'stage'
  /** Leaves the title to the content; it is still read out. */
  bare?: boolean
}

/** Accessible modal dialog: focus moves inside, Escape and backdrop clicks close it, keys don't reach editor shortcuts. */
export function Modal({ title, onClose, children, testId, locked, size = 'normal', bare }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const first = dialogRef.current?.querySelector<HTMLElement>('input, select, button:not([data-close]), textarea[data-initial-focus]')
    const wanted = dialogRef.current?.querySelector<HTMLElement>('[data-initial-focus]')
    ;(wanted ?? first ?? dialogRef.current)?.focus()
    return () => previous?.focus?.()
  }, [])

  return (
    <div
      className={styles.backdrop}
      data-size={size}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && !locked) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className={styles.dialog}
        data-size={size}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-testid={testId}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !locked) onClose()
          event.stopPropagation()
        }}
      >
        <header className={styles.header} data-bare={bare || undefined}>
          {!bare && <h2 className={styles.title}>{title}</h2>}
          <button type="button" className={styles.close} onClick={onClose} aria-label="Close" disabled={locked} data-close>
            <Icons.Close />
          </button>
        </header>
        {children}
      </div>
    </div>
  )
}
