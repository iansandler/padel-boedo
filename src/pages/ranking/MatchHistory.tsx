import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../../context/DataContext'
import { analyzeMatches, type Analysis, type MatchInsight } from '../../lib/analysis'
import { fmtDay, fmtMonth } from '../../lib/format'
import { isThursdayEvent } from '../../lib/night'
import { effectiveDate, type Match } from '../../lib/types'
import { Button, Card, DateTile, EmptyState, Option, Options, ScoreBoard, Section, Sheet } from '../../ui'
import { TeamLabel } from './bits'
import { byMonth, nameMap, newestFirst, pairName, plural, recordText } from './stats'
import { useDeleteMatch } from './useDeleteMatch'

// Vista "Partidos" del ranking: arriba un análisis corto (lo que se sabe sin
// estadísticas de adentro del partido: el pronóstico previo y las parejas) y
// después todos los partidos, del más nuevo al más viejo. Una tarjeta por
// mes, una fila por partido (tocarla abre Editar / Borrar).
// "Cargar partido" vive en el encabezado (+).

/** qué decía el pronóstico de los que ganaron (nada en un empate) */
function forecastLine(i: MatchInsight | undefined): string | null {
  if (!i || i.pWinner === null) return null
  const pct = Math.round(i.pWinner * 100)
  if (i.favoriteWon === null) return 'Pronóstico parejo'
  if (i.favoriteWon) return `Pronóstico ${pct}% · ganó el favorito`
  if (i.upset) return `Sorpresa: ganaron con ${pct}%`
  return `Pronóstico ${pct}% · ganaron sin ser favoritos`
}

function MatchItem({
  match,
  names,
  insight,
  onMenu,
}: {
  match: Match
  names: Record<string, string>
  insight: MatchInsight | undefined
  onMenu: () => void
}) {
  const a = pairName(match.teamA, names)
  const b = pairName(match.teamB, names)
  // el marcador dicho entero: el DateTile y las celdas son solo visuales
  const score = match.sets.map((s) => `${s.a}-${s.b}`).join(' ')
  const forecast = forecastLine(insight)
  const said = [`Partido del ${fmtDay(match.date)}: ${a} vs ${b}, ${score}`, forecast, match.notes]
  return (
    <button
      type="button"
      className="list-row list-row--tap list-row--avatar rank-match"
      aria-label={said.filter(Boolean).join('. ')}
      onClick={onMenu}
    >
      <DateTile date={match.date} />
      <span className="rank-match__body">
        <ScoreBoard
          sets={match.sets}
          teamA={<TeamLabel side="a">{a}</TeamLabel>}
          teamB={<TeamLabel side="b">{b}</TeamLabel>}
        />
        {forecast && <span className="t-footnote truncate">{forecast}</span>}
        {match.notes && <span className="t-footnote truncate">{match.notes}</span>}
      </span>
    </button>
  )
}

/** filas rótulo / dato, solo las que tienen algo para decir; sin color ni íconos */
function AnalysisCard({ analysis, names }: { analysis: Analysis; names: Record<string, string> }) {
  const { favorite, bestPairs, classic, biggestUpset } = analysis
  const rows: { label: string; value: ReactNode }[] = []

  if (favorite.decided > 0)
    rows.push({
      label: 'Ganó el favorito',
      value: <span className="num">{`${favorite.won} de ${favorite.decided}`}</span>,
    })

  if (bestPairs.length > 0)
    rows.push({
      label: bestPairs.length === 1 ? 'Mejor dupla' : 'Mejores duplas',
      value: bestPairs.map((p) => (
        <span key={p.pair.join('|')} className="rank-facts__line">
          {pairName(p.pair, names)} <span className="num">{recordText(p)}</span>
        </span>
      )),
    })

  if (classic)
    rows.push({
      label: 'Clásico',
      value: (
        <>
          <span className="rank-facts__line">
            {pairName(classic.a, names)} vs {pairName(classic.b, names)}
          </span>
          {/* el récord se lee desde la primera pareja (la que más ganó) */}
          <span className="rank-facts__sub num">
            Se jugó {plural(classic.matches, 'vez', 'veces')} · {recordText(classic)}
          </span>
        </>
      ),
    })

  if (biggestUpset)
    rows.push({
      label: 'Mayor sorpresa',
      value: (
        <>
          <span className="rank-facts__line">{pairName(biggestUpset.winners, names)}</span>
          <span className="rank-facts__sub num">
            Ganaron con {Math.round(biggestUpset.pWinner * 100)}% · {fmtDay(biggestUpset.date)}
          </span>
        </>
      ),
    })

  if (rows.length === 0) return null
  return (
    <Section title="Análisis">
      <Card flush>
        <dl className="rank-facts">
          {rows.map((r) => (
            <div key={r.label} className="rank-facts__row">
              <dt>{r.label}</dt>
              <dd>{r.value}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </Section>
  )
}

export function MatchHistory() {
  const { matches, players, computed, events } = useData()
  // la fecha del Registro de un partido (para corregir quién jugó, quedó afuera o cedió)
  const nightOf = (m: Match) =>
    events.find((e) => e.id === m.eventId) ??
    events.find((e) => isThursdayEvent(e) && effectiveDate(e) === m.date)
  const navigate = useNavigate()
  const { remove, busy } = useDeleteMatch()
  const [menu, setMenu] = useState<Match | null>(null)
  const [confirming, setConfirming] = useState(false)

  const names = useMemo(() => nameMap(players), [players])
  const groups = useMemo(() => byMonth([...matches].sort(newestFirst)), [matches])
  // el pronóstico de cada partido sale de la misma historia del ranking (computed.stats)
  const analysis = useMemo(() => analyzeMatches(players, matches, computed.stats), [players, matches, computed])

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
        <>
          <AnalysisCard analysis={analysis} names={names} />
          {groups.map((g) => (
            <Section
              key={g.month}
              title={fmtMonth(g.month)}
              action={<span className="t-footnote">{plural(g.matches.length, 'partido', 'partidos')}</span>}
            >
              <Card flush>
                <div className="list">
                  {g.matches.map((m) => (
                    <MatchItem
                      key={m.id}
                      match={m}
                      names={names}
                      insight={analysis.byMatch[m.id]}
                      onMenu={() => setMenu(m)}
                    />
                  ))}
                </div>
              </Card>
            </Section>
          ))}
        </>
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
              {nightOf(menu) && (
                <Option
                  title="Ver la fecha"
                  subtitle="Quién jugó, quedó afuera o cedió"
                  onClick={() => navigate(`/fecha/${nightOf(menu)?.date}`)}
                />
              )}
              <Option title="Editar" onClick={() => navigate(`/partido/${menu.id}`)} />
              <Option title="Borrar" danger onClick={() => setConfirming(true)} />
            </Options>
          )}
        </Sheet>
      )}
    </>
  )
}
