import { useEffect, useRef, useState } from 'react'
import { THEME_CHOICES, useThemeStore } from '../../stores/theme-store'
import type { ThemeChoice } from '../../stores/theme-store'
import { Icons } from '../icons'
import { IconButton } from './IconButton'
import styles from './ThemeSwitch.module.css'

const OPTIONS: Record<ThemeChoice, { label: string; icon: typeof Icons.Sun }> = {
  light: { label: 'Light', icon: Icons.Sun },
  dark: { label: 'Dark', icon: Icons.Moon },
  system: { label: 'System', icon: Icons.Monitor },
}

/** Light / Dark / System, side by side. */
export function ThemeSwitch() {
  const choice = useThemeStore((state) => state.choice)
  const setChoice = useThemeStore((state) => state.setChoice)
  return (
    <div className={styles.switch} role="radiogroup" aria-label="Appearance">
      {THEME_CHOICES.map((id) => {
        const { label, icon: Glyph } = OPTIONS[id]
        return (
          <button key={id} type="button" role="radio" aria-checked={choice === id} onClick={() => setChoice(id)} data-testid={`theme-${id}`}>
            <Glyph />
            {label}
          </button>
        )
      })}
    </div>
  )
}

/** Icon button that opens the switch. */
export function ThemeMenu({ className }: { className?: string }) {
  const theme = useThemeStore((state) => state.theme)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKey)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKey)
    }
  }, [open])

  return (
    <div className={`${styles.root} ${className ?? ''}`} ref={rootRef}>
      <IconButton
        label="Appearance"
        icon={theme === 'light' ? <Icons.Sun /> : <Icons.Moon />}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        data-testid="theme-menu"
      />
      {open && (
        <div className={styles.popover}>
          <ThemeSwitch />
        </div>
      )}
    </div>
  )
}
