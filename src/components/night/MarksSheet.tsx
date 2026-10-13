import { ChevronsUpDown } from 'lucide-react'
import { useState } from 'react'
import { useData, type NightCloseOptions } from '../../context/DataContext'
import { money } from '../../lib/format'
import { chargeMonth, nightCharge } from '../../lib/money'
import { defaultMarks, MARK_LABEL, playedFromMarks, type NightMark } from '../../lib/night'
import { membersFor } from '../../lib/priority'
import { monthOf, type PadelEvent } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { Button, Chip, Field, Sheet, Switch } from '../../ui'
import '../../styles/night-sheets.css'
import type { NightInfo } from './useNight'

// "Quiénes jugaron": cada uno marcado explícitamente. Arranca SIEMPRE de lo
// guardado (corrección) o del cupo (primer cierre): nunca recalcula el cupo.

export function MarksSheet({
  night,
  open,
  onClose,
  startOtherCourt = false,
}: {
  night: NightInfo
  open: boolean
  onClose: () => void
  startOtherCourt?: boolean
}) {
  const data = useData()
  const { run, busy } = useAction()
  const { event, names } = night
  const [initialMarks] = useState(() => defaultMarks(event, night.eventSignups, night.lineup.cupo))
  const [marks, setMarks] = useState<Record<string, NightMark>>(initialMarks)
  const [adding, setAdding] = useState(false)
  const [otherCourt, setOtherCourt] = useState(startOtherCourt || Boolean(event.venue))
  const [venue, setVenue] = useState(event.venue ?? '')

  // se respeta lo guardado: un turno perdido no pasa a "a favor" por editar quiénes jugaron
  const opts: NightCloseOptions | undefined = otherCourt
    ? { venue: venue.trim() || 'Otra cancha', aFavor: event.turno !== 'perdido' }
    : event.venue
      ? { venue: null }
      : undefined
  const played = playedFromMarks(marks)
  const pay = useGuestPayments(night, opts, played)

  const ids = Object.keys(marks).sort((a, b) => (names[a] ?? '').localeCompare(names[b] ?? ''))
  // los abonados primero: los invitados viejos se acumulan
  const extra = data.players
    .filter((p) => p.active && !(p.id in marks))
    .sort((a, b) => Number(pay.members.includes(b.id)) - Number(pay.members.includes(a.id)) || a.name.localeCompare(b.name))
  const mark = (pid: string, m: NightMark) => setMarks((prev) => ({ ...prev, [pid]: m }))

  // "Se bajó" solo si de verdad se bajó (y no desaparece al tocar otra opción).
  // Los agregados acá no tienen inscripción: jugaron o no ("No estaba" los saca).
  const optionsFor = (pid: string): NightMark[] => {
    const was = initialMarks[pid]
    if (!was) return ['jugo', 'nada']
    return ['jugo', 'afuera', 'cedio', 'aviso_antes', 'aviso_dia', 'no_show', was === 'baja' ? 'baja' : 'nada']
  }

  const save = () => {
    const n = pay.items.length
    return run(
      async () => {
        await data.finalizeNight(event, marks, opts)
        await pay.register()
        onClose()
      },
      n === 0 ? 'Listo, guardado' : `Listo, guardado · ${n === 1 ? 'pago registrado' : `${n} pagos registrados`}`,
    )
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Quiénes jugaron"
      footer={
        <>
          {played.length > 0 && played.length !== event.cupos && (
            <div className="t-footnote t-center">
              Marcaste {played.length} y la cancha es de {event.cupos}
            </div>
          )}
          <Button variant="primary" size="lg" block disabled={played.length === 0} loading={busy} onClick={save}>
            Guardar · {played.length} jugaron
          </Button>
        </>
      }
    >
      <div className="stack">
        {ids.length > 0 && (
          <div className="card card--flush">
            <div className="list">
              {ids.map((pid) => (
                <MarkRow
                  key={pid}
                  name={names[pid] ?? '?'}
                  value={marks[pid]}
                  options={optionsFor(pid)}
                  onChange={(m) => mark(pid, m)}
                />
              ))}
            </div>
          </div>
        )}
        {adding ? (
          <div className="stack stack--sm">
            <div className="t-footnote">¿Quién más jugó?</div>
            <div className="chips">
              {extra.map((p) => (
                <Chip key={p.id} onClick={() => mark(p.id, 'jugo')}>
                  {p.name}
                </Chip>
              ))}
              <NewPlayerChip onAdded={(id) => mark(id, 'jugo')} />
            </div>
          </div>
        ) : (
          <Button variant="subtle" onClick={() => setAdding(true)}>
            Agregar a alguien que jugó
          </Button>
        )}
      </div>
      <GuestPayments pay={pay} names={names} />
      <div className="stack stack--sm">
        <Switch checked={otherCourt} onChange={setOtherCourt}>
          <span className="t-strong">Se jugó en otra cancha</span>
          <div className="t-footnote">
            Cada uno pagó aparte · {event.turno === 'perdido' ? 'el turno se perdió' : 'el turno queda a favor'}
          </div>
        </Switch>
        {otherCourt && (
          <Field label="¿Dónde?">
            <input
              className="input"
              value={venue}
              maxLength={40}
              placeholder="La Normanda"
              onChange={(e) => setVenue(e.target.value)}
            />
          </Field>
        )}
      </div>
    </Sheet>
  )
}

// ---------------------------------------------------------------------------
// Piezas compartidas con el panel de resultado (ResultSheet).

/** "Juan … Jugó ⌄": cómo terminó cada uno, con el selector nativo del celular */
export function MarkRow({
  name,
  value,
  options,
  onChange,
  label,
}: {
  name: string
  value: NightMark | undefined
  options: NightMark[]
  onChange: (m: NightMark) => void
  /** nombre accesible del selector */
  label?: string
}) {
  return (
    <div className="list-row mark-row">
      <span className="list-row__main">
        <span className="list-row__title">{name}</span>
      </span>
      <span className={`list-row__trailing mark-row__value${value ? '' : ' mark-row__value--empty'}`} aria-hidden>
        {value ? MARK_LABEL[value] : 'Elegir'}
        <ChevronsUpDown size={15} strokeWidth={1.75} />
      </span>
      <select
        className="mark-row__select"
        aria-label={label ?? `Cómo terminó ${name}`}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value as NightMark)}
      >
        {!value && (
          <option value="" disabled>
            Elegir
          </option>
        )}
        {options.map((m) => (
          <option key={m} value={m}>
            {MARK_LABEL[m]}
          </option>
        ))}
      </select>
    </div>
  )
}

/** "+ Nuevo": un invitado en dos toques, sin salir del panel (ni perder el marcador) */
export function NewPlayerChip({ onAdded }: { onAdded: (id: string) => void }) {
  const { addPlayer } = useData()
  const { run, busy } = useAction()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const clean = name.trim()

  if (!open) return <Chip onClick={() => setOpen(true)}>+ Nuevo</Chip>
  return (
    <form
      className="new-player"
      onSubmit={(e) => {
        e.preventDefault()
        if (!clean) return
        void run(async () => {
          // si ya hay alguien con ese nombre (sin tildes ni mayúsculas), lo reusa
          const id = await addPlayer(clean)
          setName('')
          setOpen(false)
          onAdded(id)
        })
      }}
    >
      <input
        className="input"
        value={name}
        maxLength={40}
        placeholder="Nombre"
        aria-label="Nombre del jugador nuevo"
        autoComplete="off"
        autoCapitalize="words"
        autoFocus
        onChange={(e) => setName(e.target.value)}
      />
      <Button type="submit" disabled={!clean} loading={busy}>
        Agregar
      </Button>
    </form>
  )
}

/** la fecha como queda al cerrarla con estas opciones (lo mismo que hace finalizeNight) */
function closedEvent(event: PadelEvent, opts: NightCloseOptions | undefined): PadelEvent {
  const e: PadelEvent = { ...event, status: 'jugada' }
  if (!opts) return e
  if (opts.venue === null) return { ...e, venue: undefined, turno: undefined }
  if (opts.venue) return { ...e, venue: opts.venue, turno: opts.aFavor === false ? 'perdido' : 'a_favor' }
  return e
}

const PAID_AT_COURT = 'Pagó en la cancha'

/**
 * "Pagó en la cancha": los que jugaron sin ser abonados del mes y lo que les
 * toca de la noche. Apagado por defecto (un pago que no pasó ensucia la
 * cuenta). No se ofrece de nuevo al que ya tiene ese pago cargado desde la
 * noche: se mira la cuenta y no "quién figuraba como jugó", porque "Jugaron
 * estos 4" y el cierre automático cierran sin mostrar el switch.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useGuestPayments(night: NightInfo, opts: NightCloseOptions | undefined, played: string[]) {
  const data = useData()
  const { event } = night
  const [paid, setPaid] = useState<Record<string, boolean>>({})
  const members = membersFor(monthOf(event.date), data.abonoMonths)
  const month = chargeMonth(event, data.events)
  // el pago "en la cancha" queda atado a su noche (los viejos, sin noche: del mes, desde ese día)
  const already = data.ledger
    .filter(
      (l) =>
        l.type === 'pago' &&
        l.notes === PAID_AT_COURT &&
        (l.eventId ? l.eventId === event.id : l.month === month && l.date >= night.day),
    )
    .map((l) => l.playerId)
  // el precio del turno cuenta los turnos del mes: con la fecha ya cerrada así
  // (volver de "otra cancha · perdido" al club suma un turno y baja el precio)
  const closed = closedEvent(event, opts)
  const charge = nightCharge(
    closed,
    data.events.map((e) => (e.id === event.id ? closed : e)),
    data.abonoMonths,
  )
  const each = played.length > 0 ? Math.round(charge / played.length) : 0
  const guests = each > 0 ? played.filter((id) => !members.includes(id) && !already.includes(id)) : []
  const items = guests.filter((id) => paid[id]).map((playerId) => ({ playerId, amount: each }))
  return {
    members,
    guests,
    each,
    paid,
    items,
    toggle: (id: string, on: boolean) => setPaid((prev) => ({ ...prev, [id]: on })),
    /** después de cerrar la noche: un solo insert con todos los que pagaron */
    register: () =>
      items.length > 0
        ? data.registerPayments(items, month, PAID_AT_COURT, event.id)
        : Promise.resolve([] as string[]),
  }
}

export function GuestPayments({ pay, names }: { pay: ReturnType<typeof useGuestPayments>; names: Record<string, string> }) {
  if (pay.guests.length === 0) return null
  return (
    <div className="stack stack--sm">
      {pay.guests.map((id) => (
        <Switch key={id} checked={pay.paid[id] ?? false} onChange={(on) => pay.toggle(id, on)}>
          <span className="t-strong">{names[id] ?? '?'}</span>
          <div className="t-footnote">Pagó su noche · {money(pay.each)}</div>
        </Switch>
      ))}
    </div>
  )
}
