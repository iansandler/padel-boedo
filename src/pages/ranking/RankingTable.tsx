import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../../context/DataContext'
import { computeBadges } from '../../lib/badges'
import { Avatar, Button, Card, EmptyState, ListRow } from '../../ui'
import { BadgeIcons, BadgeSrText } from './Badges'
import { DeltaText } from './bits'
import { playersWithoutMatches, positions, rankedPlayers } from './stats'

// Vista "Tabla" del ranking: la tabla completa (mi fila, con avatar en tinta).
// Al lado del nombre, las insignias (íconos chicos); quien calibra lo dice en gris.

export function RankingTable() {
  const { players, matches, events, signups, computed, myPlayerId } = useData()
  const navigate = useNavigate()
  const [showRest, setShowRest] = useState(false)
  const stats = computed.stats

  const ranked = useMemo(() => rankedPlayers(players, stats), [players, stats])
  const rest = useMemo(() => playersWithoutMatches(players, stats), [players, stats])
  const pos = useMemo(() => positions(ranked, stats), [ranked, stats])
  // "Presente" cuenta fechas del abono, no días con partidos: por eso van las fechas y sus inscripciones
  const badges = useMemo(
    () => computeBadges(players, matches, stats, { events, signups }),
    [players, matches, stats, events, signups],
  )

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
    ranked.some((p) => stats[p.id].calibrating) && 'Calibrando: pocos partidos, los puntos todavía se mueven.',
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
                // los íconos solo se ven: el lector de pantalla oye las insignias en el
                // subtítulo, así el "(vos)" que agrega ListRow queda pegado al nombre
                title={
                  <>
                    {p.name}
                    <BadgeIcons badges={badges[p.id]} decorative />
                  </>
                }
                // "Ganó 2 de 3" dice lo mismo que "3 partidos · 2 ganados" en menos lugar:
                // así entra "calibrando" (gris, la nota de abajo lo explica) sin cortarse en un celular
                subtitle={
                  <>
                    {`Ganó ${st.wins} de ${st.matches}${st.calibrating ? ' · calibrando' : ''}`}
                    <BadgeSrText badges={badges[p.id]} />
                  </>
                }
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

      {/* único acceso a /armar (el "Armar parejas" de Registro es el de la noche) */}
      {canPair && (
        <Button block onClick={() => navigate('/armar')}>
          Armar parejas
        </Button>
      )}
    </div>
  )
}
