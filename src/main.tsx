import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Three Lexend weights, Latin letters only (Stage 8: was four weights in three alphabets)
import '@fontsource/lexend/latin-400.css'
import '@fontsource/lexend/latin-600.css'
import '@fontsource/lexend/latin-700.css'
import './styles.css'
import './rd.css'
import './ds.css'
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
