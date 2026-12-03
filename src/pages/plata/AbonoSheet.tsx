import { Minus, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useData } from '../../context/DataContext'
import { shiftMonth } from '../../lib/dates'
import { money, monthName } from '../../lib/format'
import { nextAbonoMonth, weekdaysOfMonth, type Lot } from '../../lib/pozo'
import { effectiveDate, monthOf } from '../../lib/types'
import { Button, Chip, Field, IconButton, MoneyInput, Sheet } from '../../ui'
import type { PlataView } from './usePlata'
import { useSheetAction } from './useSheetAction'

// Cargar (o corregir) una compra de turnos: el abono de un mes, o una sola
// cancha. Va lo que cobró el club y cuántos turnos fueron; quién puso la
// plata se registra después ("Registrar pagos").

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export type AbonoDraft = { month?: string; turns?: number }

export function AbonoSheet({
  view,
  lot,
  draft,
  onClose,
  onSaved,
}: {
  view: PlataView
  /** abre corrigiendo esa compra */
  lot?: Lot
  /** abre una compra nueva con esos valores (p. ej. 1 turno para una noche sin pagar) */
  draft?: AbonoDraft
  onClose: () => void
  /** después de guardar: `isNew` si es una compra nueva (sigue "¿quién puso?") */
  onSaved: (isNew: boolean) => void
}) {
  const data = useData()
  const { go, busy, error } = useSheetAction()
  const weekday = data.group?.abonoWeekday ?? null
  const cupos = data.group?.abonoCupos ?? 4
  const today = view.today

  // el mes que toca pagar: el de la primera fecha sin turno pago (o el del próximo jueves)
  // primero lo que ya se jugó sin pagar; después, la primera fecha por venir sin turno
  const firstUnpaid = view.state.unpaid[0]
  const suggested = firstUnpaid
    ? monthOf(firstUnpaid.event.date)
    : view.cover.nextUnpaid
      ? monthOf(view.cover.nextUnpaid.date)
      : nextAbonoMonth(data.events, today)
  const [month, setMonth] = useState(lot?.month ?? draft?.month ?? suggested)
  const months = useMemo(() => {
    const base = today.slice(0, 7)
    return [...new Set([lot?.month, draft?.month, base, shiftMonth(base, 1), suggested].filter((m): m is string => Boolean(m)))].sort()
  }, [lot, draft, suggested, today])

  // cuántos turnos hacen falta en ese mes: las noches ya jugadas sin pagar +
  // los jueves por venir que el pozo no cubre
  const needed = (m: string) => {
    const unpaid = view.state.unpaid.filter((n) => monthOf(n.event.date) === m).length
    const covered = new Set(view.cover.covered.map((e) => e.id))
    const open = data.events.filter(
      (e) =>
        e.kind === 'abono' &&
        (e.status === 'abierta' || e.status === 'confirmada') &&
        monthOf(e.date) === m &&
        effectiveDate(e) >= today &&
        !covered.has(e.id),
    )
    // las fechas se crean de a 5 por delante: los jueves que todavía no existen también cuentan
    const missing =
      weekday == null
        ? 0
        : weekdaysOfMonth(m, weekday).filter((d) => d >= today && !data.events.some((e) => e.kind === 'abono' && e.date === d)).length
    return Math.max(1, unpaid + open.length + missing)
  }

  const [turnsEdit, setTurnsEdit] = useState<number | null>(lot?.turns ?? draft?.turns ?? null)
  const turns = turnsEdit ?? needed(month)
  const [cost, setCost] = useState<number | null>(lot?.cost ?? null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const price = cost && turns > 0 ? cost / turns : 0
  const tooFew = Boolean(lot && turns < lot.used)
  const repricesPlayed = Boolean(lot && lot.used > 0 && price > 0 && Math.round(price) !== Math.round(lot.price))
  const leftover = view.state.pool.turns

  const save = async () => {
    if (!cost || cost <= 0 || turns <= 0 || tooFew) return
    if (await go(() => data.savePurchase({ id: lot?.id, month, turns, cost }), lot ? 'Compra corregida' : 'Compra cargada'))
      onSaved(!lot)
  }

  const remove = async () => {
    if (!lot) return
    if (await go(() => data.removePurchase(lot.id), 'Compra borrada')) onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={lot ? 'Corregir compra' : 'Pagamos turnos'}
      footer={
        <>
          {error && (
            <p className="t-footnote t-negative t-center" role="alert">
              {error}
            </p>
          )}
          <Button variant="primary" size="lg" block loading={busy && !confirmDelete} disabled={!cost || tooFew || busy} onClick={save}>
            Guardar
          </Button>
          {lot &&
            (confirmDelete ? (
              <div className="row row--sm">
                <Button variant="danger" className="grow" loading={busy} onClick={remove}>
                  Borrar esta compra
                </Button>
                <Button variant="ghost" disabled={busy} onClick={() => setConfirmDelete(false)}>
                  Cancelar
                </Button>
              </div>
            ) : (
              <Button variant="subtle" className="plata-danger-text" onClick={() => setConfirmDelete(true)}>
                Borrar compra
              </Button>
            ))}
        </>
      }
    >
      <div className="stack stack--sm">
        <Field label="Lo que cobró el club">
          <MoneyInput
            value={cost}
            onChange={setCost}
            placeholder={view.lastPrice > 0 ? (view.lastPrice * turns).toLocaleString('es-AR') : '0'}
            ariaLabel="Lo que cobró el club"
            autoFocus={!lot}
          />
        </Field>
        <p className="t-footnote">El total. Quién puso la plata se registra después.</p>
      </div>

      <div className="field">
        <span className="field__label">Cuántos turnos (canchas) son</span>
        <div className="plata-stepper">
          <IconButton icon={Minus} label="Un turno menos" disabled={turns <= 1} onClick={() => setTurnsEdit(Math.max(1, turns - 1))} />
          <span className="plata-stepper__value num" aria-live="polite">
            {turns}
          </span>
          <IconButton icon={Plus} label="Un turno más" disabled={turns >= 12} onClick={() => setTurnsEdit(Math.min(12, turns + 1))} />
        </div>
      </div>

      {months.length > 1 && (
        <div className="field">
          <span className="field__label">Para jugar desde</span>
          <div className="chips" role="group" aria-label="Desde qué mes se usan los turnos">
            {months.map((m) => (
              <Chip
                key={m}
                selected={m === month}
                onClick={() => {
                  setMonth(m)
                  setConfirmDelete(false)
                }}
              >
                {cap(monthName(m))}
              </Chip>
            ))}
          </div>
        </div>
      )}

      {price > 0 && (
        <p className="t-subhead num">
          {money(price)} la cancha · {money(price / cupos)} por jugador
        </p>
      )}
      {!lot && leftover > 0 && (
        <p className="t-footnote num">
          {leftover === 1 ? 'Queda 1 turno pago de antes: se usa primero.' : `Quedan ${leftover} turnos pagos de antes: se usan primero.`}
        </p>
      )}
      {tooFew && lot && (
        <p className="t-footnote t-warning" role="alert">
          Con esta compra ya se jugaron {lot.used} noches: no pueden ser menos turnos.
        </p>
      )}
      {repricesPlayed && !tooFew && (
        <p className="t-footnote t-warning">Cambia lo que pagó cada uno por las noches ya jugadas con esta compra.</p>
      )}
      {!lot && <p className="t-footnote">Al guardar, la app sugiere cuánto pone cada abonado: más el que más jugó.</p>}
    </Sheet>
  )
}
