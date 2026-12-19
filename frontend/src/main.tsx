import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './pwa/installPrompt'
import App from './App.tsx'
import PWAUpdateToast from './components/PWAUpdateToast.tsx'

// PWA keyboard fix: Ensure inputs can be focused properly
if ('ontouchstart' in window) {
  document.addEventListener('touchstart', (e) => {
    const target = e.target as HTMLElement
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.contentEditable === 'true') {
      target.focus()
    }
  }, { passive: true })
}

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Failed to find root element')
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
    <PWAUpdateToast />
  </StrictMode>
)
