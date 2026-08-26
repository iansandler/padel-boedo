import { useMemo, useState } from 'react'
import { MatchOptionCard } from '../components/MatchOptionCard'
import { useData } from '../context/DataContext'
import { suggestFor4, suggestFor8, type CourtMode } from '../lib/matchmaker'

export function ArmarPage() {
  const { players, computed } = useData()
  const [selected, setSelected] = useState<string[]>([])
  const [mode, setMode] = useState<CourtMode>('parejas')

  const active = players.filter((p) => p.active)
  const names = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p.name])), [players])

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  const options4 = useMemo(
    () => (selected.length === 4 ? suggestFor4(selected, computed.ratings, computed.pairCounts) : null),
    [selected, computed],
  )
  const options8 = useMemo(
    () => (selected.length === 8 ? suggestFor8(selected, computed.ratings, computed.pairCounts, mode) : null),
    [selected, computed, mode],
  )

  const anyCalibrating = selected.some((id) => computed.stats[id]?.calibrating ?? true)

  return (
    <main>
      <h1>Armar partido</h1>
      <p className="muted">Marcá quiénes van a jugar (4 para una cancha, 8 para dos) y te sugiero las parejas más parejas.</p>

      <div className="chip-grid">
        {active.map((p) => (
          <div key={p.id} className={`chip${selected.includes(p.id) ? ' on' : ''}`} onClick={() => toggle(p.id)}>
            <span>{selected.includes(p.id) ? '✓' : '○'}</span> {p.name}
            <span className="tiny" style={{ marginLeft: 'auto' }}>
              {computed.stats[p.id]?.points ?? 1000}
            </span>
          </div>
        ))}
      </div>

      <div className="row spread" style={{ margin: '14px 0' }}>
        <span className="muted">
          {selected.length} seleccionado{selected.length === 1 ? '' : 's'}
        </span>
        {selected.length > 0 && (
          <button className="small ghost" onClick={() => setSelected([])}>
            Limpiar
          </button>
        )}
      </div>

      {selected.length !== 4 && selected.length !== 8 && selected.length > 0 && (
        <div className="card muted">Seleccioná exactamente 4 u 8 jugadores para ver las sugerencias.</div>
      )}

      {anyCalibrating && (options4 || options8) && (
        <div className="card tiny" style={{ borderColor: 'rgba(245,200,76,.4)' }}>
          ⚠️ Hay jugadores con pocos partidos: el sistema todavía está calibrando y las probabilidades pueden ser
          imprecisas. Mejora con cada partido cargado.
        </div>
      )}

      {options4 && (
        <>
          <h2>Las 3 formas posibles</h2>
          {options4.map((opt, i) => (
            <MatchOptionCard
              key={i}
              option={opt}
              names={names}
              highlight={i === 0}
              title={`Opción ${i + 1} · equilibrio ${Math.round(opt.balance * 100)}%`}
            />
          ))}
        </>
      )}

      {options8 && (
        <>
          <div className="row" style={{ gap: 8, marginBottom: 4 }}>
            <button className={`small${mode === 'parejas' ? ' primary' : ''}`} onClick={() => setMode('parejas')}>
              Canchas parejas
            </button>
            <button className={`small${mode === 'nivel' ? ' primary' : ''}`} onClick={() => setMode('nivel')}>
              Agrupar por nivel
            </button>
          </div>
          {options8.map((opt, i) => (
            <div key={i}>
              <h2>
                Opción {i + 1}
                {i === 0 ? ' · recomendada' : ''}
              </h2>
              <MatchOptionCard option={opt.courts[0]} names={names} highlight={i === 0} title="Cancha 1" />
              <MatchOptionCard option={opt.courts[1]} names={names} highlight={i === 0} title="Cancha 2" />
            </div>
          ))}
        </>
      )}
    </main>
  )
}
