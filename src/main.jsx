import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import ActaCapacitacion from './ActaCapacitacion.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ActaCapacitacion />
  </StrictMode>,
)

// Registro del service worker (solo en producción, tras "npm run build").
// Esto es lo que permite que la app funcione sin conexión.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(import.meta.env.BASE_URL + 'sw.js')
      .catch((err) => console.warn('No se pudo registrar el service worker:', err))
  })
}
