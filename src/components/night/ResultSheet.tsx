import { useRef, useState } from 'react'
import { useData, type NightCloseOptions } from '../../context/DataContext'
import { joinNames, money } from '../../lib/format'
import { suggestFor4 } from '../../lib/matchmaker'
import { defaultMarks, playedFromMarks, type NightMark } from '../../lib/night'
import { computeAll } from '../../lib/ratings'
import { completeSets, emptySets, scoreProblem, scoreWarning, winnerOf, type SetDraft } from '../../lib/score'
import { resultMessage, shareText } from '../../lib/share'
import { newId, type Match } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { Avatar, Button, Chip, EmptyAvatar, Field, ScoreBoard, ScoreInput, Sheet, Switch, useToast } from '../../ui'
import '../../styles/night-sheets.css'
import { GuestPayments, MarkRow, NewPlayerChip, useGuestPayments } from './MarksSheet'
import { type NightInfo } from './useNight'

// Resultado del jueves en UNA pantalla: parejas (precargadas), marcador con
// teclado propio, ¿otra cancha?, quién cedió/faltó/avisó. Guardar = guarda el
// partido y cierra la noche. Con los 4 lugares llenos las parejas no van dos
// veces: ya están (con su punto) en la grilla del marcador.

type Slots = [string | null, string | null, string | null, string | null]
type Delta = { id: string; name: string; delta: number; points: number }

// qué pasó con los que estaban adentro y no jugaron ("Avisó" = avisó por
// WhatsApp y nunca tocó la app: se guarda como la baja que hubiera hecho)
const ABSENT_OPTIONS: NightMark[] = ['cedio', 'aviso_antes', 'aviso_dia', 'no_show', 'nada']

function initialSlots(night: NightInfo, match: Match | undefined, ratings: ReturnType<typeof useData>['computed']): Slots {
  if (match) return [match.teamA[0], match.teamA[1], match.teamB[0], match.teamB[1]]
  if (night.pairs) return [night.pairs[0][0], night.pairs[0][1], night.pairs[1][0], night.pairs[1][1]]
  const roster = night.event.status === 'jugada' ? night.played : night.lineup.cupo
  if (roster.length === 4) {
    // la misma sugerencia que "Armar parejas" (con los partidos repetidos)
    const best = suggestFor4(roster, ratings.ratings, ratings.pairCounts, ratings.matchupCounts)[0]
    return [best.teamA[0], best.teamA[1], best.teamB[0], best.teamB[1]]
  }
  return [roster[0] ?? null, roster[1] ?? null, roster[2] ?? null, roster[3] ?? null]
}

export function ResultSheet({
  night,
  open,
  onClose,
  match,
  startOtherCourt = false,
}: {
  night: NightInfo
  open: boolean
  onClose: () => void
  match?: Match
  startOtherCourt?: boolean
}) {
  const data = useData()
  const { show } = useToast()
  const { run, busy } = useAction()
  const { event, names } = night

  const [slots, setSlots] = useState<Slots>(() => initialSlots(night, match, data.computed))
  const [picked, setPicked] = useState<number | null>(null)
  // elegir o cambiar jugadores: abierto de entrada solo si falta alguno
  const [editTeams, setEditTeams] = useState(() => slots.some((s) => !s))
  const teamsRef = useRef<HTMLDivElement>(null)
  const openTeams = () => {
    setEditTeams(true)
    // el botón desaparece: el foco pasa al primer jugador
    requestAnimationFrame(() => teamsRef.current?.querySelector('button')?.focus())
  }
  const [sets, setSets] = useState<SetDraft[]>(() => (match ? match.sets.map((s) => ({ ...s })) : emptySets()))
  const [otherCourt, setOtherCourt] = useState(startOtherCourt || Boolean(event.venue))
  const [venue, setVenue] = useState(event.venue ?? '')
  const [aFavor, setAFavor] = useState(event.turno !== 'perdido')
  const [absent, setAbsent] = useState<Record<string, NightMark>>({})
  // mismo id en cada intento: reintentar o reabrir edita el mismo partido, nunca lo duplica
  const [matchId] = useState(() => match?.id ?? night.matches[0]?.id ?? newId())
  const [createdAt] = useState(() => match?.createdAt ?? night.matches[0]?.createdAt ?? new Date().toISOString())
  const [done, setDone] = useState<{
    match: Match
    deltas: Delta[]
    venue?: string
    paid: { playerId: string; amount: number }[]
  } | null>(null)

  const chosen = slots.filter((x): x is string => x !== null)
  const teamA = [slots[0], slots[1]].filter(Boolean) as string[]
  const teamB = [slots[2], slots[3]].filter(Boolean) as string[]

  // los que estaban adentro y no jugaron: hay que decir qué pasó
  const roster = event.status === 'jugada' ? night.played : night.lineup.cupo
  // (con 8 lugares hay otro partido en la otra cancha: no se pregunta por ellos)
  const absentees = event.cupos === 4 ? roster.filter((id) => !chosen.includes(id)) : []

  // marcas: lo guardado + los 4 que jugaron + qué pasó con los que no
  const marks: Record<string, NightMark> = defaultMarks(event, night.eventSignups, night.lineup.cupo)
  for (const id of absentees) if (absent[id]) marks[id] = absent[id]
  for (const id of chosen) marks[id] = 'jugo'
  const opts: NightCloseOptions | undefined = otherCourt
    ? { venue: venue.trim() || 'Otra cancha', aFavor }
    : event.venue
      ? { venue: null }
      : undefined
  // para la plata, un ausente sin respuesta todavía NO jugó (si no, aparece su
  // "Pagó su noche" y la noche se divide entre 5)
  const pay = useGuestPayments(
    night,
    opts,
    playedFromMarks(marks).filter((id) => !absentees.includes(id)),
  )

  // los abonados primero: los invitados viejos se acumulan
  const others = data.players
    .filter((p) => p.active && !chosen.includes(p.id))
    .sort((a, b) => Number(pay.members.includes(b.id)) - Number(pay.members.includes(a.id)) || a.name.localeCompare(b.name))

  const problem = (() => {
    if (chosen.length < 4) return 'Faltan jugadores'
    if (new Set(chosen).size !== 4) return 'Hay un jugador repetido'
    const sp = scoreProblem(sets)
    if (sp) return sp
    const missing = absentees.find((id) => !absent[id])
    if (missing) return `¿Qué pasó con ${names[missing] ?? '?'}?`
    return null
  })()

  const winner = winnerOf(sets)
  const warning = scoreWarning(sets)

  const tapSlot = (i: number) => {
    if (picked === null) return setPicked(i)
    if (picked === i) return setPicked(null)
    // intercambiar dos jugadores (entre parejas o dentro de una)
    setSlots((prev) => {
      const next = [...prev] as Slots
      ;[next[picked], next[i]] = [next[i], next[picked]]
      return next
    })
    setPicked(null)
  }

  const placeAt = (i: number, pid: string) => {
    setSlots((prev) => {
      const next = [...prev] as Slots
      next[i] = pid
      return next
    })
    setPicked(null)
  }

  const save = () =>
    run(async () => {
      const m: Match = {
        id: matchId,
        date: night.day,
        teamA: [slots[0]!, slots[1]!],
        teamB: [slots[2]!, slots[3]!],
        sets: completeSets(sets),
        notes: otherCourt ? venue.trim() || 'Otra cancha' : match?.notes,
        createdAt,
        eventId: event.id,
      }
      const before = computeAll(data.players, data.matches.filter((x) => x.id !== m.id))
      // (el partido se guarda con el mismo id: si había uno, se reemplaza)
      const after = computeAll(data.players, [...data.matches.filter((x) => x.id !== m.id), m])
      await data.saveNightResult(event, m, marks, opts)
      await pay.register()
      setDone({
        match: m,
        deltas: chosen.map((id) => ({
          id,
          name: names[id] ?? '?',
          delta: after.stats[id].points - before.stats[id].points,
          points: after.stats[id].points,
        })),
        venue: opts?.venue ?? undefined,
        paid: pay.items,
      })
    })

  const close = () => {
    setDone(null)
    onClose()
  }

  // ---------- después de guardar ----------
  if (done) {
    const m = done.match
    // el mensaje lleva nombres, no ids
    const duo = (p: readonly string[]) => p.map((id) => names[id] ?? '?') as [string, string]
    return (
      <Sheet
        open={open}
        onClose={close}
        title="Resultado guardado"
        footer={
          <>
            <Button variant="primary" size="lg" block onClick={close}>
              Listo
            </Button>
            <Button
              variant="subtle"
              onClick={async () => {
                const r = await shareText(
                  resultMessage({
                    day: night.day,
                    slotDate: event.date,
                    teamA: duo(m.teamA),
                    teamB: duo(m.teamB),
                    sets: m.sets,
                    venue: done.venue,
                  }),
                )
                if (r === 'copied') show('Copiado para pegar en WhatsApp')
              }}
            >
              Compartir
            </Button>
          </>
        }
      >
        <ScoreBoard
          sets={m.sets}
          teamA={<TeamLabel team="a" ids={m.teamA} names={names} />}
          teamB={<TeamLabel team="b" ids={m.teamB} names={names} />}
        />
        <div className="stack stack--sm">
          <span className="t-label">Ranking</span>
          <div className="card card--flush">
            <div className="list">
              {done.deltas.map((d) => (
                <div key={d.id} className="list-row">
                  <span className="list-row__main">
                    <span className="list-row__title">{d.name}</span>
                  </span>
                  <span className="list-row__trailing">
                    <span
                      className={`num result-delta ${d.delta > 0 ? 't-positive' : d.delta < 0 ? 't-negative' : 'result-delta--zero'}`}
                    >
                      {d.delta > 0 ? `+${d.delta}` : d.delta < 0 ? `−${-d.delta}` : '0'}
                    </span>
                    <span className="num result-points">{d.points}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
          {done.paid.length > 0 && (
            <div className="t-footnote">
              Pago registrado: {joinNames(done.paid.map((x) => `${names[x.playerId] ?? '?'} ${money(x.amount)}`))}
            </div>
          )}
        </div>
      </Sheet>
    )
  }

  // ---------- carga ----------
  const slot = (i: number) => {
    const id = slots[i]
    return (
      <button
        key={i}
        type="button"
        className={`result-slot${picked === i ? ' result-slot--picked' : ''}`}
        onClick={() => tapSlot(i)}
        aria-pressed={picked === i}
      >
        {id ? <Avatar id={id} name={names[id] ?? '?'} size={44} /> : <EmptyAvatar size={44} />}
        <span className="result-slot__name truncate">{id ? names[id] : 'Elegir'}</span>
      </button>
    )
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={match ? 'Editar resultado' : 'Resultado'}
      footer={
        <>
          {problem ? (
            <div className="t-footnote t-center">{problem}</div>
          ) : (
            <div className="t-subhead t-center">
              {winner === 'A' && `Ganan ${joinNames(teamA.map((id) => names[id] ?? '?'))}`}
              {winner === 'B' && `Ganan ${joinNames(teamB.map((id) => names[id] ?? '?'))}`}
              {winner === 'draw' && 'Empate'}
            </div>
          )}
          <Button variant="primary" size="lg" block disabled={problem !== null} loading={busy} onClick={save}>
            Guardar
          </Button>
        </>
      }
    >
      {editTeams && (
        <div className="stack">
          <div className="result-teams" ref={teamsRef}>
            <div className="result-team">
              <span className="team-dot team-dot--a" aria-hidden />
              {slot(0)}
              {slot(1)}
            </div>
            <span className="t-label">vs</span>
            <div className="result-team">
              <span className="team-dot team-dot--b" aria-hidden />
              {slot(2)}
              {slot(3)}
            </div>
          </div>
          <div className="t-footnote t-center">
            {picked === null ? 'Tocá dos jugadores para cambiarlos de lugar' : 'Tocá otro para cambiar, o elegí quién jugó'}
          </div>
          {picked !== null && (
            <div className="chips">
              {others.map((p) => (
                <Chip key={p.id} onClick={() => placeAt(picked, p.id)}>
                  {p.name}
                </Chip>
              ))}
              {/* el lugar elegido queda fijo aunque el alta tarde un momento */}
              <NewPlayerChip key={picked} onAdded={(id) => placeAt(picked, id)} />
            </div>
          )}
        </div>
      )}

      <ScoreInput
        sets={sets}
        onChange={setSets}
        teamA={<TeamLabel team="a" ids={teamA} names={names} />}
        teamB={<TeamLabel team="b" ids={teamB} names={names} />}
      />
      {warning && <div className="t-footnote t-warning t-center">{warning}</div>}
      {!editTeams && (
        <div className="row">
          <Button variant="subtle" size="sm" onClick={openTeams}>
            Cambiar jugadores
          </Button>
        </div>
      )}

      {absentees.length > 0 && (
        <div className="stack stack--sm">
          <span className="t-label">No jugaron</span>
          <div className="card card--flush">
            <div className="list">
              {absentees.map((id) => (
                <MarkRow
                  key={id}
                  name={names[id] ?? '?'}
                  label={`Qué pasó con ${names[id] ?? '?'}`}
                  value={absent[id]}
                  options={ABSENT_OPTIONS}
                  onChange={(v) => setAbsent((prev) => ({ ...prev, [id]: v }))}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      <GuestPayments pay={pay} names={names} />

      <div className="stack stack--sm">
        <Switch checked={otherCourt} onChange={setOtherCourt}>
          <span className="t-strong">Se jugó en otra cancha</span>
          <div className="t-footnote">Cada uno pagó aparte</div>
        </Switch>
        {otherCourt && (
          <>
            <Field label="¿Dónde?">
              <input
                className="input"
                value={venue}
                maxLength={40}
                placeholder="La Normanda"
                onChange={(e) => setVenue(e.target.value)}
              />
            </Field>
            <Switch checked={aFavor} onChange={setAFavor}>
              <span className="t-strong">El club no cobró el turno</span>
              <div className="t-footnote">{aFavor ? 'Se descuenta el mes que viene' : 'Se reparte entre las otras noches del mes'}</div>
            </Switch>
          </>
        )}
      </div>
    </Sheet>
  )
}

function TeamLabel({ team, ids, names }: { team: 'a' | 'b'; ids: readonly string[]; names: Record<string, string> }) {
  return (
    <>
      <span className={`team-dot team-dot--${team}`} aria-hidden />
      <span className="truncate">{ids.length ? ids.map((id) => names[id] ?? '?').join(' y ') : '—'}</span>
    </>
  )
}
