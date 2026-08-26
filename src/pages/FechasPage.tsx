import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { MatchOptionCard } from '../components/MatchOptionCard'
import { useData } from '../context/DataContext'
import { suggestFor4 } from '../lib/matchmaker'
import { computeLineup, dayTierLabel, mondayOf, type PriorityScore } from '../lib/priority'
import { winProbability } from '../lib/ratings'
import { monthOf, type PadelEvent, type Pair } from '../lib/types'

function fmtFecha(d: string): string {
  return new Date(d + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'short' })
}

function todayIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function FechasPage() {
  const { events, group } = useData()
  const [showPast, setShowPast] = useState(false)

  const hoy = todayIso()
  const upcoming = events
    .filter((e) => e.kind === 'abono' && e.date >= hoy && e.status !== 'cancelada' && e.status !== 'jugada')
    .sort((a, b) => a.date.localeCompare(b.date))
  const past = events
    .filter((e) => e.kind === 'abono' && (e.date < hoy || e.status === 'jugada' || e.status === 'cancelada'))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 8)

  return (
    <main>
      <div className="row spread">
        <h1 style={{ margin: '4px 0' }}>Fechas</h1>
        <Link to="/prioridad" className="tiny">
          Las reglas
        </Link>
      </div>

      {group?.abonoWeekday == null && (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            🎾 Configurá el día del abono en <Link to="/ajustes">Ajustes</Link> y las fechas se crean solas.
          </p>
        </div>
      )}

      {upcoming.map((e) => (
        <EventCard key={e.id} event={e} />
      ))}
      {upcoming.length === 0 && group?.abonoWeekday != null && (
        <p className="muted">Sin fechas próximas — se crean solas al abrir la app.</p>
      )}

      {past.length > 0 && (
        <>
          <h2 onClick={() => setShowPast(!showPast)} style={{ cursor: 'pointer' }}>
            Fechas pasadas {showPast ? '▾' : '▸'}
          </h2>
          {showPast && past.map((e) => <EventCard key={e.id} event={e} past />)}
        </>
      )}
    </main>
  )
}

// ---------------------------------------------------------------------------

function EventCard({ event, past }: { event: PadelEvent; past?: boolean }) {
  const data = useData()
  const navigate = useNavigate()
  const { players, signups, events, abonoMonths, ledger, computed, myPlayerId, group, voteSummary } = data
  const isAdmin = group?.role === 'admin'
  const [votesOpen, setVotesOpen] = useState(false)
  const [myVotes, setMyVotes] = useState<Record<string, number>>({})
  const [expanded, setExpanded] = useState<string | null>(null)
  const [finalizing, setFinalizing] = useState(false)
  const [played, setPlayed] = useState<string[]>([])
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [choosingPairs, setChoosingPairs] = useState(false)

  const names = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p.name])), [players])
  const activePlayers = players.filter((p) => p.active)

  const eventSignups = signups.filter((s) => s.eventId === event.id)
  const anotadoIds = eventSignups.filter((s) => s.status === 'anotado').map((s) => s.playerId)
  const abonoMonth = abonoMonths.find((m) => m.month === monthOf(event.date))
  const monthPairs = abonoMonth?.pairs ?? []

  // regla del lunes: la inscripción abre el lunes de la semana del evento
  const monday = mondayOf(event.date)
  const inscripcionAbierta = todayIso() >= monday

  const rankingPoints = useMemo(
    () => Object.fromEntries(players.map((p) => [p.id, computed.stats[p.id]?.points ?? 1000])),
    [players, computed],
  )

  const { scores, lineup } = useMemo(() => {
    const history = events
      .filter((e) => e.id !== event.id)
      .map((e) => ({ event: e, signups: signups.filter((s) => s.eventId === e.id) }))
    return computeLineup({
      target: event,
      candidateIds: anotadoIds,
      targetSignups: eventSignups,
      history,
      abonoMemberIds: abonoMonth?.memberIds ?? [],
      rankingPoints,
      monthPairs,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, signups, ledger, abonoMonth, event, rankingPoints, anotadoIds.join(','), eventSignups.length])

  const jugaron = eventSignups.filter((s) => s.status === 'jugo').map((s) => s.playerId)
  const meAnote = myPlayerId !== null && anotadoIds.includes(myPlayerId)

  const startFinalize = () => {
    setPlayed(event.status === 'jugada' ? jugaron : lineup.cupo)
    setFinalizing(true)
  }

  const confirmFinalize = async () => {
    const noShows = lineup.cupo.filter((id) => !played.includes(id))
    await data.finalizeNight(event, played, noShows)
    setFinalizing(false)
  }

  const togglePlayed = (id: string) =>
    setPlayed((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  // pronóstico de las parejas fijadas
  const pronostico = useMemo(() => {
    if (event.pairs.length !== 2) return null
    const [a, b] = event.pairs
    const get = (id: string) => computed.ratings[id] ?? { mu: 25, sigma: 25 / 3 }
    return winProbability(a.map(get), b.map(get))
  }, [event.pairs, computed])

  const scoreRow = (pid: string, pos: number | null) => {
    const s: PriorityScore | undefined = scores[pid]
    return (
      <div key={pid}>
        <div className="row spread" style={{ padding: '5px 0' }}>
          <span style={{ fontWeight: 650 }}>
            {pos !== null && <span className="tiny" style={{ marginRight: 8 }}>{pos}.</span>}
            {names[pid] ?? '?'}
            {pid === myPlayerId && <span className="tiny"> (vos)</span>}
            {s?.tierAbonado === 1 && (
              <span className="badge" style={{ marginLeft: 6 }}>
                invitado
              </span>
            )}
          </span>
          <span className="row" style={{ gap: 8 }}>
            <button className="small ghost" onClick={() => setExpanded(expanded === pid ? null : pid)}>
              {s ? `${dayTierLabel(s.dayTier)} · jugó ${s.playedThisMonth}` : ''}
              {s && s.cancelPenalty > 0 ? ' · ⚠️' : ''} {expanded === pid ? '▾' : '▸'}
            </button>
            {event.status === 'abierta' && pid === myPlayerId && (
              <button className="small ghost" aria-label="Bajarme" onClick={() => data.signDown(event.id, pid)}>
                ✕
              </button>
            )}
          </span>
        </div>
        {expanded === pid && s && (
          <div className="tiny" style={{ padding: '0 0 8px 16px' }}>
            {s.breakdown.map((b, i) => (
              <div key={i}>
                <b>{b.label}</b> — {b.detail}
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  // opciones de parejas para el cupo completo (las 3 particiones, mejor primero)
  const pairOptions = useMemo(() => {
    if (lineup.cupo.length !== 4) return []
    return suggestFor4(lineup.cupo, computed.ratings, computed.pairCounts)
  }, [lineup.cupo, computed])

  // en modo parejas fijas, la partición que respeta las parejas del mes
  const fixedPartition = useMemo(() => {
    if (lineup.pairsIn.length !== 2) return null
    return lineup.pairsIn as [Pair, Pair]
  }, [lineup.pairsIn])

  return (
    <div className="card">
      <div className="row spread">
        <span style={{ fontWeight: 700, textTransform: 'capitalize' }}>{fmtFecha(event.date)}</span>
        <span className="row" style={{ gap: 6 }}>
          {monthPairs.length > 0 && <span className="badge">mes de parejas fijas</span>}
          {event.status === 'jugada' && <span className="badge cal">jugada</span>}
          {event.status === 'cancelada' && <span className="badge" style={{ color: 'var(--red)' }}>cancelada</span>}
        </span>
      </div>

      {event.status !== 'jugada' && event.status !== 'cancelada' && (
        <>
          {!inscripcionAbierta ? (
            <p className="muted" style={{ margin: '10px 0 4px' }}>
              🔒 La inscripción abre el <b>lunes {new Date(monday + 'T12:00:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })}</b>.
            </p>
          ) : (
            <>
              {/* me anoto / me bajo — cada uno se anota a sí mismo, únicamente */}
              {!past && myPlayerId && (
                <div style={{ marginTop: 10 }}>
                  {meAnote ? (
                    <button className="small" onClick={() => data.signDown(event.id, myPlayerId)}>
                      Me bajo 👋
                    </button>
                  ) : (
                    <button className="primary" style={{ width: '100%' }} onClick={() => data.signUp(event.id, myPlayerId)}>
                      🎾 Me anoto
                    </button>
                  )}
                </div>
              )}

              {anotadoIds.length > 0 && (
                <>
                  <div className="tiny" style={{ margin: '12px 0 2px', fontWeight: 700, color: 'var(--accent)' }}>
                    CUPO ({Math.min(lineup.cupo.length, event.cupos)}/{event.cupos})
                  </div>
                  {lineup.cupo.map((pid, i) => scoreRow(pid, i + 1))}
                  {lineup.espera.length > 0 && (
                    <>
                      <div className="tiny" style={{ margin: '10px 0 2px', fontWeight: 700 }}>
                        EN ESPERA
                      </div>
                      {lineup.espera.map((pid, i) => scoreRow(pid, event.cupos + i + 1))}
                    </>
                  )}
                </>
              )}

              {/* parejas del jueves + pronóstico */}
              {lineup.cupo.length === 4 && (
                <div style={{ marginTop: 12 }}>
                  {event.pairs.length === 2 && !choosingPairs ? (
                    <>
                      <div className="tiny" style={{ fontWeight: 700, marginBottom: 4 }}>
                        PAREJAS DEL JUEVES {pronostico !== null && '· PRONÓSTICO'}
                      </div>
                      <div className="row spread">
                        <span className="team">
                          <span className="dot dot-a" style={{ marginRight: 6 }} />
                          {event.pairs[0].map((id) => names[id] ?? '?').join(' + ')}
                        </span>
                        {pronostico !== null && <span className="pct">{Math.round(pronostico * 100)}%</span>}
                      </div>
                      <div className="row spread" style={{ marginTop: 4 }}>
                        <span className="team">
                          <span className="dot dot-b" style={{ marginRight: 6 }} />
                          {event.pairs[1].map((id) => names[id] ?? '?').join(' + ')}
                        </span>
                        {pronostico !== null && <span className="pct">{Math.round((1 - pronostico) * 100)}%</span>}
                      </div>
                      <button className="ghost small" style={{ marginTop: 6 }} onClick={() => setChoosingPairs(true)}>
                        Cambiar parejas
                      </button>
                    </>
                  ) : (
                    <>
                      <button className="small" onClick={() => setChoosingPairs(!choosingPairs)}>
                        {choosingPairs ? 'Cerrar' : '👥 Definir parejas del jueves'}
                      </button>
                      {choosingPairs && (
                        <div style={{ marginTop: 8 }}>
                          {fixedPartition && (
                            <button
                              className="small primary"
                              style={{ marginBottom: 6 }}
                              onClick={async () => {
                                await data.saveEvent({ ...event, pairs: fixedPartition })
                                setChoosingPairs(false)
                              }}
                            >
                              📌 Usar las parejas fijas del mes
                            </button>
                          )}
                          {pairOptions.map((opt, i) => (
                            <div
                              key={i}
                              onClick={async () => {
                                await data.saveEvent({ ...event, pairs: [opt.teamA, opt.teamB] })
                                setChoosingPairs(false)
                              }}
                              style={{ cursor: 'pointer' }}
                            >
                              <MatchOptionCard
                                option={opt}
                                names={names}
                                highlight={i === 0}
                                title={`Opción ${i + 1} · tap para elegir`}
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                {anotadoIds.length > 0 && (
                  <button className="small primary" onClick={startFinalize}>
                    Cerrar la noche
                  </button>
                )}
                {/* cancelar la fecha: solo el admin */}
                {isAdmin &&
                  (confirmCancel ? (
                    <>
                      <button className="small danger" onClick={() => data.saveEvent({ ...event, status: 'cancelada' })}>
                        Sí, cancelar fecha
                      </button>
                      <button className="small ghost" onClick={() => setConfirmCancel(false)}>
                        No
                      </button>
                    </>
                  ) : (
                    <button className="small ghost" onClick={() => setConfirmCancel(true)}>
                      Cancelar fecha
                    </button>
                  ))}
              </div>
            </>
          )}
        </>
      )}

      {event.status === 'jugada' && (
        <>
          <p className="muted" style={{ margin: '8px 0' }}>
            Jugaron: <b>{jugaron.map((id) => names[id] ?? '?').join(', ') || '—'}</b>
            {eventSignups.some((s) => s.status === 'no_show') && (
              <span className="tiny" style={{ color: 'var(--red)' }}>
                {' '}
                · no se presentó:{' '}
                {eventSignups
                  .filter((s) => s.status === 'no_show')
                  .map((s) => names[s.playerId] ?? '?')
                  .join(', ')}
              </span>
            )}
          </p>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {jugaron.length === 4 && (
              <button className="small primary" onClick={() => navigate(`/partidos?event=${event.id}`)}>
                🎾 Cargar resultado
              </button>
            )}
            <button
              className="small"
              onClick={async () => {
                if (!votesOpen) {
                  const mv = await data.myNightVotes(event.id)
                  setMyVotes(Object.fromEntries(mv.map((v) => [v.playerId, v.score])))
                }
                setVotesOpen(!votesOpen)
              }}
            >
              ⭐ Notas {votesOpen ? '▾' : '▸'}
            </button>
            <button className="small ghost" onClick={startFinalize}>
              Corregir la noche
            </button>
          </div>

          {/* figura de la noche (promedio anónimo) */}
          {(() => {
            const evVotes = voteSummary.filter((v) => v.eventId === event.id)
            if (evVotes.length === 0) return null
            const figura = evVotes.reduce((a, b) => (b.avg > a.avg ? b : a))
            return (
              <p className="tiny" style={{ margin: '8px 0 0' }}>
                ⭐ Figura de la noche: <b style={{ color: 'var(--ink)' }}>{names[figura.playerId] ?? '?'}</b> (
                {figura.avg.toFixed(1)}, {figura.votes} voto{figura.votes === 1 ? '' : 's'})
              </p>
            )
          })()}

          {votesOpen && (
            <div style={{ marginTop: 10, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
              <p className="tiny" style={{ marginTop: 0 }}>
                ¿Cómo jugó cada uno? (1 a 10). <b>Anónimo</b> — no afecta ranking ni cupos, es pura estadística.
              </p>
              {jugaron
                .filter((pid) => pid !== myPlayerId)
                .map((pid) => (
                  <div className="row spread" key={pid} style={{ padding: '4px 0' }}>
                    <span style={{ fontWeight: 650 }}>{names[pid] ?? '?'}</span>
                    <select
                      value={myVotes[pid] ?? ''}
                      style={{ maxWidth: 110 }}
                      onChange={async (e) => {
                        const score = Number(e.target.value)
                        if (!score) return
                        await data.castNightVote(event.id, pid, score)
                        setMyVotes((prev) => ({ ...prev, [pid]: score }))
                      }}
                    >
                      <option value="">Nota…</option>
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              <p className="tiny" style={{ marginBottom: 0 }}>
                El promedio del grupo se actualiza al recargar la app.
              </p>
            </div>
          )}
        </>
      )}

      {finalizing && (
        <div style={{ marginTop: 10, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
          <div className="tiny" style={{ marginBottom: 5 }}>
            ¿Quiénes jugaron finalmente? (los del cupo que no jugaron quedan como "no se presentó")
          </div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
            {activePlayers.map((p) => (
              <button
                key={p.id}
                className={`small${played.includes(p.id) ? ' primary' : ''}`}
                onClick={() => togglePlayed(p.id)}
              >
                {p.name}
              </button>
            ))}
          </div>
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <button className="small primary" disabled={played.length === 0} onClick={confirmFinalize}>
              Confirmar ({played.length} jugaron)
            </button>
            <button className="small ghost" onClick={() => setFinalizing(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
