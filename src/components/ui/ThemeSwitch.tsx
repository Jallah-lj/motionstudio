import { systemTheme, THEME_CHOICES, useThemeStore } from '../../stores/theme-store'
import type { ThemeChoice } from '../../stores/theme-store'
import { Icons } from '../icons'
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

/**
 * One press always switches away from the current appearance, even in System mode. Whoever returns to what
 * the device uses is following the device again, so nobody has to set that by hand.
 */
export function ThemeToggle() {
  const theme = useThemeStore((state) => state.theme)
  const setChoice = useThemeStore((state) => state.setChoice)
  const next = theme === 'light' ? 'dark' : 'light'
  const { label, icon: Glyph } = OPTIONS[next]
  const action = 'Switch to ' + next + ' mode'
  return (
    <button type="button" className={styles.toggle} aria-label={action} title={action}
      onClick={() => setChoice(next === systemTheme() ? 'system' : next)} data-testid="theme-toggle">
      <Glyph key={next} aria-hidden="true" />
      <span>{label}</span>
    </button>
  )
}
