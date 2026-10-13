import { ArrowDown, ArrowUp, Share2 } from 'lucide-react'
import { useState } from 'react'
import { useData } from '../../context/DataContext'
import { fmtShort, joinNames } from '../../lib/format'
import { suggestFor4 } from '../../lib/matchmaker'
import { defaultMarks, type NightMark } from '../../lib/night'
import { computeAll } from '../../lib/ratings'
import { completeSets, emptySets, scoreProblem, scoreWarning, winnerOf, type SetDraft } from '../../lib/score'
import { APP_URL, shareText } from '../../lib/share'
import { newId, type Match } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { Avatar, Button, Chip, EmptyAvatar, Field, Pill, ScoreBoard, ScoreInput, Segmented, Sheet, Switch, useToast } from '../../ui'
import { teamName, type NightInfo } from './useNight'

// Resultado del jueves en UNA pantalla: parejas (precargadas), marcador con
// teclado propio, ¿otra cancha?, quién cedió/faltó. Guardar = guarda el
// partido y cierra la noche.

type Slots = [string | null, string | null, string | null, string | null]
type Delta = { id: string; name: string; delta: number; points: number }

function initialSlots(night: NightInfo, match: Match | undefined, ratings: ReturnType<typeof useData>['computed']): Slots {
  if (match) return [match.teamA[0], match.teamA[1], match.teamB[0], match.teamB[1]]
  if (night.pairs) return [night.pairs[0][0], night.pairs[0][1], night.pairs[1][0], night.pairs[1][1]]
  const roster = night.event.status === 'jugada' ? night.played : night.lineup.cupo
  if (roster.length === 4) {
    const best = suggestFor4(roster, ratings.ratings, ratings.pairCounts)[0]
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
  const [sets, setSets] = useState<SetDraft[]>(() => (match ? match.sets.map((s) => ({ ...s })) : emptySets()))
  const [otherCourt, setOtherCourt] = useState(startOtherCourt || Boolean(event.venue))
  const [venue, setVenue] = useState(event.venue ?? '')
  const [aFavor, setAFavor] = useState(event.turno !== 'perdido')
  const [absent, setAbsent] = useState<Record<string, 'cedio' | 'no_show' | 'nada'>>({})
  // mismo id en cada intento: reintentar o reabrir edita el mismo partido, nunca lo duplica
  const [matchId] = useState(() => match?.id ?? night.matches[0]?.id ?? newId())
  const [createdAt] = useState(() => match?.createdAt ?? night.matches[0]?.createdAt ?? new Date().toISOString())
  const [done, setDone] = useState<{ match: Match; deltas: Delta[] } | null>(null)

  const chosen = slots.filter((x): x is string => x !== null)
  const teamA = [slots[0], slots[1]].filter(Boolean) as string[]
  const teamB = [slots[2], slots[3]].filter(Boolean) as string[]

  // los que estaban adentro y no jugaron: hay que decir qué pasó
  const roster = event.status === 'jugada' ? night.played : night.lineup.cupo
  // (con 8 lugares hay otro partido en la otra cancha: no se pregunta por ellos)
  const absentees = event.cupos === 4 ? roster.filter((id) => !chosen.includes(id)) : []
  const others = data.players.filter((p) => p.active && !chosen.includes(p.id))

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

  const replace = (pid: string) => {
    if (picked === null) return
    setSlots((prev) => {
      const next = [...prev] as Slots
      next[picked] = pid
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
      // marcas: lo guardado + los 4 que jugaron + qué pasó con los que no
      const marks: Record<string, NightMark> = defaultMarks(event, night.eventSignups, night.lineup.cupo)
      for (const id of absentees) marks[id] = absent[id]
      for (const id of chosen) marks[id] = 'jugo'
      const opts = otherCourt
        ? { venue: venue.trim() || 'Otra cancha', aFavor }
        : event.venue
          ? { venue: null }
          : undefined

      const before = computeAll(data.players, data.matches.filter((x) => x.id !== m.id))
      // (el partido se guarda con el mismo id: si había uno, se reemplaza)
      const after = computeAll(data.players, [...data.matches.filter((x) => x.id !== m.id), m])
      await data.saveNightResult(event, m, marks, opts)
      setDone({
        match: m,
        deltas: chosen.map((id) => ({
          id,
          name: names[id] ?? '?',
          delta: after.stats[id].points - before.stats[id].points,
          points: after.stats[id].points,
        })),
      })
    })

  const close = () => {
    setDone(null)
    onClose()
  }

  // ---------- después de guardar ----------
  if (done) {
    const w = winnerOf(done.match.sets)
    const winners = w === 'A' ? done.match.teamA : w === 'B' ? done.match.teamB : null
    const title = winners ? `¡Ganaron ${teamName(winners, names)}!` : 'Empate'
    const scoreText = done.match.sets.map((s) => `${s.a}-${s.b}`).join(' ')
    return (
      <Sheet
        open={open}
        onClose={close}
        title={title}
        footer={
          <>
            <Button variant="primary" size="lg" block onClick={close}>
              Listo
            </Button>
            <Button
              variant="tertiary"
              icon={Share2}
              onClick={async () => {
                const r = await shareText(
                  `🎾 ${fmtShort(night.day)} · ${teamName(done.match.teamA, names)} ${scoreText} ${teamName(done.match.teamB, names)}\n${APP_URL}/fecha/${event.date}`,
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
          sets={done.match.sets}
          teamA={<TeamLabel team="a" ids={done.match.teamA} names={names} />}
          teamB={<TeamLabel team="b" ids={done.match.teamB} names={names} />}
        />
        <div className="card card--flush">
          <div className="list">
            {done.deltas.map((d) => (
              <div key={d.id} className="list-row list-row--avatar">
                <Avatar id={d.id} name={d.name} />
                <span className="list-row__main">
                  <span className="list-row__title">{d.name}</span>
                </span>
                <span className="list-row__trailing">
                  <Pill tone={d.delta >= 0 ? 'positive' : 'negative'} icon={d.delta >= 0 ? ArrowUp : ArrowDown}>
                    {Math.abs(d.delta)}
                  </Pill>
                  <span className="t-title-3 num">{d.points}</span>
                </span>
              </div>
            ))}
          </div>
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
      <div className="stack">
        <div className="result-teams">
          <div className="result-team">
            <span className="team-dot team-dot--a" aria-hidden />
            {slot(0)}
            {slot(1)}
          </div>
          <span className="result-vs">vs</span>
          <div className="result-team">
            <span className="team-dot team-dot--b" aria-hidden />
            {slot(2)}
            {slot(3)}
          </div>
        </div>
        <div className="t-footnote t-center">
          {picked === null ? 'Tocá dos jugadores para cambiarlos de lugar' : 'Tocá otro para cambiar, o elegí quién jugó'}
        </div>
        {picked !== null && others.length > 0 && (
          <div className="chips">
            {others.map((p) => (
              <Chip key={p.id} leading={<Avatar id={p.id} name={p.name} size={28} />} onClick={() => replace(p.id)}>
                {p.name}
              </Chip>
            ))}
          </div>
        )}
      </div>

      <ScoreInput
        sets={sets}
        onChange={setSets}
        teamA={<TeamLabel team="a" ids={teamA} names={names} />}
        teamB={<TeamLabel team="b" ids={teamB} names={names} />}
      />
      {warning && <div className="t-footnote t-warning t-center">{warning}</div>}

      {absentees.length > 0 && (
        <div className="stack">
          {absentees.map((id) => (
            <div key={id} className="row spread">
              <span className="row row--sm grow">
                <Avatar id={id} name={names[id] ?? '?'} size={32} />
                <span className="t-strong truncate">{names[id]}</span>
              </span>
              <Segmented
                compact
                label={`Qué pasó con ${names[id]}`}
                value={absent[id] ?? ('' as 'cedio')}
                onChange={(v) => setAbsent((prev) => ({ ...prev, [id]: v }))}
                options={[
                  { value: 'cedio', label: 'Cedió' },
                  { value: 'no_show', label: 'Faltó' },
                  { value: 'nada', label: 'No estaba' },
                ]}
              />
            </div>
          ))}
        </div>
      )}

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
              <span className="t-strong">El turno queda a favor</span>
              <div className="t-footnote">{aFavor ? 'Se descuenta el mes que viene' : 'Lo absorben las otras noches'}</div>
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
