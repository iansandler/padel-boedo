import { UserX } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { LineChart } from '../components/LineChart'
import { useData } from '../context/DataContext'
import { decimal, fmtDay } from '../lib/format'
import { matchWinner, type Match } from '../lib/types'
import { Avatar, Card, EmptyState, ListRow, PageHeader, Pill, Section, Stat } from '../ui'
import {
  chemistry,
  groupScore,
  nameMap,
  newestFirst,
  pairName,
  positions,
  rankedPlayers,
  recordText,
  winPct,
} from './ranking/stats'
import '../styles/ranking.css'

const RESULT = {
  win: { label: 'Victoria', tone: 'positive' },
  loss: { label: 'Derrota', tone: 'negative' },
  draw: { label: 'Empate', tone: 'neutral' },
} as const

function RecentMatch({ match, playerId, names }: { match: Match; playerId: string; names: Record<string, string> }) {
  const inA = match.teamA.includes(playerId)
  const mine = inA ? match.teamA : match.teamB
  const theirs = inA ? match.teamB : match.teamA
  const partner = mine[0] === playerId ? mine[1] : mine[0]
  const w = matchWinner(match.sets)
  const result = RESULT[w === 'draw' ? 'draw' : (w === 'A') === inA ? 'win' : 'loss']
  return (
    <Card className="rank-recent">
      <div className="row spread">
        <span className="row row--sm">
          <Pill tone={result.tone}>{result.label}</Pill>
          <span className="t-footnote">{fmtDay(match.date)}</span>
        </span>
        <span className="row row--sm">
          {match.sets.map((s, i) => (
            <Pill key={i}>
              <span className="num">{inA ? `${s.a}-${s.b}` : `${s.b}-${s.a}`}</span>
            </Pill>
          ))}
        </span>
      </div>
      <p className="t-subhead">
        con <span className="t-strong">{names[partner] ?? '?'}</span> vs {pairName(theirs, names)}
      </p>
    </Card>
  )
}

export function JugadorPage() {
  const { id = '' } = useParams()
  const { players, matches, computed, voteSummary, myPlayerId } = useData()

  const player = players.find((p) => p.id === id)
  const st = computed.stats[id]
  const names = useMemo(() => nameMap(players), [players])

  const rank = useMemo(
    () => positions(rankedPlayers(players, computed.stats), computed.stats)[id] ?? null,
    [players, computed, id],
  )

  const recent = useMemo(
    () =>
      matches
        .filter((m) => m.teamA.includes(id) || m.teamB.includes(id))
        .sort(newestFirst)
        .slice(0, 8),
    [matches, id],
  )

  const nota = useMemo(() => groupScore(voteSummary, id), [voteSummary, id])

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

  const numbers: { value: ReactNode; label: string; tone?: 'positive' | 'negative' }[] = played
    ? [
        { value: st.matches, label: 'Partidos' },
        { value: `${st.wins}-${st.losses}`, label: 'Ganados-Perdidos' },
        ...(st.draws > 0 ? [{ value: st.draws, label: st.draws === 1 ? 'Empate' : 'Empates' }] : []),
        { value: `${st.setsWon}-${st.setsLost}`, label: 'Sets' },
        { value: games > 0 ? `${Math.round((st.gamesWon / games) * 100)}%` : '–', label: 'Games ganados' },
        st.streak > 0
          ? { value: st.streak, label: 'Ganados seguidos', tone: 'positive' as const }
          : st.streak < 0
            ? { value: -st.streak, label: 'Perdidos seguidos', tone: 'negative' as const }
            : { value: '–', label: 'Racha' },
      ]
    : []
  // la nota sale de los votos de las noches: puede haber aunque no haya partidos cargados
  if (nota !== null) numbers.push({ value: decimal(nota), label: 'Nota del grupo' })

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
          <span className="rank-name">
            <span className="truncate">{player.name}</span>
            {played && st.calibrating && <Pill tone="warning">provisorio</Pill>}
            {!player.active && <Pill>inactivo</Pill>}
          </span>
        }
      />

      <Card hero>
        <div className="row">
          <Avatar id={player.id} name={player.name} size={56} me={player.id === myPlayerId} />
          <div className="stat-row grow">
            <Stat value={st.points} label="Puntos" />
            <Stat value={rank ? `#${rank}` : '–'} label="Posición" />
            <Stat value={played ? `${winPct(st)}%` : '–'} label="Ganados" />
          </div>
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
                <Stat key={n.label} value={n.value} label={n.label} tone={n.tone} />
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
          <div className="stack stack--sm">
            {recent.map((m) => (
              <RecentMatch key={m.id} match={m} playerId={player.id} names={names} />
            ))}
          </div>
        </Section>
      )}
    </main>
  )
}
