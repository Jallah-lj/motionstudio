import { Icons } from '../icons'
import music from './MusicSearch.module.css'
import styles from './LibraryFind.module.css'

interface FindProps {
  value: string
  onChange: (value: string) => void
  label: string
  placeholder: string
  testId: string
}

/** Finds something in a long list while typing. */
export function FindBox({ value, onChange, label, placeholder, testId }: FindProps) {
  return (
    <div className={`${music.box} ${styles.box}`} role="search">
      <Icons.Search />
      <input type="search" value={value} maxLength={60} placeholder={placeholder} aria-label={label} onChange={(event) => onChange(event.target.value)} data-testid={testId} />
    </div>
  )
}

interface ChipProps<T extends string> {
  items: readonly { id: T; name: string }[]
  value: T | null
  onChange: (value: T | null) => void
  label: string
  testId: string
  /** What the first one is called. */
  none?: string
}

/** Kinds to choose from; pressing the chosen one again shows everything. */
export function Chips<T extends string>({ items, value, onChange, label, testId, none = 'All' }: ChipProps<T>) {
  return (
    <div className={`${music.chips} ${styles.chips}`} role="group" aria-label={label}>
      <button type="button" aria-pressed={value === null} onClick={() => onChange(null)}>
        {none}
      </button>
      {items.map(({ id, name }) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(value === id ? null : id)} data-testid={`${testId}-${id}`}>
          {name}
        </button>
      ))}
    </div>
  )
}
