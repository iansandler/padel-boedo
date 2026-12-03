import { UserX } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { LineChart } from '../components/LineChart'
import { useData } from '../context/DataContext'
import { computeBadges } from '../lib/badges'
import { decimal, fmtDay } from '../lib/format'
import { matchWinner, type Match } from '../lib/types'
import { Avatar, Card, DateTile, EmptyState, ListRow, PageHeader, Section, Stat } from '../ui'
import {
  chemistry,
  groupScore,
  nameMap,
  newestFirst,
  pairName,
  plural,
  positions,
  rankedPlayers,
  recordText,
} from './ranking/stats'
import { BadgeIcon, BadgeIcons } from './ranking/Badges'
import '../styles/ranking.css'

const RESULT = { win: 'Ganó', loss: 'Perdió', draw: 'Empató' } as const

/** una fila de "Últimos partidos": fecha · "Ganó con X" · "vs A y B" · marcador desde su lado */
function RecentMatch({ match, playerId, names }: { match: Match; playerId: string; names: Record<string, string> }) {
  const inA = match.teamA.includes(playerId)
  const mine = inA ? match.teamA : match.teamB
  const theirs = inA ? match.teamB : match.teamA
  const partner = mine[0] === playerId ? mine[1] : mine[0]
  const w = matchWinner(match.sets)
  const result = RESULT[w === 'draw' ? 'draw' : (w === 'A') === inA ? 'win' : 'loss']
  const score = match.sets.map((s) => (inA ? `${s.a}-${s.b}` : `${s.b}-${s.a}`)).join(' ')
  return (
    <ListRow
      avatar
      leading={<DateTile date={match.date} />}
      title={
        <>
          <span className="sr-only">{`${fmtDay(match.date)}: `}</span>
          {result} con {names[partner] ?? '?'}
        </>
      }
      subtitle={`vs ${pairName(theirs, names)}`}
      trailing={<span className="num">{score}</span>}
    />
  )
}

export function JugadorPage() {
  const { id = '' } = useParams()
  const { players, matches, events, signups, computed, voteSummary } = useData()

  const player = players.find((p) => p.id === id)
  const st = computed.stats[id]
  const names = useMemo(() => nameMap(players), [players])

  // posición y cuántos hay en la tabla ("2º de 6")
  const { rank, total } = useMemo(() => {
    const ranked = rankedPlayers(players, computed.stats)
    return { rank: positions(ranked, computed.stats)[id] ?? null, total: ranked.length }
  }, [players, computed, id])

  const recent = useMemo(
    () =>
      matches
        .filter((m) => m.teamA.includes(id) || m.teamB.includes(id))
        .sort(newestFirst)
        .slice(0, 8),
    [matches, id],
  )

  const nota = useMemo(() => groupScore(voteSummary, id), [voteSummary, id])
  // las insignias se calculan contra todo el grupo (son "el que más", no un récord propio)
  const badges = useMemo(
    // con las fechas del abono, igual que la tabla: si no, "Presente" contaba distinto acá y allá
    () => computeBadges(players, matches, computed.stats, { events, signups })[id] ?? [],
    [players, matches, computed, events, signups, id],
  )

  if (!player || !st) {
    return (
      <main className="page">
        <PageHeader back="/ranking" title="Jugador" />
        <EmptyState icon={UserX} title="No encontramos ese jugador" />
      </main>
    )
  }

  const played = st.matches > 0
  const chem = chemistry(st)
  const games = st.gamesWon + st.gamesLost

  const numbers: { value: ReactNode; label: string }[] = played
    ? [
        { value: st.matches, label: 'Partidos' },
        { value: `${st.wins}-${st.losses}`, label: 'Ganados-Perdidos' },
        ...(st.draws > 0 ? [{ value: st.draws, label: st.draws === 1 ? 'Empate' : 'Empates' }] : []),
        { value: `${st.setsWon}-${st.setsLost}`, label: 'Sets' },
        { value: games > 0 ? `${Math.round((st.gamesWon / games) * 100)}%` : '–', label: 'Games ganados' },
        // racha neutra: el color queda para los puntos
        st.streak > 0
          ? { value: st.streak, label: 'Ganados seguidos' }
          : st.streak < 0
            ? { value: -st.streak, label: 'Perdidos seguidos' }
            : { value: '–', label: 'Racha' },
      ]
    : []
  // la nota sale de los votos de las noches: puede haber aunque no haya partidos cargados
  if (nota !== null) numbers.push({ value: decimal(nota), label: 'Nota del grupo' })

  const trend = st.trend > 0 ? `+${st.trend}` : st.trend < 0 ? `−${-st.trend}` : ''

  const chemRows = [
    { pick: chem.partner, label: 'Mejor compañero' },
    { pick: chem.hardest, label: 'Rival más difícil' },
    { pick: chem.favorite, label: 'Rival favorito' },
  ].filter((r) => r.pick !== null)

  return (
    <main className="page">
      <PageHeader
        back="/ranking"
        title={
          <>
            {player.name}
            <BadgeIcons badges={badges} size={14} />
          </>
        }
        subtitle={[played && st.calibrating && 'Calibrando', !player.active && 'Inactivo']
          .filter(Boolean)
          .join(' · ')}
      />

      {/* una cifra que manda: los puntos (el nombre ya está arriba) */}
      <Card hero>
        <div className="stack stack--sm">
          <span className="t-label">Puntos</span>
          <span className="t-display num">{st.points}</span>
          <p className="t-footnote">
            {/* inactivo con partidos: fuera de la tabla, sin puesto */}
            {rank ? `${rank}º de ${total}` : played ? plural(st.matches, 'partido', 'partidos') : 'Sin partidos'}
            {trend && ` · ${trend} en el último partido`}
          </p>
        </div>
      </Card>

      <Section title="Evolución">
        <Card>
          <LineChart history={st.history} />
        </Card>
      </Section>

      {numbers.length > 0 && (
        <Section title="Números">
          <Card>
            <div className="stat-row rank-stats">
              {numbers.map((n) => (
                <Stat key={n.label} value={n.value} label={n.label} />
              ))}
            </div>
          </Card>
        </Section>
      )}

      {badges.length > 0 && (
        <Section title="Insignias">
          <Card flush>
            <div className="list rank-badge-list">
              {badges.map((b) => (
                <ListRow
                  key={b.key}
                  leading={
                    <span className="rank-badge-icon">
                      <BadgeIcon badge={b.key} size={18} />
                    </span>
                  }
                  title={b.title}
                  subtitle={b.detail}
                />
              ))}
            </div>
          </Card>
        </Section>
      )}

      {chemRows.length > 0 && (
        <Section title="Química">
          <Card flush>
            <div className="list">
              {chemRows.map(({ pick, label }) =>
                pick ? (
                  <ListRow
                    key={label}
                    avatar
                    to={`/jugador/${pick.id}`}
                    leading={<Avatar id={pick.id} name={names[pick.id] ?? '?'} />}
                    title={names[pick.id] ?? '?'}
                    subtitle={label}
                    trailing={<span className="num t-strong">{recordText(pick.rec)}</span>}
                  />
                ) : null,
              )}
            </div>
          </Card>
        </Section>
      )}

      {recent.length > 0 && (
        <Section title="Últimos partidos">
          <Card flush>
            <div className="list">
              {recent.map((m) => (
                <RecentMatch key={m.id} match={m} playerId={player.id} names={names} />
              ))}
            </div>
          </Card>
        </Section>
      )}
    </main>
  )
}
