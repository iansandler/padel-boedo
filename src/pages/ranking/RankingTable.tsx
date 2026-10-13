import { ChevronDown, ChevronUp, Flame, Plus, Snowflake, Trophy, UserPlus, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useData } from '../../context/DataContext'
import type { Player, PlayerStats } from '../../lib/types'
import { Avatar, Button, Card, EmptyState, ListRow, Pill } from '../../ui'
import { Delta, DeltaPill } from './bits'
import { playersWithoutMatches, plural, positions, rankedPlayers, winPct } from './stats'

// Vista "Tabla" del ranking: mi posición arriba y la tabla completa.

function Streak({ streak }: { streak: number }) {
  if (Math.abs(streak) < 2) return null
  const hot = streak > 0
  const n = Math.abs(streak)
  return (
    <>
      {' · '}
      <span className={`rank-streak${hot ? '' : ' rank-streak--cold'}`}>
        {hot ? <Flame size={12} strokeWidth={2.4} aria-hidden /> : <Snowflake size={12} strokeWidth={2.4} aria-hidden />}
        <span aria-hidden>{n}</span>
        <span className="sr-only">{`${hot ? 'ganó' : 'perdió'} ${n} seguidos`}</span>
      </span>
    </>
  )
}

function Name({ name, provisional }: { name: string; provisional?: boolean }) {
  return (
    <span className="rank-name">
      <span className="truncate">{name}</span>
      {provisional && <Pill tone="warning">provisorio</Pill>}
    </span>
  )
}

function MyPosition({ player, st, rank }: { player: Player; st: PlayerStats; rank: number }) {
  return (
    <Link to={`/jugador/${player.id}`} className="card rank-me" aria-label={`Tu posición: ${rank}º, ${st.points} puntos`}>
      <div className="row">
        <Avatar id={player.id} name={player.name} size={56} me />
        <div className="grow">
          <div className="t-footnote">Tu posición</div>
          <div className="t-display num">#{rank}</div>
        </div>
        <div className="rank-me__pts">
          <span className="t-title-2 num">{st.points}</span>
          <span className="t-footnote">puntos</span>
        </div>
      </div>
      <div className="row spread">
        <span className="t-footnote">
          {plural(st.matches, 'partido', 'partidos')} · {winPct(st)}% ganados
        </span>
        {st.trend !== 0 && <DeltaPill value={st.trend} />}
      </div>
    </Link>
  )
}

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
        icon={Users}
        title="Todavía no hay jugadores"
        action={
          <Button variant="primary" icon={UserPlus} onClick={() => navigate('/perfil/jugadores')}>
            Agregar jugadores
          </Button>
        }
      />
    )
  }

  if (ranked.length === 0) {
    return (
      <EmptyState
        icon={Trophy}
        title="Todavía no hay partidos"
        body="Todos arrancan con 1000 puntos."
        action={
          <Button variant="primary" icon={Plus} onClick={() => navigate('/partido/nuevo')}>
            Cargar partido
          </Button>
        }
      />
    )
  }

  const me = ranked.find((p) => p.id === myPlayerId) ?? null

  return (
    <>
      {me && <MyPosition player={me} st={stats[me.id]} rank={pos[me.id]} />}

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
                    <span className={`rank-pos num${n <= 3 ? ` rank-pos--${n}` : ''}`}>{n}</span>
                    <Avatar id={p.id} name={p.name} />
                  </>
                }
                title={<Name name={p.name} provisional={st.calibrating} />}
                subtitle={
                  <>
                    {plural(st.matches, 'partido', 'partidos')} · {winPct(st)}%
                    <Streak streak={st.streak} />
                  </>
                }
                trailing={
                  <span className="rank-pts">
                    <span className="num t-title-3 t-strong">{st.points}</span>
                    {st.trend !== 0 && (
                      <span className={`rank-trend num ${st.trend > 0 ? 't-positive' : 't-negative'}`}>
                        <Delta value={st.trend} />
                      </span>
                    )}
                  </span>
                }
              />
            )
          })}

          {rest.length > 0 && (
            <ListRow
              onClick={() => setShowRest((v) => !v)}
              leading={
                <>
                  <span className="rank-pos" aria-hidden />
                  <span className="rank-more-icon">
                    <Users size={18} strokeWidth={2.2} aria-hidden />
                  </span>
                </>
              }
              title={`${rest.length} sin partidos`}
              trailing={showRest ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
            />
          )}
          {showRest && rest.length > 0 && (
            <div className="rank-rest">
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
                      <Avatar id={p.id} name={p.name} />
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
    </>
  )
}
