import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../../context/DataContext'
import { Avatar, Button, Card, EmptyState, ListRow } from '../../ui'
import { DeltaText } from './bits'
import { playersWithoutMatches, plural, positions, rankedPlayers } from './stats'

// Vista "Tabla" del ranking: la tabla completa (mi fila, con avatar en tinta).

export function RankingTable() {
  const { players, computed, myPlayerId } = useData()
  const navigate = useNavigate()
  const [showRest, setShowRest] = useState(false)
  const stats = computed.stats

  const ranked = useMemo(() => rankedPlayers(players, stats), [players, stats])
  const rest = useMemo(() => playersWithoutMatches(players, stats), [players, stats])
  const pos = useMemo(() => positions(ranked, stats), [ranked, stats])

  if (!players.some((p) => p.active)) {
    return (
      <EmptyState
        title="Todavía no hay jugadores"
        action={
          <Button variant="primary" onClick={() => navigate('/perfil/jugadores')}>
            Agregar jugadores
          </Button>
        }
      />
    )
  }

  if (ranked.length === 0) {
    return (
      <EmptyState
        title="Todavía no hay partidos"
        body="Todos arrancan con 1000 puntos."
        action={
          <Button variant="primary" onClick={() => navigate('/partido/nuevo')}>
            Cargar partido
          </Button>
        }
      />
    )
  }

  // lo que se explica una sola vez, abajo de la tabla (no en cada fila)
  const notes = [
    ranked.some((p) => stats[p.id].trend !== 0) && 'Debajo de los puntos: lo que sumó o restó en su último partido.',
    ranked.some((p) => stats[p.id].calibrating) && 'Con pocos partidos, los puntos todavía se acomodan.',
  ].filter(Boolean)
  const canPair = players.filter((p) => p.active).length >= 4

  return (
    <div className="stack stack--sm">
      <Card flush>
        <div className="list rank-list">
          {ranked.map((p) => {
            const st = stats[p.id]
            const n = pos[p.id]
            return (
              <ListRow
                key={p.id}
                to={`/jugador/${p.id}`}
                me={p.id === myPlayerId}
                leading={
                  <>
                    <span className="rank-pos num">{n}</span>
                    <Avatar id={p.id} name={p.name} me={p.id === myPlayerId} />
                  </>
                }
                title={p.name}
                subtitle={`${plural(st.matches, 'partido', 'partidos')} · ${plural(st.wins, 'ganado', 'ganados')}`}
                trailing={
                  <span className="rank-pts">
                    <span className="num t-title-3 t-strong">{st.points}</span>
                    {st.trend !== 0 && <DeltaText value={st.trend} className="rank-trend" />}
                  </span>
                }
              />
            )
          })}

          {showRest && rest.length > 0 && (
            <div className="rank-rest" id="rank-rest">
              {rest.map((p) => (
                <ListRow
                  key={p.id}
                  to={`/jugador/${p.id}`}
                  me={p.id === myPlayerId}
                  leading={
                    <>
                      <span className="rank-pos" aria-hidden>
                        –
                      </span>
                      <Avatar id={p.id} name={p.name} me={p.id === myPlayerId} />
                    </>
                  }
                  title={p.name}
                  trailing={<span className="num">{stats[p.id]?.points ?? 1000}</span>}
                />
              ))}
            </div>
          )}
        </div>
      </Card>

      {notes.length > 0 && <p className="t-footnote">{notes.join(' ')}</p>}

      {rest.length > 0 && (
        <Button
          variant="subtle"
          block
          aria-expanded={showRest}
          aria-controls={showRest ? 'rank-rest' : undefined}
          onClick={() => setShowRest((v) => !v)}
        >
          {showRest ? 'Ocultar' : `Ver ${rest.length} que todavía no jugaron`}
        </Button>
      )}

      {/* único acceso a /armar (el "Armar parejas" del Jueves es el de la noche) */}
      {canPair && (
        <Button block onClick={() => navigate('/armar')}>
          Armar parejas
        </Button>
      )}
    </div>
  )
}
