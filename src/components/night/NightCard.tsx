import {
  CalendarClock,
  Check,
  CloudRain,
  Hourglass,
  Lock,
  MapPin,
  MoreHorizontal,
  Share2,
  Shuffle,
  Trophy,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useData } from '../../context/DataContext'
import { dayDiff, shiftMonth } from '../../lib/dates'
import { fmtDay, fmtShort, joinNames, monthName, relativeDay } from '../../lib/format'
import { dayTierLabel, mondayOf } from '../../lib/priority'
import { APP_URL, shareText } from '../../lib/share'
import { monthOf, type Match, type PadelEvent } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { Avatar, Button, Card, EmptyAvatar, IconButton, Pill, ProbabilityBar, ScoreBoard, useToast } from '../../ui'
import { DropSheet } from './DropSheet'
import { MarksSheet } from './MarksSheet'
import { NightMenuSheet, type NightMenuAction } from './NightMenuSheet'
import { PairsSheet } from './PairsSheet'
import { ResultSheet } from './ResultSheet'
import { teamName, useNight, type NightInfo } from './useNight'
import { FiguraLine, VoteButton } from './VoteBlock'
import { WhySheet } from './WhySheet'

// La tarjeta del jueves: una sola cosa importante por estado, sin textos largos.

type SheetState =
  | { kind: 'none' }
  | { kind: 'drop' }
  | { kind: 'why'; playerId: string }
  | { kind: 'pairs' }
  | { kind: 'result'; match?: Match; otherCourt?: boolean }
  | { kind: 'marks'; otherCourt?: boolean }
  | { kind: 'menu' }

export function NightCard({ event }: { event: PadelEvent }) {
  const night = useNight(event)
  const data = useData()
  const { show } = useToast()
  const { run, busy } = useAction()
  const [sheet, setSheet] = useState<SheetState>({ kind: 'none' })
  const close = () => setSheet({ kind: 'none' })
  const { phase, names, lineup, day } = night
  const myId = data.myPlayerId

  const share = async () => {
    const r = await shareText(shareMessage(night))
    if (r === 'copied') show('Copiado para pegar en WhatsApp')
  }

  const onMenu = (a: NightMenuAction) => {
    if (a === 'share') void share()
    else if (a === 'result') setSheet({ kind: 'result', match: night.matches[0] })
    else if (a === 'marks') setSheet({ kind: 'marks' })
    else if (a === 'other-court') setSheet({ kind: 'result', match: night.matches[0], otherCourt: true })
  }

  const open = phase === 'abierta' || phase === 'hoy'
  const full = lineup.cupo.length >= event.cupos

  return (
    <Card hero>
      {/* encabezado */}
      <div className="row spread night-head">
        <div className="grow">
          <div className="t-footnote">{headLabel(night)}</div>
          <h2 className="t-title-2">{fmtDay(day)}</h2>
        </div>
        <div className="row row--sm">
          <StatusPill night={night} full={full} />
          {(open || phase === 'jugada') && <IconButton icon={Share2} label="Compartir" onClick={() => void share()} />}
          <IconButton icon={MoreHorizontal} label="Más opciones" onClick={() => setSheet({ kind: 'menu' })} />
        </div>
      </div>
      <ContextLine night={night} />

      {/* inscripción cerrada */}
      {phase === 'proxima' && (
        <div className="row row--sm t-subhead">
          <Lock size={16} aria-hidden /> La inscripción abre el lunes {fmtShort(mondayOf(event.date))}
        </div>
      )}

      {/* abierta / hoy */}
      {open && (
        <>
          <MyStatus night={night} busy={busy} onJoin={() => myId && run(() => data.signUp(event.id, myId), joinToast(night))} onDrop={() => setSheet({ kind: 'drop' })} />
          <Slots night={night} onTap={(pid) => setSheet({ kind: 'why', playerId: pid })} />
          {lineup.espera.length > 0 && (
            <WaitList night={night} onTap={(pid) => setSheet({ kind: 'why', playerId: pid })} />
          )}
          {full && event.cupos === 4 && <PairsBlock night={night} onChange={() => setSheet({ kind: 'pairs' })} />}
          {phase === 'hoy' && full && (
            <Button variant="tonal" icon={Trophy} block onClick={() => setSheet({ kind: 'result', match: night.matches[0] })}>
              {night.matches.length ? 'Editar resultado' : 'Cargar resultado'}
            </Button>
          )}
        </>
      )}

      {/* ya se jugó, falta el resultado */}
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
              <Roster ids={event.status === 'jugada' ? night.played : lineup.cupo} names={names} myId={myId} />
              {night.pairs && night.pWinA !== null && <PairsView night={night} />}
            </>
          )}
          <Button
            variant="primary"
            size="lg"
            icon={Trophy}
            block
            onClick={() => setSheet({ kind: 'result', match: night.matches[0] })}
          >
            {night.matches.length ? 'Confirmar resultado' : 'Cargar resultado'}
          </Button>
          <div className="row spread">
            <Button
              variant="tertiary"
              icon={MapPin}
              onClick={() => setSheet({ kind: 'result', match: night.matches[0], otherCourt: true })}
            >
              Otra cancha
            </Button>
            <Button variant="tertiary" icon={CloudRain} onClick={() => setSheet({ kind: 'menu' })}>
              No se jugó
            </Button>
          </div>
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
          {night.matches.length === 0 && (
            <Button variant="tonal" icon={Trophy} block onClick={() => setSheet({ kind: 'result', match: night.matches[0] })}>
              Cargar resultado
            </Button>
          )}
          <NightPeople night={night} />
          <FiguraLine night={night} />
          {night.matches.length > 0 && <VoteButton night={night} />}
        </>
      )}

      {/* suspendida */}
      {phase === 'suspendida' && <SuspendedInfo night={night} />}

      {/* paneles */}
      {sheet.kind === 'drop' && <DropSheet night={night} open onClose={close} />}
      {sheet.kind === 'why' && <WhySheet night={night} playerId={sheet.playerId} onClose={close} />}
      {sheet.kind === 'pairs' && <PairsSheet night={night} open onClose={close} />}
      {sheet.kind === 'result' && (
        <ResultSheet night={night} open onClose={close} match={sheet.match} startOtherCourt={sheet.otherCourt} />
      )}
      {sheet.kind === 'marks' && <MarksSheet night={night} open onClose={close} startOtherCourt={sheet.otherCourt} />}
      {sheet.kind === 'menu' && <NightMenuSheet night={night} open onClose={close} onPick={onMenu} />}
    </Card>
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

function StatusPill({ night, full }: { night: NightInfo; full: boolean }) {
  switch (night.phase) {
    case 'proxima':
      return <Pill icon={Lock}>Abre lun {fmtShort(mondayOf(night.event.date))}</Pill>
    case 'abierta':
    case 'hoy':
      return full ? (
        <Pill tone="positive">Completo</Pill>
      ) : (
        <Pill tone="accent">
          Juegan {night.lineup.cupo.length}/{night.event.cupos}
        </Pill>
      )
    case 'por_cargar':
      return (
        <Pill tone="warning" icon={Hourglass}>
          Falta resultado
        </Pill>
      )
    case 'jugada':
      return (
        <Pill tone="positive" icon={Check}>
          Jugada
        </Pill>
      )
    case 'suspendida':
      return (
        <Pill tone="warning" icon={CloudRain}>
          Suspendida
        </Pill>
      )
  }
}

function ContextLine({ night }: { night: NightInfo }) {
  const { event } = night
  const items: ReactNode[] = []
  if (event.playDate)
    items.push(
      <Pill key="pd" tone="info" icon={CalendarClock}>
        Era el {fmtShort(event.date)}
      </Pill>,
    )
  if (event.venue)
    items.push(
      <Pill key="v" tone="info" icon={MapPin}>
        {event.venue} · pagaron aparte
      </Pill>,
    )
  if (items.length === 0) return null
  return <div className="row row--sm row--wrap">{items}</div>
}

function joinToast(night: NightInfo): string {
  if (!night.ifIJoin) return '¡Anotado!'
  return night.ifIJoin.inCupo ? '¡Anotado! Jugás' : `Anotado · en espera ${night.ifIJoin.position}º`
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
    return (
      <div className="stack stack--sm">
        <Button variant="primary" size="lg" block loading={busy} onClick={onJoin}>
          Me anoto
        </Button>
        {night.ifIJoin && (
          <div className="t-footnote t-center">
            {night.ifIJoin.inCupo ? 'Entrás' : `Quedarías en espera · ${night.ifIJoin.position}º`}
          </div>
        )}
      </div>
    )
  }
  if (me.kind === 'adentro') {
    return (
      <div className="row spread">
        <Pill tone="positive" icon={Check} large>
          Estás adentro
        </Pill>
        <Button variant="tertiary" size="sm" onClick={onDrop}>
          Me bajo
        </Button>
      </div>
    )
  }
  if (me.kind === 'espera') {
    return (
      <div className="stack stack--sm">
        <div className="row spread">
          <Pill tone="warning" icon={Hourglass} large>
            En espera · {me.position}º
          </Pill>
          <Button variant="tertiary" size="sm" onClick={onDrop}>
            Me bajo
          </Button>
        </div>
        <div className="t-footnote">{waitReason(night, myId)}</div>
      </div>
    )
  }
  return null
}

/** el criterio que decidió: comparación con el último que entra */
function waitReason(night: NightInfo, myId: string | null): string {
  const last = night.lineup.cupo[night.lineup.cupo.length - 1]
  if (!myId || !last || !night.scores[myId] || !night.scores[last]) return 'Si alguien se baja, entrás.'
  const a = night.scores[myId]
  const b = night.scores[last]
  if (a.tierAbonado !== b.tierAbonado) return 'Los abonados entran primero.'
  if (a.dayTier !== b.dayTier) return `Los que se anotaron el ${dayTierLabel(b.dayTier)} van primero.`
  if (a.score !== b.score) return `${night.names[last]} suma ${b.score} y vos ${a.score}. Si alguien se baja, entrás.`
  return 'Desempate. Si alguien se baja, entrás.'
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

function WaitList({ night, onTap }: { night: NightInfo; onTap: (pid: string) => void }) {
  return (
    <div className="stack stack--sm">
      <div className="t-footnote">En espera</div>
      <div className="chips">
        {night.lineup.espera.map((pid, i) => (
          <button key={pid} type="button" className="chip chip--avatar" onClick={() => onTap(pid)}>
            <Avatar id={pid} name={night.names[pid] ?? '?'} size={28} />
            {i + 1}º {night.names[pid]}
          </button>
        ))}
      </div>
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
  if (!night.pairs) {
    return (
      <Button variant="tonal" icon={Shuffle} block onClick={onChange}>
        Armar parejas
      </Button>
    )
  }
  return (
    <div className="stack stack--sm">
      <div className="row spread">
        <span className="t-footnote">Parejas · pronóstico</span>
        <Button variant="tertiary" size="sm" onClick={onChange}>
          Cambiar
        </Button>
      </div>
      <PairsView night={night} />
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

function NightPeople({ night }: { night: NightInfo }) {
  const n = (ids: string[]) => joinNames(ids.map((id) => night.names[id] ?? '?'))
  const lines: string[] = []
  if (night.matches.length === 0 && night.played.length) lines.push(`Jugaron ${n(night.played)}`)
  if (night.outIds.length) lines.push(`Afuera: ${n(night.outIds)}`)
  if (night.cededIds.length) lines.push(`Cedió: ${n(night.cededIds)}`)
  if (night.noShowIds.length) lines.push(`Faltó: ${n(night.noShowIds)}`)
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
  const { events } = useData()
  const rec = events.find((e) => e.recovers === night.event.id && e.status !== 'cancelada')
  const next = monthName(shiftMonth(monthOf(night.event.date), 1))
  let text = 'El turno se perdió'
  if (rec) text = `Se recupera el ${fmtDay(rec.playDate ?? rec.date)}`
  else if (night.event.turno === 'a_favor') text = `Turno a favor · se descuenta en ${next}`
  return <div className="t-subhead">{text}</div>
}

// ---------------------------------------------------------------------------

function shareMessage(night: NightInfo): string {
  const { names, lineup, event } = night
  const n = (ids: string[]) => joinNames(ids.map((id) => names[id] ?? '?'))
  const link = `${APP_URL}/fecha/${event.date}`
  const head = `🎾 ${fmtDay(night.day)}`
  if (night.phase === 'jugada' && night.matches[0]) {
    const m = night.matches[0]
    const score = m.sets.map((s) => `${s.a}-${s.b}`).join(' ')
    return `${head}\n${teamName(m.teamA, names)} ${score} ${teamName(m.teamB, names)}\n${link}`
  }
  if (night.phase === 'jugada') {
    const lines = [head]
    if (night.played.length) lines.push(`Jugaron: ${n(night.played)}`)
    if (night.outIds.length) lines.push(`Afuera: ${n(night.outIds)}`)
    if (event.venue) lines.push(`En ${event.venue}`)
    lines.push(link)
    return lines.join('\n')
  }
  const lines = [head]
  if (lineup.cupo.length) lines.push(`Juegan: ${n(lineup.cupo)}`)
  const free = event.cupos - lineup.cupo.length
  if (free > 0) lines.push(`Falta${free === 1 ? '' : 'n'} ${free}`)
  if (lineup.espera.length) lines.push(`En espera: ${n(lineup.espera)}`)
  if (night.pairs) lines.push(`Parejas: ${teamName(night.pairs[0], names)} vs ${teamName(night.pairs[1], names)}`)
  lines.push(link)
  return lines.join('\n')
}
