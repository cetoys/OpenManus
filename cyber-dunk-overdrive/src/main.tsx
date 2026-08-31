import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { runtime, setCarrier } from './game/runtime'
import { useGameStore } from './store/gameStore'

// Dev-only inspection handle: lets you poke at possession, boost and the match
// clock from the console (and lets automated smoke tests drive a match).
if (import.meta.env.DEV) {
  ;(window as unknown as Record<string, unknown>).__CYBERDUNK__ = { runtime, setCarrier, useGameStore }
}

const container = document.getElementById('root')
if (!container) throw new Error('Root element #root not found')

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
