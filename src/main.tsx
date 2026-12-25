import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/global.css'
import { App } from './app/App'
import { startInstallSupport } from './services/install-app'
import { startTheme } from './stores/theme-store'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element #root not found')

startTheme()
startInstallSupport()
createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
