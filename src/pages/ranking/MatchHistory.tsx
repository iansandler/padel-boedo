import { MoreHorizontal, Pencil, Plus, Shuffle, Trash2, Trophy } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../../context/DataContext'
import { fmtDay, fmtMonth } from '../../lib/format'
import type { Match } from '../../lib/types'
import { Button, Card, EmptyState, IconButton, Option, ScoreBoard, Section, Sheet } from '../../ui'
import { TeamLabel } from './bits'
import { byMonth, nameMap, newestFirst, pairName, plural } from './stats'
import { useDeleteMatch } from './useDeleteMatch'

// Vista "Partidos" del ranking: todos los partidos, del más nuevo al más viejo.

function MatchCard({ match, names, onMenu }: { match: Match; names: Record<string, string>; onMenu: () => void }) {
  return (
    <Card className="rank-match">
      <ScoreBoard
        sets={match.sets}
        teamA={<TeamLabel side="a">{pairName(match.teamA, names)}</TeamLabel>}
        teamB={<TeamLabel side="b">{pairName(match.teamB, names)}</TeamLabel>}
      />
      <div className="rank-match__foot">
        <span className="t-footnote grow truncate">
          {fmtDay(match.date)}
          {match.notes ? ` · ${match.notes}` : ''}
        </span>
        <IconButton icon={MoreHorizontal} label="Opciones del partido" onClick={onMenu} />
      </div>
    </Card>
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
      <div className="row">
        <Button variant="primary" icon={Plus} className="grow" onClick={() => navigate('/partido/nuevo')}>
          Cargar partido
        </Button>
        <Button variant="tertiary" icon={Shuffle} onClick={() => navigate('/armar')}>
          Armar parejas
        </Button>
      </div>

      {groups.length === 0 ? (
        <EmptyState icon={Trophy} title="Todavía no hay partidos" />
      ) : (
        groups.map((g) => (
          <Section
            key={g.month}
            title={fmtMonth(g.month)}
            action={<span className="t-footnote">{plural(g.matches.length, 'partido', 'partidos')}</span>}
          >
            <div className="stack stack--sm">
              {g.matches.map((m) => (
                <MatchCard key={m.id} match={m} names={names} onMenu={() => setMenu(m)} />
              ))}
            </div>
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
                <Button variant="danger" icon={Trash2} block loading={busy} onClick={onDelete}>
                  Borrar
                </Button>
                <Button variant="tertiary" block onClick={() => setConfirming(false)}>
                  Cancelar
                </Button>
              </div>
            </>
          ) : (
            <div className="stack stack--sm">
              <Option icon={Pencil} title="Editar" onClick={() => navigate(`/partido/${menu.id}`)} />
              <Option icon={Trash2} title="Borrar" danger onClick={() => setConfirming(true)} />
            </div>
          )}
        </Sheet>
      )}
    </>
  )
}
