import { create } from 'zustand'

export const THEME_CHOICES = ['light', 'dark', 'system'] as const
export type ThemeChoice = (typeof THEME_CHOICES)[number]
export type Theme = 'light' | 'dark'

/** Also read by public/theme.js, which sets the first paint. */
const STORAGE_KEY = 'motionstudio:theme'
const LIGHT_QUERY = '(prefers-color-scheme: light)'

interface ThemeState {
  /** What the user picked. */
  choice: ThemeChoice
  /** What that means right now. */
  theme: Theme
  setChoice: (choice: ThemeChoice) => void
}

function readChoice(): ThemeChoice {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    return THEME_CHOICES.find((choice) => choice === saved) ?? 'system'
  } catch {
    return 'system'
  }
}

export const systemTheme = (): Theme => (window.matchMedia?.(LIGHT_QUERY).matches ? 'light' : 'dark')
const resolve = (choice: ThemeChoice): Theme => (choice === 'system' ? systemTheme() : choice)

export const useThemeStore = create<ThemeState>()((set) => ({
  choice: readChoice(),
  theme: resolve(readChoice()),
  setChoice: (choice) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, choice)
    } catch {
      // The choice still applies until the page closes.
    }
    set({ choice, theme: resolve(choice) })
  },
}))

/** Keeps the page in step with the store, the system setting and other open tabs. */
export function startTheme(): void {
  const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  const apply = (theme: Theme) => {
    document.documentElement.dataset.theme = theme
    if (bar) bar.content = theme === 'light' ? '#f7f3eb' : '#0b0a08'
  }
  apply(useThemeStore.getState().theme)
  useThemeStore.subscribe((state) => apply(state.theme))
  const refresh = () => {
    const choice = readChoice()
    useThemeStore.setState({ choice, theme: resolve(choice) })
  }
  window.matchMedia?.(LIGHT_QUERY).addEventListener('change', () => {
    const { choice } = useThemeStore.getState()
    useThemeStore.setState({ theme: resolve(choice) })
  })
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY || event.key === null) refresh()
  })
}
