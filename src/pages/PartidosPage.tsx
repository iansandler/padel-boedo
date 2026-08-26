import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { CargarSection } from './CargarPage'
import { HistorialSection } from './HistorialPage'

// Partidos = cargar resultado + historial, en una sola pantalla.
export function PartidosPage() {
  const { id } = useParams() // editando un partido → siempre vista cargar
  const [searchParams] = useSearchParams()
  const forceCargar = Boolean(id) || searchParams.has('event')
  const [view, setView] = useState<'cargar' | 'historial'>(
    searchParams.get('view') === 'historial' ? 'historial' : 'cargar',
  )
  const effective = forceCargar ? 'cargar' : view

  return (
    <main>
      <div className="row spread">
        <h1 style={{ margin: '4px 0' }}>Partidos</h1>
        {!forceCargar && (
          <span className="row" style={{ gap: 6 }}>
            <button className={`small${effective === 'cargar' ? ' primary' : ''}`} onClick={() => setView('cargar')}>
              Cargar
            </button>
            <button
              className={`small${effective === 'historial' ? ' primary' : ''}`}
              onClick={() => setView('historial')}
            >
              Historial
            </button>
          </span>
        )}
      </div>
      {effective === 'cargar' ? <CargarSection /> : <HistorialSection />}
    </main>
  )
}
