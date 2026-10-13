import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../../context/DataContext'
import { fmtDay, fmtMonth } from '../../lib/format'
import type { Match } from '../../lib/types'
import { Button, Card, DateTile, EmptyState, Option, Options, ScoreBoard, Section, Sheet } from '../../ui'
import { TeamLabel } from './bits'
import { byMonth, nameMap, newestFirst, pairName, plural } from './stats'
import { useDeleteMatch } from './useDeleteMatch'

// Vista "Partidos" del ranking: todos los partidos, del más nuevo al más viejo.
// Una tarjeta por mes, una fila por partido (tocarla abre Editar / Borrar).
// "Cargar partido" vive en el encabezado (+).

function MatchItem({ match, names, onMenu }: { match: Match; names: Record<string, string>; onMenu: () => void }) {
  const a = pairName(match.teamA, names)
  const b = pairName(match.teamB, names)
  // el marcador dicho entero: el DateTile y las celdas son solo visuales
  const score = match.sets.map((s) => `${s.a}-${s.b}`).join(' ')
  return (
    <button
      type="button"
      className="list-row list-row--tap list-row--avatar rank-match"
      aria-label={`Partido del ${fmtDay(match.date)}: ${a} vs ${b}, ${score}${match.notes ? `. ${match.notes}` : ''}`}
      onClick={onMenu}
    >
      <DateTile date={match.date} />
      <span className="rank-match__body">
        <ScoreBoard
          sets={match.sets}
          teamA={<TeamLabel side="a">{a}</TeamLabel>}
          teamB={<TeamLabel side="b">{b}</TeamLabel>}
        />
        {match.notes && <span className="t-footnote truncate">{match.notes}</span>}
      </span>
    </button>
  )
}

export function MatchHistory() {
  const { matches, players } = useData()
  const navigate = useNavigate()
  const { remove, busy } = useDeleteMatch()
  const [menu, setMenu] = useState<Match | null>(null)
  const [confirming, setConfirming] = useState(false)

  const names = useMemo(() => nameMap(players), [players])
  const groups = useMemo(() => byMonth([...matches].sort(newestFirst)), [matches])

  const close = () => {
    setMenu(null)
    setConfirming(false)
  }

  const onDelete = async () => {
    if (menu && (await remove(menu))) close()
  }

  return (
    <>
      {groups.length === 0 ? (
        <EmptyState
          title="Todavía no hay partidos"
          action={
            <Button variant="primary" onClick={() => navigate('/partido/nuevo')}>
              Cargar partido
            </Button>
          }
        />
      ) : (
        groups.map((g) => (
          <Section
            key={g.month}
            title={fmtMonth(g.month)}
            action={<span className="t-footnote">{plural(g.matches.length, 'partido', 'partidos')}</span>}
          >
            <Card flush>
              <div className="list">
                {g.matches.map((m) => (
                  <MatchItem key={m.id} match={m} names={names} onMenu={() => setMenu(m)} />
                ))}
              </div>
            </Card>
          </Section>
        ))
      )}

      {menu && (
        <Sheet
          open
          onClose={close}
          title={confirming ? '¿Borrar este partido?' : `Partido del ${fmtDay(menu.date)}`}
        >
          {confirming ? (
            <>
              <p className="t-subhead">
                {pairName(menu.teamA, names)} vs {pairName(menu.teamB, names)}. Los puntos se recalculan.
              </p>
              <div className="stack stack--sm">
                <Button variant="danger" block loading={busy} onClick={onDelete}>
                  Borrar
                </Button>
                <Button variant="tertiary" block onClick={() => setConfirming(false)}>
                  Cancelar
                </Button>
              </div>
            </>
          ) : (
            <Options>
              <Option title="Editar" onClick={() => navigate(`/partido/${menu.id}`)} />
              <Option title="Borrar" danger onClick={() => setConfirming(true)} />
            </Options>
          )}
        </Sheet>
      )}
    </>
  )
}
