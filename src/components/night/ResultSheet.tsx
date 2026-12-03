import { useEffect, useRef, useState } from 'react'
import { useData, type NightCloseOptions } from '../../context/DataContext'
import { joinNames, money } from '../../lib/format'
import { suggestFor4 } from '../../lib/matchmaker'
import { defaultMarks, playedFromMarks, rotatePairs, type NightMark } from '../../lib/night'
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
// Las parejas se ven y se confirman: si nadie las eligió antes, lo precargado
// es solo la sugerencia de la app, así que el armado arranca abierto y dice
// que es una sugerencia. "Cambiar parejas" (un toque = la siguiente de las 3
// formas) está siempre que haya 4 elegidos.
// Al abrir relee del servidor: hasta que se toca algo, el panel sigue a los
// datos (un teléfono que quedó atrás no carga sobre una lista vieja).

type Slots = [string | null, string | null, string | null, string | null]
type Delta = { id: string; name: string; delta: number; points: number }

// qué pasó con los que estaban adentro y no jugaron ("Avisó" = avisó por
// WhatsApp y nunca tocó la app: se guarda como la baja que hubiera hecho)
const ABSENT_OPTIONS: NightMark[] = ['cedio', 'aviso_antes', 'aviso_dia', 'no_show', 'nada']

function initialSlots(night: NightInfo, match: Match | undefined, ratings: ReturnType<typeof useData>['computed']): Slots {
  if (match) return [match.teamA[0], match.teamA[1], match.teamB[0], match.teamB[1]]
  if (night.pairs) return [night.pairs[0][0], night.pairs[0][1], night.pairs[1][0], night.pairs[1][1]]
  const roster = night.roster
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

  const { refresh } = data
  useEffect(() => {
    void refresh()
  }, [refresh])

  // el partido que se edita: el que se pidió, como está AHORA en los datos (no
  // la copia de cuando se abrió el panel: guardar pisaría con el marcador viejo
  // lo que otro teléfono acaba de corregir) o, si llegó con el refresco (lo
  // cargó otro teléfono), el de la noche
  const current = (match && night.matches.find((m) => m.id === match.id)) ?? match ?? night.matches[0]
  // Jugadores y marcador siguen a los datos hasta el primer toque; desde ahí
  // manda el borrador (y el panel ya no se cierra rozando el fondo).
  const [draft, setDraft] = useState<{ slots: Slots; sets: SetDraft[] } | null>(null)
  const live = {
    slots: initialSlots(night, current, data.computed),
    sets: current ? current.sets.map((s) => ({ ...s })) : emptySets(),
  }
  const { slots, sets } = draft ?? live
  const setSlots = (change: (prev: Slots) => Slots) =>
    setDraft((d) => {
      const cur = d ?? live
      return { ...cur, slots: change(cur.slots) }
    })
  const setSets = (next: SetDraft[]) => setDraft((d) => ({ ...(d ?? live), sets: next }))

  // sin parejas elegidas ni partido, los 4 de la lista vienen armados con la
  // sugerencia de la app: hay que verla y confirmarla, no es lo que se jugó
  const suggested = !current && !night.pairs && night.roster.length === 4
  const [pairsSeen, setPairsSeen] = useState(false)
  // el lugar elegido: de entrada el primero vacío, así se ven los nombres y "+ Nuevo"
  const [pickedAt, setPicked] = useState<number | null | undefined>(undefined)
  const firstEmpty = slots.findIndex((s) => !s)
  const picked = pickedAt === undefined ? (firstEmpty >= 0 ? firstEmpty : null) : pickedAt
  // elegir o cambiar jugadores: abierto de entrada si falta alguno o si las parejas son una sugerencia
  const [editTeamsAt, setEditTeams] = useState<boolean | null>(null)
  const editTeams = editTeamsAt ?? (firstEmpty >= 0 || suggested)
  const teamsRef = useRef<HTMLDivElement>(null)
  const openTeams = () => {
    setEditTeams(true)
    // el botón desaparece: el foco pasa al primer jugador
    requestAnimationFrame(() => teamsRef.current?.querySelector('button')?.focus())
  }
  const [otherCourt, setOtherCourt] = useState(startOtherCourt || Boolean(event.venue))
  const [venue, setVenue] = useState(event.venue ?? '')
  const [aFavor, setAFavor] = useState(event.turno !== 'perdido')
  const [absent, setAbsent] = useState<Record<string, NightMark>>({})
  // mismo id en cada intento: reintentar o reabrir edita el mismo partido, nunca
  // lo duplica (y si otro teléfono ya cargó el de esta noche, al guardar se
  // corrige ese: ver saveNightResult)
  const [newMatch] = useState(() => ({ id: newId(), createdAt: new Date().toISOString() }))
  const matchId = current?.id ?? newMatch.id
  const createdAt = current?.createdAt ?? newMatch.createdAt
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
  const roster = night.roster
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

  const fourChosen = new Set(chosen).size === 4
  // hay algo cargado que se perdería al cerrar el panel sin querer
  const dirty = draft !== null || Object.keys(absent).length > 0

  const tapSlot = (i: number) => {
    // desde acá el armado queda abierto (si no, se cerraría solo al completar los 4)
    setEditTeams(true)
    if (picked === null) return setPicked(i)
    if (picked === i) return setPicked(null)
    // intercambiar dos jugadores (entre parejas o dentro de una)
    setSlots((prev) => {
      const next = [...prev] as Slots
      ;[next[picked], next[i]] = [next[i], next[picked]]
      return next
    })
    setPairsSeen(true)
    setPicked(null)
  }

  const placeAt = (i: number, pid: string) => {
    setEditTeams(true)
    setSlots((prev) => {
      const next = [...prev] as Slots
      next[i] = pid
      return next
    })
    // sigue con el próximo lugar vacío: se eligen los que faltan de corrido
    const empty = slots.findIndex((s, k) => !s && k !== i)
    setPicked(empty >= 0 ? empty : null)
  }

  // las 3 formas de armar parejas con estos 4, de a un toque
  const rotate = () => {
    setSlots((prev) => rotatePairs(prev))
    setPairsSeen(true)
    setPicked(null)
  }

  const save = () =>
    run(async () => {
      const draftMatch: Match = {
        id: matchId,
        date: night.day,
        teamA: [slots[0]!, slots[1]!],
        teamB: [slots[2]!, slots[3]!],
        sets: completeSets(sets),
        notes: otherCourt ? venue.trim() || 'Otra cancha' : current?.notes,
        createdAt,
        eventId: event.id,
      }
      // devuelve el partido como quedó: si otro teléfono ya había cargado el de
      // esta noche, se corrigió ese (mismo id) en vez de sumar otro al ranking
      const m = await data.saveNightResult(event, draftMatch, marks, opts)
      const before = computeAll(data.players, data.matches.filter((x) => x.id !== m.id))
      // (el partido se guarda con el mismo id: si había uno, se reemplaza)
      const after = computeAll(data.players, [...data.matches.filter((x) => x.id !== m.id), m])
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
  // una sola línea de ayuda, según qué falta hacer
  const teamsHint = (() => {
    if (picked !== null) {
      return slots[picked]
        ? 'Tocá otro para cambiarlos de lugar, o elegí quién lo reemplaza'
        : 'Elegí quién jugó en ese lugar'
    }
    if (firstEmpty >= 0) return 'Tocá el lugar vacío para elegir quién jugó'
    if (suggested && !pairsSeen) return 'Parejas sugeridas. Si jugaron distinto, tocá Cambiar parejas'
    return 'Tocá dos jugadores para cambiarlos de lugar'
  })()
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
      title={current ? 'Editar resultado' : 'Resultado'}
      keepOpen={dirty}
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
      <div className="stack">
        {/* quién jugó con quién: siempre a mano, arriba del marcador */}
        {(fourChosen || !editTeams) && (
          <div className="row spread">
            {fourChosen ? (
              <Button size="sm" onClick={rotate}>
                Cambiar parejas
              </Button>
            ) : (
              <span />
            )}
            {!editTeams && (
              <Button variant="subtle" size="sm" onClick={openTeams}>
                Cambiar jugadores
              </Button>
            )}
          </div>
        )}
        {editTeams && (
          <>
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
            <div className="t-footnote t-center">{teamsHint}</div>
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
          </>
        )}
      </div>

      {/* si el partido llega con el refresco, el cursor del marcador arranca de nuevo */}
      <ScoreInput
        key={current?.id ?? 'nuevo'}
        sets={sets}
        onChange={setSets}
        teamA={<TeamLabel team="a" ids={teamA} names={names} />}
        teamB={<TeamLabel team="b" ids={teamB} names={names} />}
      />
      {warning && <div className="t-footnote t-warning t-center">{warning}</div>}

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
              <div className="t-footnote">{aFavor ? 'El turno queda para otro jueves' : 'El turno se pierde: lo absorben los abonados'}</div>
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
