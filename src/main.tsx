import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/bodoni-moda/opsz.css'
import '@fontsource-variable/caveat/wght.css'
import '@fontsource-variable/cormorant/wght.css'
import '@fontsource-variable/geist/wght.css'
import '@fontsource-variable/geist-mono/wght.css'
import './styles/fonts.css'
import './styles/global.css'
import { App } from './app/App'
import { warmFonts } from './services/bundled-fonts'
import { startInstallSupport } from './services/install-app'
import { startErrorMemory } from './services/problem-report'
import { countVisit } from './services/usage-counts'
import { startTheme } from './stores/theme-store'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element #root not found')

startErrorMemory()
startTheme()
startInstallSupport()
countVisit()
warmFonts()
createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
