import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../context/DataContext'
import { matchWinner, type Match } from '../lib/types'

export function HistorialSection() {
  const { matches, players, deleteMatch } = useData()
  const navigate = useNavigate()
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const names = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p.name])), [players])

  const ordered = useMemo(
    () =>
      [...matches].sort((a, b) =>
        a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt.localeCompare(a.createdAt),
      ),
    [matches],
  )

  const fmtDate = (d: string) =>
    new Date(d + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

  const teamLabel = (t: [string, string]) => `${names[t[0]] ?? '?'} + ${names[t[1]] ?? '?'}`

  const renderMatch = (m: Match) => {
    const winner = matchWinner(m.sets)
    return (
      <div className="card" key={m.id}>
        <div className="tiny" style={{ marginBottom: 8 }}>
          {fmtDate(m.date)}
          {m.notes && ` · ${m.notes}`}
        </div>
        <div className="row spread" style={{ marginBottom: 4 }}>
          <span className={`team${winner === 'A' ? ' winner' : ''}`} style={{ fontWeight: 700 }}>
            {winner === 'A' && '🏆 '}
            {teamLabel(m.teamA)}
          </span>
        </div>
        <div className="row" style={{ gap: 6, margin: '2px 0 6px' }}>
          {m.sets.map((s, i) => (
            <span className="score-pill" key={i}>
              {s.a}–{s.b}
            </span>
          ))}
        </div>
        <div className="row spread">
          <span className={`team${winner === 'B' ? ' winner' : ''}`} style={{ fontWeight: 700 }}>
            {winner === 'B' && '🏆 '}
            {teamLabel(m.teamB)}
          </span>
        </div>
        <div className="row" style={{ gap: 8, marginTop: 12 }}>
          {confirmId === m.id ? (
            <>
              <span className="tiny" style={{ flex: 1 }}>
                ¿Borrar este partido? El ranking se recalcula.
              </span>
              <button
                className="small danger"
                onClick={async () => {
                  await deleteMatch(m.id)
                  setConfirmId(null)
                }}
              >
                Sí, borrar
              </button>
              <button className="small ghost" onClick={() => setConfirmId(null)}>
                No
              </button>
            </>
          ) : (
            <>
              <button className="small" onClick={() => navigate(`/cargar/${m.id}`)}>
                ✏️ Editar
              </button>
              <button className="small danger" onClick={() => setConfirmId(m.id)}>
                🗑 Borrar
              </button>
            </>
          )}
        </div>
      </div>
    )
  }

  return (
    <div>
      {ordered.length === 0 ? (
        <div className="empty">
          <div className="big">📋</div>
          <p>Sin partidos todavía.</p>
        </div>
      ) : (
        <>
          <p className="muted">
            {ordered.length} partido{ordered.length === 1 ? '' : 's'} cargado{ordered.length === 1 ? '' : 's'}
          </p>
          {ordered.map(renderMatch)}
        </>
      )}
    </div>
  )
}
