import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import ActaCapacitacion from './ActaCapacitacion.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ActaCapacitacion />
  </StrictMode>,
)
