import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/lexend/400.css'
import '@fontsource/lexend/500.css'
import '@fontsource/lexend/600.css'
import '@fontsource/lexend/700.css'
import './styles.css'
import App from './App'
import { startPwa } from './lib/pwa'
import { installErrorReporting } from './lib/errors'

document.documentElement.dataset.version = __APP_VERSION__
startPwa()
installErrorReporting()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
