import { Link } from 'react-router-dom'
import { useData } from '../context/DataContext'

export function RankingPage() {
  const { players, computed } = useData()

  const withMatches = players
    .filter((p) => (computed.stats[p.id]?.matches ?? 0) > 0)
    .sort((a, b) => computed.stats[b.id].points - computed.stats[a.id].points)
  const without = players.filter((p) => p.active && (computed.stats[p.id]?.matches ?? 0) === 0)

  if (players.length === 0) {
    return (
      <main>
        <h1>Ranking</h1>
        <div className="empty">
          <div className="big">🎾</div>
          <p>
            Todavía no hay jugadores.
            <br />
            Empezá dándolos de alta en <Link to="/jugadores">Jugadores</Link>.
          </p>
        </div>
      </main>
    )
  }

  return (
    <main>
      <h1>Ranking</h1>
      {withMatches.length === 0 && (
        <p className="muted">
          Todos arrancan en 1000 puntos. Cargá el primer partido en <Link to="/partidos">Partidos</Link> y el
          ranking empieza a moverse. <Link to="/puntos">¿Cómo se calculan?</Link>
        </p>
      )}
      {withMatches.map((p, i) => {
        const st = computed.stats[p.id]
        const wr = st.matches > 0 ? Math.round((st.wins / st.matches) * 100) : 0
        return (
          <Link key={p.id} to={`/jugador/${p.id}`} className="rank-row">
            <span className={`rank-pos${i < 3 ? ` top${i + 1}` : ''}`}>{i + 1}</span>
            <span>
              <span className="rank-name">
                {p.name}
                {!p.active && <span className="badge" style={{ marginLeft: 6 }}>inactivo</span>}
                {st.calibrating && (
                  <span className="badge cal" style={{ marginLeft: 6 }}>
                    calibrando
                  </span>
                )}
              </span>
              <br />
              <span className="tiny">
                {st.matches} PJ · {wr}% victorias
                {st.streak >= 2 && ` · 🔥 ${st.streak} seguidas`}
                {st.streak <= -2 && ` · ${-st.streak} caídas`}
              </span>
            </span>
            <span>
              <span className="rank-points">{st.points}</span>
              <br />
              {st.trend !== 0 && (
                <span className={st.trend > 0 ? 'trend-up' : 'trend-down'} style={{ float: 'right' }}>
                  {st.trend > 0 ? '▲' : '▼'} {Math.abs(st.trend)}
                </span>
              )}
            </span>
          </Link>
        )
      })}
      {without.length > 0 && (
        <>
          <h2>Sin partidos aún</h2>
          {without.map((p) => (
            <Link key={p.id} to={`/jugador/${p.id}`} className="rank-row" style={{ opacity: 0.55 }}>
              <span className="rank-pos">–</span>
              <span className="rank-name">{p.name}</span>
              <span className="rank-points">1000</span>
            </Link>
          ))}
        </>
      )}
    </main>
  )
}
