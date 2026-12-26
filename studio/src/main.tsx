import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { SetupPage } from './components/SetupPage'
import { SETUP } from './lib/workspace'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {SETUP ? <SetupPage /> : <App />}
  </StrictMode>,
)
