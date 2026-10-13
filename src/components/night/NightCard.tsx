import { ChevronRight, MoreHorizontal, Share2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useData } from '../../context/DataContext'
import { dayDiff, hourAR, shiftMonth } from '../../lib/dates'
import { fmtDay, fmtDayName, fmtDayShort, fmtShort, joinNames, monthName, relativeDay } from '../../lib/format'
import { AUTO_CLOSE_NOTE, autoCloseDay, closesByItself, defaultMarks } from '../../lib/night'
import { dayTierLabel, mondayOf } from '../../lib/priority'
import { shareText } from '../../lib/share'
import { monthOf, type Match, type PadelEvent } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { Avatar, Button, Card, EmptyAvatar, IconButton, ProbabilityBar, ScoreBoard, Status, useToast } from '../../ui'
import { DropSheet } from './DropSheet'
import { MarksSheet } from './MarksSheet'
import { NightMenuSheet, type NightMenuAction } from './NightMenuSheet'
import { PairsSheet } from './PairsSheet'
import { ResultSheet } from './ResultSheet'
import { calibratingNote, nightShareText, recoveryOf, teamName, useNight, type NightInfo } from './useNight'
import { FiguraLine, VoteButton } from './VoteBlock'
import { WhySheet } from './WhySheet'

// La tarjeta del jueves: una sola cosa importante por estado, sin textos largos.
// mode: full = la tarjeta entera; compact = la última jugada, debajo de la
// próxima (sin el detalle de afuera/cedió/faltó: está en /fecha); strip = una
// noche que jugué y nadie cerró, como franja arriba de la próxima.
// showTitle: false en /fecha, donde el día ya está en la barra.

type SheetState =
  | { kind: 'none' }
  | { kind: 'drop' }
  | { kind: 'why'; playerId: string }
  | { kind: 'pairs' }
  | { kind: 'result'; match?: Match; otherCourt?: boolean }
  | { kind: 'marks'; otherCourt?: boolean }
  | { kind: 'menu' }

export type NightCardMode = 'full' | 'compact' | 'strip'

/** desde esta hora del día del partido se puede cargar el resultado aunque la lista no esté completa */
const RESULT_FROM_HOUR = 18

export function NightCard({
  event,
  mode = 'full',
  showTitle = true,
}: {
  event: PadelEvent
  mode?: NightCardMode
  showTitle?: boolean
}) {
  const night = useNight(event)
  const data = useData()
  const { show } = useToast()
  const { run, busy } = useAction()
  const [sheet, setSheet] = useState<SheetState>({ kind: 'none' })
  const close = () => setSheet({ kind: 'none' })
  const { phase, names, lineup, day } = night
  const myId = data.myPlayerId

  const share = async () => {
    const r = await shareText(nightShareText(night, data.events, data.abonoMonths))
    if (r === 'copied') show('Copiado para pegar en WhatsApp')
  }

  const openResult = () => setSheet({ kind: 'result', match: night.matches[0] })

  const onMenu = (a: NightMenuAction) => {
    if (a === 'result') openResult()
    else if (a === 'marks') setSheet({ kind: 'marks' })
    else if (a === 'other-court') setSheet({ kind: 'result', match: night.matches[0], otherCourt: true })
  }

  // un toque para el caso común: jugaron los de la lista (lo mismo que
  // "Cerrar" en el panel de marcas sin tocar nada)
  const closeAsListed = () =>
    run(() => data.finalizeNight(event, defaultMarks(event, night.eventSignups, lineup.cupo)), 'Noche cerrada')

  const open = phase === 'abierta' || phase === 'hoy'
  const full = lineup.cupo.length >= event.cupos
  const compact = mode === 'compact'
  const autoDay = autoCloseDay(event)
  const autoNote =
    closesByItself(event, lineup.cupo.length) && night.today < autoDay
      ? `Si nadie la cambia, el lunes ${fmtShort(autoDay)} se cierra sola con esta lista.`
      : null

  // los paneles van siempre en el mismo lugar del árbol: si la tarjeta cambia
  // de modo (p. ej. la franja pasa a "jugada" al guardar), el panel abierto sigue
  const sheets = (
    <>
      {sheet.kind === 'drop' && <DropSheet night={night} open onClose={close} />}
      {sheet.kind === 'why' && <WhySheet night={night} playerId={sheet.playerId} onClose={close} />}
      {sheet.kind === 'pairs' && <PairsSheet night={night} open onClose={close} />}
      {sheet.kind === 'result' && (
        <ResultSheet night={night} open onClose={close} match={sheet.match} startOtherCourt={sheet.otherCourt} />
      )}
      {sheet.kind === 'marks' && <MarksSheet night={night} open onClose={close} startOtherCourt={sheet.otherCourt} />}
      {sheet.kind === 'menu' && (
        <NightMenuSheet night={night} open onClose={close} onPick={onMenu} />
      )}
    </>
  )

  if (mode === 'strip') {
    const stripVerb = night.matches.length ? 'Confirmar' : 'Cargar'
    return (
      <>
        <div className="night-strip">
          <Link to={`/fecha/${event.date}`} className="night-strip__main">
            <span className="night-strip__title truncate">Jugaste el {fmtDayName(day).toLowerCase()}</span>
            <span className="night-strip__sub">¿Cómo salió?</span>
          </Link>
          {/* el nombre accesible empieza con lo que se ve (control por voz) */}
          <Button size="sm" aria-label={`${stripVerb} el resultado del ${fmtDayName(day).toLowerCase()}`} onClick={openResult}>
            {stripVerb}
          </Button>
        </div>
        {sheets}
      </>
    )
  }

  return (
    <>
      <Card hero>
        {/* encabezado: rótulo, fecha y estado; a la derecha solo compartir y ⋯ */}
        <div className="night-head">
          <div className="grow">
            <div className="t-label">{headLabel(night)}</div>
            {compact ? (
              <Link to={`/fecha/${event.date}`} className="night-title-link">
                <h2 className="t-title-3">{fmtDayShort(day)}</h2>
                <ChevronRight size={18} strokeWidth={1.75} aria-hidden />
              </Link>
            ) : (
              showTitle && <h2 className="t-title-2">{fmtDayShort(day)}</h2>
            )}
            <NightMeta night={night} full={full} />
          </div>
          <div className="night-head__actions">
            <IconButton icon={Share2} label="Compartir" onClick={() => void share()} />
            <IconButton icon={MoreHorizontal} label="Más opciones" onClick={() => setSheet({ kind: 'menu' })} />
          </div>
        </div>

        {/* inscripción cerrada: el estado ya dice cuándo abre */}
        {phase === 'proxima' && <div className="t-subhead">El lunes tiene prioridad.</div>}

        {/* abierta / hoy */}
        {open && (
          <>
            <MyStatus
              night={night}
              busy={busy}
              onJoin={() => myId && run(() => data.signUp(event.id, myId), joinToast(night))}
              onDrop={() => setSheet({ kind: 'drop' })}
            />
            <Slots night={night} onTap={(pid) => setSheet({ kind: 'why', playerId: pid })} />
            {lineup.espera.length > 0 && <WaitList night={night} onTap={(pid) => setSheet({ kind: 'why', playerId: pid })} />}
            {full && event.cupos === 4 && <PairsBlock night={night} onChange={() => setSheet({ kind: 'pairs' })} />}
            {/* a la noche se carga aunque la lista no esté completa (el panel completa los lugares) */}
            {phase === 'hoy' && (full || hourAR() >= RESULT_FROM_HOUR) && (
              <Button block onClick={openResult}>
                {night.matches.length ? 'Editar resultado' : 'Cargar resultado'}
              </Button>
            )}
          </>
        )}

        {/* ya se jugó, falta cerrarla */}
        {phase === 'por_cargar' && (
          <>
            <div className="t-title-3">¿Cómo salió?</div>
            {night.matches.length > 0 ? (
              night.matches.map((m) => (
                <ScoreBoard
                  key={m.id}
                  sets={m.sets}
                  teamA={<TeamLabel team="a" ids={m.teamA} names={names} />}
                  teamB={<TeamLabel team="b" ids={m.teamB} names={names} />}
                />
              ))
            ) : (
              <>
                <Roster ids={lineup.cupo} names={names} myId={myId} />
                {night.pairs && night.pWinA !== null && <PairsView night={night} />}
              </>
            )}
            <div className="stack stack--sm">
              <Button variant="primary" size="lg" block onClick={openResult}>
                {night.matches.length ? 'Confirmar resultado' : 'Cargar resultado'}
              </Button>
              {night.matches.length === 0 && full && (
                <Button size="lg" block loading={busy} onClick={closeAsListed}>
                  Jugaron estos {lineup.cupo.length}, sin resultado
                </Button>
              )}
              {night.matches.length === 0 && autoNote && <div className="t-footnote t-center">{autoNote}</div>}
            </div>
            {/* otra cancha / no se jugó: en el menú ⋯ */}
          </>
        )}

        {/* jugada */}
        {phase === 'jugada' && (
          <>
            {night.matches.map((m) => (
              <ScoreBoard
                key={m.id}
                sets={m.sets}
                teamA={<TeamLabel team="a" ids={m.teamA} names={names} />}
                teamB={<TeamLabel team="b" ids={m.teamB} names={names} />}
              />
            ))}
            <NightPeople night={night} compact={compact} />
            {/* se cerró sola: que se vea, y corregirla a un toque (p. ej. una noche
                vieja cerrada con el partido: quien no jugó quedó "Afuera" y puede haber cedido) */}
            {event.notes === AUTO_CLOSE_NOTE && (
              <div className="row spread">
                <span className="t-footnote">
                  {night.matches.length ? 'Se cerró sola con el resultado' : 'Se cerró sola con la lista'}
                </span>
                <Button variant="subtle" size="sm" onClick={() => setSheet({ kind: 'marks' })}>
                  Corregir
                </Button>
              </div>
            )}
            {night.matches.length === 0 && (
              <Button block onClick={openResult}>
                Cargar resultado
              </Button>
            )}
            <FiguraLine night={night} />
            {night.matches.length > 0 && <VoteButton night={night} />}
          </>
        )}

        {/* suspendida */}
        {phase === 'suspendida' && <SuspendedInfo night={night} />}
      </Card>
      {sheets}
    </>
  )
}

// ---------------------------------------------------------------------------

function headLabel(night: NightInfo): string {
  if (night.event.recovers) return 'Partido extra'
  const rel = relativeDay(night.day, night.today)
  if (rel === 'Hoy' || rel === 'Mañana' || rel === 'Ayer') return rel
  const diff = dayDiff(night.day, night.today)
  if (diff > 1 && diff < 7) return `En ${diff} días`
  if (diff >= 7) return 'Próxima'
  if (diff > -7) return `Hace ${-diff} días`
  return 'Pasada'
}

/** inscripción abierta y yo anotado: mi estado ya lo dice y los lugares muestran cuántos van */
const hidesStatus = (night: NightInfo) =>
  (night.phase === 'abierta' || night.phase === 'hoy') && (night.me.kind === 'adentro' || night.me.kind === 'espera')

/** estado (punto + texto) y, en la misma línea, lo que cambió: otro día, otra cancha */
function NightMeta({ night, full }: { night: NightInfo; full: boolean }) {
  const { event } = night
  const ctx: string[] = []
  if (event.playDate) ctx.push(`Era el ${fmtShort(event.date)}`)
  if (event.venue) ctx.push(`${event.venue}, pagaron aparte`)
  const hideStatus = hidesStatus(night)
  if (hideStatus && ctx.length === 0) return null
  return (
    <div className="night-meta">
      {!hideStatus && <NightStatus night={night} full={full} />}
      {ctx.length > 0 && (
        <span className="t-footnote">
          {!hideStatus && '· '}
          {ctx.join(' · ')}
        </span>
      )}
    </div>
  )
}

function NightStatus({ night, full }: { night: NightInfo; full: boolean }) {
  switch (night.phase) {
    case 'proxima':
      return <Status>Anotarse desde el lun {fmtShort(mondayOf(night.event.date))}</Status>
    case 'abierta':
    case 'hoy':
      // una sola línea de estado: si estoy anotado, la dice MyStatus
      if (hidesStatus(night)) return null
      // neutro: el único color de la tarjeta es el mío ("Estás adentro" / "En espera")
      return full ? (
        <Status>Completo</Status>
      ) : (
        <Status>
          {night.lineup.cupo.length} de {night.event.cupos}
          <span className="sr-only"> anotados</span>
        </Status>
      )
    case 'por_cargar':
      return <Status tone="warning">{night.matches.length ? 'Falta confirmar' : 'Falta el resultado'}</Status>
    case 'jugada':
      // neutro: no queda nada por hacer
      return <Status>Jugada</Status>
    case 'suspendida':
      return <Status tone="warning">Suspendida</Status>
  }
}

function joinToast(night: NightInfo): string {
  const sim = night.ifIJoin
  if (!sim) return 'Anotado'
  if (!sim.inCupo) return `Anotado · en espera ${sim.position}º`
  return sim.firm ? 'Anotado · jugás' : 'Anotado · por ahora entrás'
}

function MyStatus({
  night,
  busy,
  onJoin,
  onDrop,
}: {
  night: NightInfo
  busy: boolean
  onJoin: () => void
  onDrop: () => void
}) {
  const { me } = night
  const myId = useData().myPlayerId
  if (me.kind === 'fuera') {
    const sim = night.ifIJoin
    return (
      <div className="stack stack--sm">
        <Button variant="primary" size="lg" block loading={busy} onClick={onJoin}>
          Me anoto
        </Button>
        {sim && (
          <div className="t-footnote t-center">
            {sim.inCupo ? (sim.firm ? 'Entrás' : 'Entrás por ahora') : `Quedarías en espera · ${sim.position}º`}
          </div>
        )}
      </div>
    )
  }
  if (me.kind === 'adentro') {
    return (
      <div className="stack stack--sm">
        <div className="row spread">
          <Status tone="positive" large>
            {night.firm ? 'Estás adentro' : 'Adentro por ahora'}
          </Status>
          <Button variant="subtle" size="sm" onClick={onDrop}>
            Me bajo
          </Button>
        </div>
        {/* por qué todavía se puede mover, sin nombrar a nadie */}
        {night.risk === 'hoy' && <div className="t-footnote">Hasta la medianoche te puede pasar alguien que se anote hoy.</div>}
        {night.risk === 'abonado' && <div className="t-footnote">Si se anota un abonado, te pasa.</div>}
      </div>
    )
  }
  if (me.kind === 'espera') {
    return (
      <div className="stack stack--sm">
        <div className="row spread">
          <Status tone="warning" large>
            En espera · {me.position}º
          </Status>
          <Button variant="subtle" size="sm" onClick={onDrop}>
            Me bajo
          </Button>
        </div>
        <div className="t-footnote">{waitReason(night, myId, me.position)}</div>
      </div>
    )
  }
  return null
}

/** el criterio que decidió: comparación con el último que entra. n = mi lugar en la espera */
function waitReason(night: NightInfo, myId: string | null, n: number): string {
  // el 2º en espera necesita que se bajen 2
  const enters = n === 1 ? 'Si alguien se baja, entrás.' : `Si se bajan ${n}, entrás.`
  const last = night.lineup.cupo[night.lineup.cupo.length - 1]
  if (!myId || !last || !night.scores[myId] || !night.scores[last]) return enters
  const a = night.scores[myId]
  const b = night.scores[last]
  if (a.tierAbonado !== b.tierAbonado) return 'Los abonados entran primero.'
  if (a.dayTier !== b.dayTier) return `Los que se anotaron el ${dayTierLabel(b.dayTier)} van primero.`
  if (a.score !== b.score) return `${night.names[last]} suma ${b.score} y vos ${a.score}. ${enters}`
  return `Desempate. ${enters}`
}

function Slots({ night, onTap }: { night: NightInfo; onTap: (pid: string) => void }) {
  const { lineup, names, event } = night
  const { myPlayerId } = useData()
  return (
    <div className="slots">
      {Array.from({ length: event.cupos }, (_, i) => {
        const pid = lineup.cupo[i]
        return pid ? (
          <button key={pid} type="button" className="slot" onClick={() => onTap(pid)}>
            <Avatar id={pid} name={names[pid] ?? '?'} size={48} me={pid === myPlayerId} />
            <span className="slot__name truncate">{names[pid] ?? '?'}</span>
          </button>
        ) : (
          <div key={`e${i}`} className="slot slot--empty">
            <EmptyAvatar size={48} />
            <span className="slot__name">Libre</span>
          </div>
        )
      })}
    </div>
  )
}

/** la espera en orden (es justamente quién entra): número + nombre, sin avatar */
function WaitList({ night, onTap }: { night: NightInfo; onTap: (pid: string) => void }) {
  const { myPlayerId } = useData()
  return (
    <div className="stack stack--sm">
      <div className="t-label">En espera</div>
      <ol className="wait-list">
        {night.lineup.espera.map((pid, i) => {
          const name = night.names[pid] ?? '?'
          return (
            <li key={pid}>
              <button
                type="button"
                className={`wait-row${pid === myPlayerId ? ' wait-row--me' : ''}`}
                aria-label={`${name}${pid === myPlayerId ? ' (vos)' : ''}, ${i + 1}º en espera`}
                onClick={() => onTap(pid)}
              >
                <span className="wait-row__pos num" aria-hidden>
                  {i + 1}
                </span>
                <span className="wait-row__name truncate">{name}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function PairsView({ night }: { night: NightInfo }) {
  if (!night.pairs || night.pWinA === null) return null
  const pA = Math.round(night.pWinA * 100)
  return (
    <div className="stack stack--sm">
      <div className="row spread">
        <TeamLabel team="a" ids={night.pairs[0]} names={night.names} />
        <span className="t-strong num">{pA}%</span>
      </div>
      <ProbabilityBar pA={night.pWinA} />
      <div className="row spread">
        <TeamLabel team="b" ids={night.pairs[1]} names={night.names} />
        <span className="t-strong num">{100 - pA}%</span>
      </div>
    </div>
  )
}

function PairsBlock({ night, onChange }: { night: NightInfo; onChange: () => void }) {
  const { computed } = useData()
  // con pocos partidos el % es una aproximación: se dice quién la hace dudosa
  const calibrating = night.pairs && calibratingNote(night.pairs.flat(), computed, night.names)
  if (!night.pairs) {
    return (
      <Button block onClick={onChange}>
        Armar parejas
      </Button>
    )
  }
  return (
    <div className="stack stack--sm">
      <div className="row spread">
        <span className="t-label">Parejas · pronóstico</span>
        <Button variant="subtle" size="sm" onClick={onChange}>
          Cambiar
        </Button>
      </div>
      <PairsView night={night} />
      {calibrating && <div className="t-footnote">{calibrating}</div>}
    </div>
  )
}

function Roster({ ids, names, myId }: { ids: string[]; names: Record<string, string>; myId: string | null }) {
  if (ids.length === 0) return null
  return (
    <div className="row row--sm row--wrap">
      {ids.map((id) => (
        <span key={id} className="row row--sm roster-item">
          <Avatar id={id} name={names[id] ?? '?'} size={28} me={id === myId} />
          <span className="t-subhead">{names[id]}</span>
        </span>
      ))}
    </div>
  )
}

function TeamLabel({ team, ids, names }: { team: 'a' | 'b'; ids: readonly string[]; names: Record<string, string> }) {
  return (
    <span className="row row--sm grow team-label">
      <span className={`team-dot team-dot--${team}`} aria-hidden />
      <span className="truncate">{teamName(ids, names)}</span>
    </span>
  )
}

function NightPeople({ night, compact }: { night: NightInfo; compact: boolean }) {
  const n = (ids: string[]) => joinNames(ids.map((id) => night.names[id] ?? '?'))
  const lines: string[] = []
  if (night.matches.length === 0 && night.played.length) lines.push(`Jugaron ${n(night.played)}`)
  if (!compact) {
    if (night.outIds.length) lines.push(`Afuera: ${n(night.outIds)}`)
    if (night.cededIds.length) lines.push(`Cedió: ${n(night.cededIds)}`)
    if (night.noShowIds.length) lines.push(`Faltó: ${n(night.noShowIds)}`)
  }
  if (lines.length === 0) return null
  return (
    <div className="stack stack--sm">
      {lines.map((l) => (
        <div key={l} className="t-footnote">
          {l}
        </div>
      ))}
    </div>
  )
}

function SuspendedInfo({ night }: { night: NightInfo }) {
  const rec = recoveryOf(night.event, useData().events)
  const next = monthName(shiftMonth(monthOf(night.event.date), 1))
  let text = 'El turno se perdió'
  if (rec) text = `Se recupera el ${fmtDay(rec.playDate ?? rec.date)}`
  else if (night.event.turno === 'a_favor') text = `Turno a favor · se descuenta en ${next}`
  return <div className="t-subhead">{text}</div>
}
