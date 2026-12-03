import { ChevronsUpDown } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useData, type NightCloseOptions } from '../../context/DataContext'
import { money } from '../../lib/format'
import { nightPrice } from '../../lib/pozo'
import { defaultMarks, MARK_LABEL, playedFromMarks, type NightMark } from '../../lib/night'
import { membersFor } from '../../lib/priority'
import { monthOf, type PadelEvent } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { Button, Chip, Field, Sheet, Switch } from '../../ui'
import '../../styles/night-sheets.css'
import type { NightInfo } from './useNight'

// "Quiénes jugaron": cada uno marcado explícitamente. Arranca SIEMPRE de lo
// guardado (corrección) o del cupo (primer cierre): nunca recalcula el cupo.
// Al abrir relee del servidor (un teléfono que quedó atrás cerraría con una
// lista vieja): lo que llega se suma debajo de lo que ya se tocó acá.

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
  const { refresh } = data
  useEffect(() => {
    void refresh()
  }, [refresh])
  // lo guardado (o el cupo), siempre al día; encima, lo que se cambió en este panel
  const initialMarks = defaultMarks(event, night.eventSignups, night.lineup.cupo)
  const [edits, setEdits] = useState<Record<string, NightMark>>({})
  // Con el resultado cargado (una cancha), quiénes jugaron lo dice el partido:
  // cambiarlo acá dejaba a la prioridad y la plata diciendo una cosa y al
  // ranking otra. Esos 4 quedan fijos en "Jugó" y nadie más puede pasar a
  // "Jugó"; lo demás (cedió, faltó, avisó) se corrige como siempre. Para
  // cambiar a un jugador está "Editar resultado", que mueve las dos cosas.
  const inMatch = event.cupos === 4 ? night.matches.flatMap((m) => [...m.teamA, ...m.teamB]) : []
  const locked = inMatch.length > 0
  const marks: Record<string, NightMark> = {
    ...initialMarks,
    ...edits,
    ...Object.fromEntries(inMatch.map((id) => [id, 'jugo' as const])),
  }
  const dirty = Object.keys(edits).length > 0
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
  const mark = (pid: string, m: NightMark) => setEdits((prev) => ({ ...prev, [pid]: m }))

  // "Se bajó" solo si de verdad se bajó o dejó su lugar (y no desaparece al
  // tocar otra opción): un "Cedió" que en realidad no podía ir se corrige a
  // "Se bajó" con la hora en que lo dejó (con reemplazo, ni suma ni resta).
  // Los agregados acá no tienen inscripción: jugaron, quedaron afuera (estaban
  // disponibles y su inscripción se perdió) o no ("No estaba" los saca).
  const optionsFor = (pid: string): NightMark[] => {
    if (inMatch.includes(pid)) return ['jugo']
    const was = initialMarks[pid]
    if (!was) return locked ? ['afuera', 'nada'] : ['jugo', 'afuera', 'nada']
    const all: NightMark[] = [
      'jugo',
      'afuera',
      'cedio',
      ...(was === 'baja' || was === 'cedio' ? (['baja'] as const) : []),
      'aviso_antes',
      'aviso_dia',
      'no_show',
      ...(was === 'baja' ? [] : (['nada'] as const)),
    ]
    // con resultado, "Jugó" queda solo para quien ya figura así (para poder sacárselo)
    return locked && was !== 'jugo' ? all.filter((m) => m !== 'jugo') : all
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
      keepOpen={dirty}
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
        {locked && (
          <div className="t-footnote">
            Jugaron los del resultado cargado. Para cambiar a alguno, editá el resultado.
          </div>
        )}
        {adding ? (
          <div className="stack stack--sm">
            <div className="t-footnote">{locked ? '¿Quién más quedó afuera?' : '¿Quién más jugó?'}</div>
            <div className="chips">
              {extra.map((p) => (
                <Chip key={p.id} onClick={() => mark(p.id, locked ? 'afuera' : 'jugo')}>
                  {p.name}
                </Chip>
              ))}
              {!locked && <NewPlayerChip onAdded={(id) => mark(id, 'jugo')} />}
            </div>
          </div>
        ) : (
          <Button variant="subtle" onClick={() => setAdding(true)}>
            {locked ? 'Agregar a alguien que quedó afuera' : 'Agregar a alguien'}
          </Button>
        )}
      </div>
      <GuestPayments pay={pay} names={names} />
      <div className="stack stack--sm">
        <Switch checked={otherCourt} onChange={setOtherCourt}>
          <span className="t-strong">Se jugó en otra cancha</span>
          <div className="t-footnote">
            Cada uno pagó aparte · {event.turno === 'perdido' ? 'el turno se perdió' : 'el turno queda para otro jueves'}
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
export function NewPlayerChip({ onAdded }: { onAdded: (id: string, name: string) => void }) {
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
          // el nombre va con el id: quien lo recibe todavía no ve al jugador nuevo en sus datos
          onAdded(id, clean)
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
 * "Me pagó su noche": los que jugaron sin ser abonados y lo que les toca de
 * la noche. Apagado por defecto (un pago que no pasó ensucia la cuenta). La
 * plata se la lleva quien cierra la noche: queda anotado que la tiene (ver
 * lib/pozo.ts, "plata que pasa de una persona a otra"). No se ofrece de nuevo
 * al que ya tiene un pago cargado para esta noche.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useGuestPayments(night: NightInfo, opts: NightCloseOptions | undefined, played: string[]) {
  const data = useData()
  const { event } = night
  const me = data.myPlayerId
  const [paid, setPaid] = useState<Record<string, boolean>>({})
  const members = membersFor(monthOf(event.date), data.abonoMonths)
  // ya pagó: tiene un pago cargado para esta noche, o la noche ya se le cobró y no debe nada
  // (lo saldaron después, desde Plata)
  const billed = data.money.nights.some((n) => n.event.id === event.id && n.each > 0)
  const already = [
    ...data.ledger.filter((l) => l.type !== 'consumo' && l.amount > 0 && l.eventId === event.id).map((l) => l.playerId),
    ...(billed ? played.filter((id) => (data.money.balances[id] ?? 0) > -1) : []),
  ]
  // el precio del turno que usa esta noche, con la fecha ya cerrada así (en otra cancha no usa turno)
  const charge = nightPrice(closedEvent(event, opts), data.money)
  const each = played.length > 0 ? Math.round(charge / played.length) : 0
  const guests = each > 0 ? played.filter((id) => !members.includes(id) && !already.includes(id)) : []
  const items = guests.filter((id) => paid[id]).map((playerId) => ({ playerId, amount: each }))
  return {
    members,
    guests,
    each,
    paid,
    items,
    /** a quién le pagan: a quien está cerrando la noche */
    me,
    toggle: (id: string, on: boolean) => setPaid((prev) => ({ ...prev, [id]: on })),
    /** después de cerrar la noche: anota los pagos de los invitados */
    register: async () => {
      const ids: string[] = []
      for (const item of items) {
        if (me && me !== item.playerId) ids.push(...(await data.registerTransfer(item.playerId, me, item.amount, event.id)))
        else ids.push(...(await data.registerPayments([item], PAID_AT_COURT, event.id)))
      }
      return ids
    },
  }
}

export function GuestPayments({ pay, names }: { pay: ReturnType<typeof useGuestPayments>; names: Record<string, string> }) {
  if (pay.guests.length === 0) return null
  return (
    <div className="stack stack--sm">
      {pay.guests.map((id) => (
        <Switch key={id} checked={pay.paid[id] ?? false} onChange={(on) => pay.toggle(id, on)}>
          <span className="t-strong">{names[id] ?? '?'}</span>
          <div className="t-footnote num">
            {pay.me && pay.me !== id ? 'Me pagó su noche' : 'Pagó su noche'} · {money(pay.each)}
          </div>
        </Switch>
      ))}
    </div>
  )
}
