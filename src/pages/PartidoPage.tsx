import { ChevronRight, SearchX } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { NewPlayerChip } from '../components/night/MarksSheet'
import { useData } from '../context/DataContext'
import { todayAR } from '../lib/dates'
import { fmtDay } from '../lib/format'
import { isThursdayEvent } from '../lib/night'
import { duplicateMatch, nightOfMatch, samePairs } from '../lib/partido'
import { computeAll } from '../lib/ratings'
import { completeSets, emptySets, scoreProblem, scoreWarning, winnerOf, type SetDraft } from '../lib/score'
import { effectiveDate, matchWinner, newId, type Match, type PadelEvent, type Signup } from '../lib/types'
import { useAction } from '../lib/useAction'
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ListRow,
  PageHeader,
  ScoreInput,
  Section,
  Sheet,
  useToast,
} from '../ui'
import { DeltaText, TeamLabel } from './ranking/bits'
import { activeByName, nameMap, pairName } from './ranking/stats'
import { useDeleteMatch } from './ranking/useDeleteMatch'
import '../styles/ranking.css'

// Cargar o editar un partido (/partido/nuevo · /partido/:id).
// ?event=<id> prellena fecha y jugadores desde una fecha del abono.
// El partido de una noche del Registro se edita acá solo en el marcador:
// quiénes jugaron y qué día lo dice la noche (inscripciones, cupos, plata),
// y cambiarlo de este lado los dejaría contando cosas distintas.

const LIST = '/ranking?vista=partidos'

/** a1, a2 (pareja 1) · b1, b2 (pareja 2) */
type Slots = [string | null, string | null, string | null, string | null]
type Saved = { match: Match; deltas: { id: string; delta: number; points: number }[] }

export function PartidoPage() {
  const { id = 'nuevo' } = useParams()
  const navigate = useNavigate()
  const [round, setRound] = useState(0)
  return (
    <PartidoForm
      key={`${id}:${round}`}
      id={id}
      onAnother={() => {
        setRound((r) => r + 1)
        navigate('/partido/nuevo', { replace: true })
      }}
    />
  )
}

function initialFromEvent(event: PadelEvent | undefined, signups: Signup[], today: string) {
  if (!event) return null
  const ids =
    event.pairs.length === 2
      ? [...event.pairs[0], ...event.pairs[1]]
      : signups.filter((s) => s.eventId === event.id && s.status === 'jugo').map((s) => s.playerId)
  const day = effectiveDate(event)
  return {
    date: day <= today ? day : today,
    slots: (ids.length === 4 ? ids : [null, null, null, null]) as Slots,
    eventId: event.id,
  }
}

function PlayerSlot({
  playerId,
  name,
  me,
  label,
  locked,
  onClick,
}: {
  playerId: string | null
  name: string
  me: boolean
  label: string
  /** partido de una noche: se ve quién jugó, no se cambia desde acá */
  locked: boolean
  onClick: () => void
}) {
  if (locked)
    return (
      <div className="rank-slot rank-slot--locked">
        {playerId && <Avatar id={playerId} name={name} size={36} me={me} />}
        <span className="truncate">{name}</span>
      </div>
    )
  return (
    <button
      type="button"
      className={`rank-slot${playerId ? '' : ' rank-slot--empty'}`}
      onClick={onClick}
      aria-label={playerId ? `${label}: ${name}. Cambiar` : `${label}: elegir jugador`}
    >
      {/* vacío: solo el texto, sin círculo punteado */}
      {playerId && <Avatar id={playerId} name={name} size={36} me={me} />}
      <span className="truncate">{playerId ? name : 'Elegir jugador'}</span>
    </button>
  )
}

function PartidoForm({ id, onAnother }: { id: string; onAnother: () => void }) {
  const data = useData()
  const { players, matches, events, signups, myPlayerId } = data
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { run, busy } = useAction()
  const { remove, busy: removing } = useDeleteMatch()
  const { show } = useToast()
  const leaving = useRef(false)
  const today = todayAR()

  const isNew = id === 'nuevo'
  const editing = isNew ? undefined : matches.find((m) => m.id === id)
  const names = useMemo(() => nameMap(players), [players])
  // la noche del Registro a la que pertenece: si la hay, jugadores y fecha quedan fijos
  const night = editing ? nightOfMatch(editing, events) : undefined
  const locked = night !== undefined

  const [initial] = useState(() => {
    if (editing)
      return {
        date: editing.date,
        slots: [...editing.teamA, ...editing.teamB] as Slots,
        sets: editing.sets.map((s): SetDraft => ({ a: s.a, b: s.b })),
        notes: editing.notes ?? '',
        eventId: editing.eventId,
      }
    const eventId = isNew ? params.get('event') : null
    const fromEvent = initialFromEvent(
      eventId ? events.find((e) => e.id === eventId) : undefined,
      signups,
      today,
    )
    return {
      date: fromEvent?.date ?? today,
      slots: fromEvent?.slots ?? ([null, null, null, null] as Slots),
      sets: emptySets(),
      notes: '',
      eventId: fromEvent?.eventId,
    }
  })

  const [date, setDate] = useState(initial.date)
  const [slots, setSlots] = useState<Slots>(initial.slots)
  const [sets, setSets] = useState<SetDraft[]>(initial.sets)
  const [notes, setNotes] = useState(initial.notes)
  const [picking, setPicking] = useState<number | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [saved, setSaved] = useState<Saved | null>(null)

  const chosen = slots.filter((s): s is string => s !== null)
  const pickable = useMemo(
    () => activeByName(players).filter((p) => !slots.includes(p.id)),
    [players, slots],
  )
  const enoughPlayers = players.filter((p) => p.active).length >= 4

  // ---------- estados especiales ----------

  if (saved) {
    const { match, deltas } = saved
    const w = matchWinner(match.sets)
    const winners = w === 'A' ? match.teamA : w === 'B' ? match.teamB : null
    const losers = w === 'A' ? match.teamB : w === 'B' ? match.teamA : null
    const order = winners && losers ? [...winners, ...losers] : [...match.teamA, ...match.teamB]
    const score = match.sets.map((s) => (w === 'B' ? `${s.b}-${s.a}` : `${s.a}-${s.b}`)).join(' ')
    return (
      <main className="page">
        <header className="rank-done">
          <span className="t-label">Partido guardado</span>
          <h1 className="rank-done__title">{winners ? `Ganaron ${pairName(winners, names)}` : 'Empate'}</h1>
          <p className="t-subhead num">
            {score} · {fmtDay(match.date)}
          </p>
        </header>
        <Section title="Puntos">
          <Card flush>
            <div className="list">
              {order.map((pid) => {
                const d = deltas.find((x) => x.id === pid)
                return (
                  <ListRow
                    key={pid}
                    avatar
                    me={pid === myPlayerId}
                    leading={<Avatar id={pid} name={names[pid] ?? '?'} />}
                    title={names[pid] ?? '?'}
                    trailing={
                      d && (
                        <>
                          <DeltaText value={d.delta} className="rank-done__delta" />
                          <span className="num t-strong">{d.points}</span>
                        </>
                      )
                    }
                  />
                )
              })}
            </div>
          </Card>
        </Section>
        <div className="stack stack--sm">
          <Button variant="primary" size="lg" block onClick={() => navigate(LIST, { replace: true })}>
            Listo
          </Button>
          <Button variant="tertiary" block onClick={onAnother}>
            Cargar otro
          </Button>
        </div>
      </main>
    )
  }

  if (!isNew && !editing) {
    if (leaving.current) return null
    return (
      <main className="page">
        <PageHeader back={LIST} title="Editar partido" />
        <EmptyState
          icon={SearchX}
          title="No encontramos ese partido"
          action={
            <Button variant="primary" onClick={() => navigate(LIST, { replace: true })}>
              Ver partidos
            </Button>
          }
        />
      </main>
    )
  }

  if (!editing && !enoughPlayers) {
    return (
      <main className="page">
        <PageHeader back={LIST} title="Nuevo partido" />
        <EmptyState
          title="Faltan jugadores"
          body="Hacen falta al menos 4."
          action={
            <Button variant="primary" onClick={() => navigate('/perfil/jugadores')}>
              Agregar jugadores
            </Button>
          }
        />
      </main>
    )
  }

  // ---------- formulario ----------

  const pairLabel = (a: string | null, b: string | null) => (a && b ? pairName([a, b], names) : null)
  const nameA = pairLabel(slots[0], slots[1])
  const nameB = pairLabel(slots[2], slots[3])

  const winner = winnerOf(sets)
  const winnerLine =
    winner === 'draw'
      ? 'Empate'
      : winner === 'A'
        ? nameA
          ? `Ganan ${nameA}`
          : 'Gana la pareja 1'
        : winner === 'B'
          ? nameB
            ? `Ganan ${nameB}`
            : 'Gana la pareja 2'
          : null

  // Partido nuevo que ya está cargado (mismo día, mismos 4): pasa cuando dos
  // cargan el mismo resultado, cada uno desde su celular. Guardarlo otra vez
  // les contaría el partido dos veces a los cuatro. Eso se frena solo si
  // además son las mismas parejas; con otras puede ser un segundo partido de
  // verdad (un sábado rotando compañeros): se avisa y se deja guardar.
  const duplicate = editing ? undefined : duplicateMatch(matches, date, chosen)
  const repeated =
    duplicate !== undefined && samePairs(duplicate, [slots[0] ?? '', slots[1] ?? ''], [slots[2] ?? '', slots[3] ?? ''])

  const problem =
    chosen.length < 4
      ? 'Elegí los 4 jugadores'
      : new Set(chosen).size < 4
        ? 'Hay un jugador repetido'
        : repeated
          ? `Ese partido del ${fmtDay(date)} ya está cargado`
          : (scoreProblem(sets) ??
            (!date ? 'Falta la fecha' : date > today ? 'La fecha no puede ser futura' : null))
  const warning = problem
    ? null
    : duplicate
      ? `Ya hay un partido del ${fmtDay(date)} con estos 4 y otras parejas`
      : scoreWarning(sets)

  // Intercambiar: rota los compañeros (pasa por las 3 formas de armar parejas)
  const rotate = () => setSlots(([a1, a2, b1, b2]) => [a1, b1, b2, a2])

  /** el próximo lugar libre después de `from` (así se eligen los 4 de corrido) */
  const nextEmpty = (from: number, s: Slots) => [1, 2, 3, 4].map((k) => (from + k) % 4).find((i) => s[i] === null) ?? null

  const choose = (pid: string) => {
    if (picking === null) return
    const next = slots.map((s, i) => (i === picking ? pid : s)) as Slots
    setSlots(next)
    setPicking(nextEmpty(picking, next))
  }

  // "+ Nuevo" (un invitado sin salir de acá). addPlayer reusa a quien ya tiene
  // ese nombre (sin tildes ni mayúsculas), así que puede devolver a alguien
  // que ya está en este partido: se avisa en vez de ponerlo dos veces.
  // `at` es el lugar que estaba elegido al tocar "Agregar": el alta tarda un
  // momento y mientras tanto pudo cambiar.
  const placeNew = (at: number, pid: string) => {
    if (slots.includes(pid)) {
      show(`${names[pid] ?? 'Ese jugador'} ya está en este partido`)
      return
    }
    setSlots((prev) => (prev.includes(pid) ? prev : (prev.map((s, i) => (i === at ? pid : s)) as Slots)))
    setPicking((cur) => (cur === at ? nextEmpty(at, slots.map((s, i) => (i === at ? pid : s)) as Slots) : cur))
  }

  const clearSlot = () => {
    if (picking === null) return
    setSlots((prev) => prev.map((s, i) => (i === picking ? null : s)) as Slots)
    setPicking(null)
  }

  // partido nuevo cargado a mano: si ese día hubo UNA sola fecha del jueves,
  // queda vinculado a esa noche (así el resultado aparece en Registro)
  const nightOf = (day: string): string | undefined => {
    const same = events.filter((e) => isThursdayEvent(e) && effectiveDate(e) === day)
    return same.length === 1 ? same[0].id : undefined
  }

  const save = async () => {
    if (problem) return
    const [a1, a2, b1, b2] = slots as [string, string, string, string]
    const match: Match = {
      ...editing,
      id: editing?.id ?? newId(),
      date,
      teamA: [a1, a2],
      teamB: [b1, b2],
      sets: completeSets(sets),
      notes: notes.trim() || undefined,
      createdAt: editing?.createdAt ?? new Date().toISOString(),
      eventId: editing ? editing.eventId : (initial.eventId ?? nightOf(date)),
    }
    // movimiento de puntos: la historia completa sin y con este partido
    const others = matches.filter((m) => m.id !== match.id)
    const before = computeAll(players, others)
    const after = computeAll(players, [...others, match])
    const deltas = [...match.teamA, ...match.teamB].map((pid) => {
      const points = after.stats[pid]?.points ?? 1000
      return { id: pid, points, delta: points - (before.stats[pid]?.points ?? 1000) }
    })
    const ok = await run(async () => {
      await data.saveMatch(match)
      return true
    })
    if (ok) setSaved({ match, deltas })
  }

  const onDelete = async () => {
    if (!editing) return
    leaving.current = true
    if (await remove(editing)) navigate(LIST, { replace: true })
    else leaving.current = false
  }

  const pair = (side: 'a' | 'b') => {
    const base = side === 'a' ? 0 : 2
    const label = side === 'a' ? 'Pareja 1' : 'Pareja 2'
    return (
      <div className="rank-pair">
        <span className="rank-pair__label t-label">
          <span className={`team-dot team-dot--${side}`} aria-hidden />
          {label}
        </span>
        <div className="rank-pair__slots">
          {[base, base + 1].map((i) => {
            const pid = slots[i]
            return (
              <PlayerSlot
                key={i}
                playerId={pid}
                name={pid ? (names[pid] ?? '?') : ''}
                me={pid !== null && pid === myPlayerId}
                label={label}
                locked={locked}
                onClick={() => setPicking(i)}
              />
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <main className="page">
      <PageHeader back={LIST} title={editing ? 'Editar partido' : 'Nuevo partido'} />

      {/* todos los bloques con rótulo de sección; la fecha es una fila (el selector nativo va encima, invisible) */}
      <Section title="Fecha">
        <Card flush>
          {locked ? (
            // partido de una noche: el día es el de la noche (fila quieta, sin flecha)
            <div className="list-row">
              <span className="list-row__main">
                <span className="list-row__title">{fmtDay(date)}</span>
              </span>
            </div>
          ) : (
            <label className="list-row list-row--tap rank-date">
              <span className="list-row__main">
                <span className="list-row__title">
                  {!date ? 'Elegir fecha' : date === today ? `Hoy · ${fmtDay(date)}` : fmtDay(date)}
                </span>
              </span>
              <ChevronRight size={18} strokeWidth={1.75} className="list-row__chevron" aria-hidden />
              <input
                className="rank-date__input"
                type="date"
                aria-label="Fecha del partido"
                value={date}
                max={today}
                onChange={(e) => setDate(e.target.value)}
                onClick={(e) => {
                  try {
                    e.currentTarget.showPicker?.()
                  } catch {
                    /* picker nativo */
                  }
                }}
              />
            </label>
          )}
        </Card>
      </Section>

      <Section
        title="Jugadores"
        action={
          night ? (
            <Button variant="tertiary" size="sm" onClick={() => navigate(`/fecha/${night.date}`)}>
              Ver la fecha
            </Button>
          ) : (
            chosen.length === 4 && (
              <Button variant="tertiary" size="sm" onClick={rotate}>
                Cambiar parejas
              </Button>
            )
          )
        }
      >
        <Card>
          <div className="stack">
            {pair('a')}
            <div className="rank-vs">
              <span className="rank-vs__line" />
              <span className="t-footnote">vs</span>
              <span className="rank-vs__line" />
            </div>
            {pair('b')}
            {/* por qué no se pueden tocar (y dónde sí): la noche es la que sabe quién jugó */}
            {locked && (
              <p className="t-footnote">Para cambiar quiénes jugaron o las parejas, corregí la noche en Registro.</p>
            )}
          </div>
        </Card>
      </Section>

      <Section title="Resultado">
        <Card>
          <div className="stack">
            <ScoreInput
              sets={sets}
              onChange={setSets}
              teamA={<TeamLabel side="a">{nameA ?? 'Pareja 1'}</TeamLabel>}
              teamB={<TeamLabel side="b">{nameB ?? 'Pareja 2'}</TeamLabel>}
            />
            {winnerLine && <p className="t-subhead t-strong t-center">{winnerLine}</p>}
          </div>
        </Card>
      </Section>

      <Section title="Comentario">
        <Card>
          <input
            className="input"
            aria-label="Comentario"
            placeholder="Opcional"
            value={notes}
            maxLength={140}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Card>
      </Section>

      {/* pie como el del panel Resultado: el aviso arriba del botón */}
      <div className="stack stack--sm">
        {(problem || warning) && (
          <p className={`t-footnote t-center${problem ? '' : ' t-warning'}`}>{problem ?? warning}</p>
        )}
        <Button variant="primary" size="lg" block disabled={problem !== null} loading={busy} onClick={save}>
          Guardar
        </Button>
        {/* ya está cargado: la salida es ir a ese partido (ahí se corrige o se borra) */}
        {duplicate && (
          <Button variant="tertiary" block onClick={() => navigate(`/partido/${duplicate.id}`)}>
            Ver el partido cargado
          </Button>
        )}
        {editing && (
          <Button variant="danger" block onClick={() => setConfirmDelete(true)}>
            Borrar partido
          </Button>
        )}
      </div>

      {picking !== null && (
        <Sheet
          open
          onClose={() => setPicking(null)}
          title={picking < 2 ? 'Pareja 1' : 'Pareja 2'}
          footer={
            slots[picking] ? (
              <Button variant="tertiary" block onClick={clearSlot}>
                Quitar a {names[slots[picking] ?? ''] ?? '?'}
              </Button>
            ) : undefined
          }
        >
          {pickable.length > 0 ? (
            <div className="rank-picker">
              {pickable.map((p) => (
                <button key={p.id} type="button" className="rank-picker__item" onClick={() => choose(p.id)}>
                  <Avatar id={p.id} name={p.name} size={48} me={p.id === myPlayerId} />
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="t-subhead t-center">No quedan jugadores para elegir.</p>
          )}
          {/* un invitado que no está en la lista: se crea acá mismo, sin ir a Perfil › Jugadores */}
          <div className="chips">
            <NewPlayerChip key={picking} onAdded={(pid) => placeNew(picking, pid)} />
          </div>
        </Sheet>
      )}

      {confirmDelete && editing && (
        <Sheet
          open
          onClose={() => setConfirmDelete(false)}
          title="¿Borrar este partido?"
          footer={
            <>
              <Button variant="danger" block loading={removing} onClick={onDelete}>
                Borrar
              </Button>
              <Button variant="tertiary" block onClick={() => setConfirmDelete(false)}>
                Cancelar
              </Button>
            </>
          }
        >
          <p className="t-subhead">Los puntos se recalculan.</p>
        </Sheet>
      )}
    </main>
  )
}
