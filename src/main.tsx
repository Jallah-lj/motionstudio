import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/bodoni-moda/opsz.css'
import '@fontsource-variable/geist/wght.css'
import './styles/global.css'
import { App } from './app/App'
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
createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
