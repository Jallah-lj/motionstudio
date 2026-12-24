import { useState } from 'react'
import type { ReactNode } from 'react'
import { Icons } from '../icons'
import styles from './Section.module.css'

/** Which sections the user opened or closed, kept while they move between layers. */
const remembered = new Map<string, boolean>()

interface SectionProps {
  id: string
  title: string
  /** Used until the user opens or closes this section themselves. */
  defaultOpen?: boolean
  children: ReactNode
}

/** Titled block of the inspector that folds away. */
export function Section({ id, title, defaultOpen = true, children }: SectionProps) {
  const [chosen, setChosen] = useState(remembered.get(id))
  const open = chosen ?? defaultOpen
  return (
    <section className={styles.section}>
      <h3>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={open}
          onClick={() => {
            remembered.set(id, !open)
            setChosen(!open)
          }}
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
