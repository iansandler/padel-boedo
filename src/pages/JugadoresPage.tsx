import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useData } from '../context/DataContext'

export function JugadoresPage() {
  const { players, computed, addPlayer, renamePlayer, setPlayerActive } = useData()
  const [name, setName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')

  const add = async () => {
    const n = name.trim()
    if (!n) return
    if (players.some((p) => p.name.toLowerCase() === n.toLowerCase())) return
    await addPlayer(n)
    setName('')
  }

  const sorted = [...players].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))

  return (
    <main>
      <h1>Jugadores</h1>
      <div className="row" style={{ gap: 8, marginBottom: 16 }}>
        <input
          placeholder="Nombre del jugador"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <button className="primary" onClick={add} disabled={!name.trim()}>
          Agregar
        </button>
      </div>

      {sorted.map((p) => {
        const st = computed.stats[p.id]
        const hasMatches = (st?.matches ?? 0) > 0
        return (
          <div className="card" key={p.id} style={{ opacity: p.active ? 1 : 0.55 }}>
            {editingId === p.id ? (
              <div className="row" style={{ gap: 8 }}>
                <input value={editName} onChange={(e) => setEditName(e.target.value)} autoFocus />
                <button
                  className="small primary"
                  onClick={async () => {
                    if (editName.trim()) await renamePlayer(p.id, editName)
                    setEditingId(null)
                  }}
                >
                  OK
                </button>
                <button className="small ghost" onClick={() => setEditingId(null)}>
                  ✕
                </button>
              </div>
            ) : (
              <div className="row spread">
                <Link to={`/jugador/${p.id}`} style={{ color: 'var(--ink)', textDecoration: 'none', fontWeight: 650 }}>
                  {p.name}
                  {!p.active && <span className="badge" style={{ marginLeft: 6 }}>inactivo</span>}
                  <br />
                  <span className="tiny">
                    {hasMatches ? `${st.points} pts · ${st.matches} PJ` : 'sin partidos'}
                  </span>
                </Link>
                <span className="row" style={{ gap: 6 }}>
                  <button
                    className="small ghost"
                    aria-label="Renombrar"
                    onClick={() => {
                      setEditingId(p.id)
                      setEditName(p.name)
                    }}
                  >
                    ✏️
                  </button>
                  <button className="small ghost" onClick={() => setPlayerActive(p.id, !p.active)}>
                    {p.active ? 'Desactivar' : 'Reactivar'}
                  </button>
                </span>
              </div>
            )}
          </div>
        )
      })}

      {players.length > 0 && (
        <p className="tiny">
          Desactivar oculta al jugador al armar y cargar partidos, pero conserva toda su historia (los partidos ya
          jugados siguen contando para el ranking de los demás).
        </p>
      )}
    </main>
  )
}
