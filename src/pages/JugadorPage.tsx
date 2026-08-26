import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { LineChart } from '../components/LineChart'
import { useData } from '../context/DataContext'
import { matchWinner } from '../lib/types'

export function JugadorPage() {
  const { id } = useParams()
  const { players, matches, computed, voteSummary } = useData()

  const player = players.find((p) => p.id === id)
  const st = id ? computed.stats[id] : undefined
  const names = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p.name])), [players])

  const rank = useMemo(() => {
    if (!id || !st || st.matches === 0) return null
    const ranked = players
      .filter((p) => (computed.stats[p.id]?.matches ?? 0) > 0)
      .sort((a, b) => computed.stats[b.id].points - computed.stats[a.id].points)
    return ranked.findIndex((p) => p.id === id) + 1
  }, [id, st, players, computed])

  const recent = useMemo(
    () =>
      [...matches]
        .filter((m) => id && (m.teamA.includes(id) || m.teamB.includes(id)))
        .sort((a, b) => (a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt.localeCompare(a.createdAt)))
        .slice(0, 8),
    [matches, id],
  )

  if (!player || !st) {
    return (
      <main>
        <p className="empty">Jugador no encontrado.</p>
      </main>
    )
  }

  // Mejor/peor compañero y rival (mínimo 2 partidos para que signifique algo)
  const bestOf = (rec: typeof st.partners, best: boolean) => {
    const entries = Object.entries(rec).filter(([, v]) => v.matches >= 2)
    if (entries.length === 0) return null
    entries.sort((x, y) => y[1].wins / y[1].matches - x[1].wins / x[1].matches)
    const e = best ? entries[0] : entries[entries.length - 1]
    return { name: names[e[0]] ?? '?', ...e[1] }
  }
  const bestPartner = bestOf(st.partners, true)
  const worstPartner = bestOf(st.partners, false)
  const easiestRival = bestOf(st.opponents, true)
  const hardestRival = bestOf(st.opponents, false)

  const wr = st.matches > 0 ? Math.round((st.wins / st.matches) * 100) : 0

  return (
    <main>
      <p style={{ margin: '0 0 4px' }}>
        <Link to="/ranking" className="tiny">
          ← Ranking
        </Link>
      </p>
      <h1>
        {player.name}{' '}
        {st.calibrating && st.matches > 0 && <span className="badge cal">calibrando</span>}
        {!player.active && <span className="badge">inactivo</span>}
      </h1>

      <div className="stat-grid" style={{ marginBottom: 14 }}>
        <div className="stat-tile">
          <div className="v">{st.points}</div>
          <div className="k">Puntos</div>
        </div>
        <div className="stat-tile">
          <div className="v">{rank ? `#${rank}` : '–'}</div>
          <div className="k">Ranking</div>
        </div>
        <div className="stat-tile">
          <div className="v">{wr}%</div>
          <div className="k">Victorias</div>
        </div>
      </div>

      <h2>Evolución</h2>
      <div className="card">
        <LineChart history={st.history} />
      </div>

      <h2>Números</h2>
      <div className="stat-grid">
        <div className="stat-tile">
          <div className="v">{st.matches}</div>
          <div className="k">Partidos</div>
        </div>
        <div className="stat-tile">
          <div className="v">
            {st.wins}-{st.losses}
            {st.draws > 0 ? `-${st.draws}` : ''}
          </div>
          <div className="k">G-P{st.draws > 0 ? '-E' : ''}</div>
        </div>
        <div className="stat-tile">
          <div className="v">
            {st.streak > 0 ? `+${st.streak}` : st.streak}
          </div>
          <div className="k">Racha</div>
        </div>
        <div className="stat-tile">
          <div className="v">
            {st.setsWon}-{st.setsLost}
          </div>
          <div className="k">Sets</div>
        </div>
        <div className="stat-tile">
          <div className="v">
            {st.gamesWon}-{st.gamesLost}
          </div>
          <div className="k">Games</div>
        </div>
        <div className="stat-tile">
          <div className="v">{st.gamesWon + st.gamesLost > 0 ? `${Math.round((st.gamesWon / (st.gamesWon + st.gamesLost)) * 100)}%` : '–'}</div>
          <div className="k">Games gan.</div>
        </div>
        {(() => {
          // nota del grupo (voto anónimo por noche): promedio ponderado por votos
          const mine = voteSummary.filter((v) => v.playerId === player.id)
          const totalVotes = mine.reduce((a, v) => a + v.votes, 0)
          if (totalVotes === 0) return null
          const avg = mine.reduce((a, v) => a + v.avg * v.votes, 0) / totalVotes
          return (
            <div className="stat-tile">
              <div className="v">⭐ {avg.toFixed(1)}</div>
              <div className="k">Nota del grupo</div>
            </div>
          )
        })()}
      </div>

      {(bestPartner || easiestRival) && (
        <>
          <h2>Química</h2>
          <div className="card">
            {bestPartner && (
              <div className="row spread" style={{ padding: '4px 0' }}>
                <span className="muted">Mejor compañero</span>
                <span style={{ fontWeight: 650 }}>
                  {bestPartner.name} <span className="tiny">({bestPartner.wins}-{bestPartner.losses})</span>
                </span>
              </div>
            )}
            {worstPartner && worstPartner.name !== bestPartner?.name && (
              <div className="row spread" style={{ padding: '4px 0' }}>
                <span className="muted">Peor compañero</span>
                <span style={{ fontWeight: 650 }}>
                  {worstPartner.name} <span className="tiny">({worstPartner.wins}-{worstPartner.losses})</span>
                </span>
              </div>
            )}
            {hardestRival && (
              <div className="row spread" style={{ padding: '4px 0' }}>
                <span className="muted">Rival más difícil</span>
                <span style={{ fontWeight: 650 }}>
                  {hardestRival.name} <span className="tiny">({hardestRival.wins}-{hardestRival.losses})</span>
                </span>
              </div>
            )}
            {easiestRival && easiestRival.name !== hardestRival?.name && (
              <div className="row spread" style={{ padding: '4px 0' }}>
                <span className="muted">Rival favorito</span>
                <span style={{ fontWeight: 650 }}>
                  {easiestRival.name} <span className="tiny">({easiestRival.wins}-{easiestRival.losses})</span>
                </span>
              </div>
            )}
            <p className="tiny" style={{ margin: '6px 0 0' }}>
              Récord {'{'}ganados-perdidos{'}'} con al menos 2 partidos compartidos.
            </p>
          </div>
        </>
      )}

      {recent.length > 0 && (
        <>
          <h2>Últimos partidos</h2>
          {recent.map((m) => {
            const winner = matchWinner(m.sets)
            const inA = m.teamA.includes(player.id)
            const won = (inA && winner === 'A') || (!inA && winner === 'B')
            const drew = winner === 'draw'
            const my = inA ? m.teamA : m.teamB
            const their = inA ? m.teamB : m.teamA
            const partner = my[0] === player.id ? my[1] : my[0]
            return (
              <div className="card" key={m.id}>
                <div className="row spread">
                  <span className="tiny">
                    {new Date(m.date + 'T12:00:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })}
                  </span>
                  <span
                    className="badge"
                    style={{ color: drew ? 'var(--ink-2)' : won ? 'var(--accent)' : 'var(--red)' }}
                  >
                    {drew ? 'Empate' : won ? 'Victoria' : 'Derrota'}
                  </span>
                </div>
                <div style={{ marginTop: 6, fontWeight: 600 }}>
                  con {names[partner] ?? '?'} <span className="muted">vs</span> {names[their[0]] ?? '?'} +{' '}
                  {names[their[1]] ?? '?'}
                </div>
                <div className="row" style={{ gap: 6, marginTop: 6 }}>
                  {m.sets.map((s, i) => (
                    <span className="score-pill" key={i}>
                      {inA ? `${s.a}–${s.b}` : `${s.b}–${s.a}`}
                    </span>
                  ))}
                </div>
              </div>
            )
          })}
        </>
      )}
    </main>
  )
}
