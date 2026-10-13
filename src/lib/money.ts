import {
  effectiveDate,
  monthOf,
  newId,
  type AbonoMonth,
  type LedgerEntry,
  type PadelEvent,
  type Signup,
} from './types'

// ============================================================
// Cuenta corriente del abono.
//
// Principio: LA PLATA SIGUE AL JUEGO. Se cobra por noche jugada (consumo),
// nunca como castigo. El abono del mes se paga completo por adelantado entre
// los abonados; el mes siguiente se ajusta contra lo realmente consumido.
// Los pagos de invitados quedan a cuenta del pozo automáticamente porque
// todo es un balance por jugador: pagos (+) menos consumos (−).
//
// TURNOS (13/10/2026): el abono compra un turno por jueves. El precio del
// turno es costo del mes ÷ turnos del mes, y NO cambia si una fecha no se
// juega en el club:
//   - jugada en el club → el turno se usa: lo pagan los que jugaron
//   - otra cancha (pagaron aparte) o suspendida "a favor" → nadie lo paga
//     en la app, así que vuelve solo en los saldos y baja el aporte del mes
//     siguiente (o lo usa un partido extra, que lo cobra a su precio)
//   - turno perdido → sale de la cuenta y lo absorben las otras noches
// El costo del mes es SIEMPRE el precio lleno: el crédito ya se descuenta por
// los saldos (cargar el neto lo descontaría dos veces).
//
// Los consumos se DERIVAN de las fechas jugadas (no se guardan): cambiar el
// costo, quién jugó o qué pasó con una fecha recalcula todo solo.
// ============================================================

export type TurnoState = 'usado' | 'pendiente' | 'a_favor' | 'perdido'

/** qué pasó con el turno del club de una fecha del abono */
export function turnoOf(e: PadelEvent): TurnoState {
  if (e.turno) return e.turno
  if (e.status === 'cancelada') return 'perdido' // canceladas viejas: como siempre
  if (e.venue) return 'a_favor'
  return e.status === 'jugada' ? 'usado' : 'pendiente'
}

// Turnos del mes: fechas del abono del mes (jugadas o por jugar) cuyo turno
// no se perdió. (Nombre histórico: antes contaba "noches no canceladas".)
export function abonoNightsInMonth(events: PadelEvent[], month: string): number {
  return events.filter((e) => e.kind === 'abono' && monthOf(e.date) === month && turnoOf(e) !== 'perdido').length
}

/** precio de un turno del mes: costo ÷ turnos */
export function turnPrice(month: string, abonoMonths: AbonoMonth[], events: PadelEvent[]): number {
  const m = abonoMonths.find((x) => x.month === month)
  if (!m || !m.cost) return 0
  const turns = abonoNightsInMonth(events, month)
  return turns === 0 ? 0 : m.cost / turns
}

/** el mes al que imputa una fecha: el de su slot (o el de la fecha que recupera) */
export function chargeMonth(e: PadelEvent, events: PadelEvent[]): string {
  if (e.recovers) {
    const src = events.find((x) => x.id === e.recovers)
    if (src) return monthOf(src.date)
  }
  return monthOf(e.date)
}

/** lo que cuesta en la app una noche jugada (se divide entre los que jugaron) */
export function nightCharge(e: PadelEvent, events: PadelEvent[], abonoMonths: AbonoMonth[]): number {
  if (e.status !== 'jugada') return 0
  if (e.recovers) {
    // usa el turno a favor de la fecha original (si dejó de estar a favor, no hay turno que usar)
    const src = events.find((x) => x.id === e.recovers)
    if (src && src.kind === 'abono' && turnoOf(src) === 'a_favor') return turnPrice(monthOf(src.date), abonoMonths, events)
    return e.nightCostOverride ?? 0
  }
  if (e.kind !== 'abono') return e.nightCostOverride ?? 0
  if (turnoOf(e) !== 'usado') return 0
  if (e.nightCostOverride != null) return e.nightCostOverride
  return turnPrice(monthOf(e.date), abonoMonths, events)
}

// Compatibilidad: costo de una noche del abono dado su mes
export function nightCost(event: PadelEvent, abonoMonth: AbonoMonth | undefined, events: PadelEvent[]): number {
  if (event.nightCostOverride != null) return event.nightCostOverride
  if (event.kind !== 'abono' || !abonoMonth) return 0
  return turnPrice(abonoMonth.month, [abonoMonth], events)
}

// Cargos de una noche jugada: el costo se divide entre los que jugaron
// (abonados o invitados por igual — pagás porque jugaste).
export function buildConsumos(
  event: PadelEvent,
  playedPlayerIds: string[],
  cost: number,
  createdAt: string,
  month: string = monthOf(event.date),
): LedgerEntry[] {
  if (playedPlayerIds.length === 0 || cost <= 0) return []
  const each = cost / playedPlayerIds.length
  return playedPlayerIds.map((pid) => ({
    id: `consumo:${event.id}:${pid}`,
    playerId: pid,
    date: effectiveDate(event),
    amount: -round2(each),
    type: 'consumo' as const,
    eventId: event.id,
    month,
    createdAt,
  }))
}

/** todos los consumos, derivados de las fechas jugadas */
export function deriveConsumos(events: PadelEvent[], signups: Signup[], abonoMonths: AbonoMonth[]): LedgerEntry[] {
  const out: LedgerEntry[] = []
  for (const e of events) {
    if (e.status !== 'jugada') continue
    const charge = nightCharge(e, events, abonoMonths)
    if (charge <= 0) continue
    const played = signups.filter((s) => s.eventId === e.id && s.status === 'jugo').map((s) => s.playerId)
    out.push(...buildConsumos(e, played, charge, effectiveDate(e) + 'T23:00:00Z', chargeMonth(e, events)))
  }
  return out
}

/**
 * El ledger que usa la app: pagos/ajustes guardados + consumos derivados.
 * Las filas 'consumo' guardadas por versiones viejas se ignoran.
 */
export function effectiveLedger(
  stored: LedgerEntry[],
  events: PadelEvent[],
  signups: Signup[],
  abonoMonths: AbonoMonth[],
): LedgerEntry[] {
  return [...stored.filter((l) => l.type !== 'consumo'), ...deriveConsumos(events, signups, abonoMonths)]
}

/** turnos que quedaron a favor en el mes y todavía no los usó un partido extra */
export function pendingCredits(month: string, events: PadelEvent[]): PadelEvent[] {
  return events.filter(
    (e) =>
      e.kind === 'abono' &&
      monthOf(e.date) === month &&
      turnoOf(e) === 'a_favor' &&
      !events.some((x) => x.recovers === e.id && x.status !== 'cancelada'),
  )
}

/** plata a favor del mes (turnos no usados) */
export function creditOfMonth(month: string, events: PadelEvent[], abonoMonths: AbonoMonth[]): number {
  return round2(pendingCredits(month, events).length * turnPrice(month, abonoMonths, events))
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100
}

// Balance por jugador: pagos (+) menos consumos (−). Arrastra entre meses.
export function balances(ledger: LedgerEntry[], upToMonth?: string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const e of ledger) {
    if (upToMonth && e.month > upToMonth) continue
    out[e.playerId] = round2((out[e.playerId] ?? 0) + e.amount)
  }
  return out
}

// Aporte sugerido al inicio del mes para cada abonado:
// su parte del abono menos el crédito que arrastra (si debe, paga más).
export function aporteSugerido(
  abonoMonth: AbonoMonth,
  balanceBefore: Record<string, number>,
): Record<string, number> {
  const n = abonoMonth.memberIds.length
  if (n === 0) return {}
  const share = abonoMonth.cost / n
  const out: Record<string, number> = {}
  for (const pid of abonoMonth.memberIds) {
    out[pid] = round2(Math.max(0, share - (balanceBefore[pid] ?? 0)))
  }
  return out
}

export type PoolStatus = {
  cost: number // costo del abono del mes
  cobrado: number // pagos registrados imputados al mes
  consumido: number // cargos generados por noches jugadas del mes
  saldo: number // cobrado − consumido (a favor del pozo si > 0)
}

export function poolStatus(month: string, abonoMonth: AbonoMonth | undefined, ledger: LedgerEntry[]): PoolStatus {
  let cobrado = 0
  let consumido = 0
  for (const e of ledger) {
    if (e.month !== month) continue
    if (e.amount > 0) cobrado += e.amount
    else consumido += -e.amount
  }
  return {
    cost: abonoMonth?.cost ?? 0,
    cobrado: round2(cobrado),
    consumido: round2(consumido),
    saldo: round2(cobrado - consumido),
  }
}

export function newPayment(
  playerId: string,
  amount: number,
  month: string,
  date: string,
  createdAt: string,
  notes?: string,
): LedgerEntry {
  return {
    id: newId(),
    playerId,
    date,
    amount: round2(Math.abs(amount)),
    type: 'pago',
    month,
    notes,
    createdAt,
  }
}
