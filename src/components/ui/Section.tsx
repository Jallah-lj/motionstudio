import type { ReactNode } from 'react'
import { useSectionStore } from '../../stores/section-store'
import { Icons } from '../icons'
import styles from './Section.module.css'

interface SectionProps {
  id: string
  title: string
  /** Used until the user opens or closes this section themselves. */
  defaultOpen?: boolean
  children: ReactNode
}

/** Titled block of the inspector that folds away. */
export function Section({ id, title, defaultOpen = true, children }: SectionProps) {
  const open = useSectionStore((state) => state.open[id]) ?? defaultOpen
  const setOpen = useSectionStore((state) => state.setOpen)
  return (
    <section className={styles.section} data-section={id}>
      <h3>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={open}
          onClick={() => setOpen(id, !open)}
          data-testid={`section-${id}`}
        >
          {title}
          <Icons.ChevronDown />
        </button>
      </h3>
      {open && <div className={styles.content}>{children}</div>}
    </section>
  )
}
