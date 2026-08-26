import {
  monthOf,
  newId,
  type AbonoMonth,
  type LedgerEntry,
  type PadelEvent,
} from './types'

// ============================================================
// Cuenta corriente del abono.
//
// Principio: LA PLATA SIGUE AL JUEGO. Se cobra por noche jugada (consumo),
// nunca como castigo. El abono del mes se paga completo por adelantado entre
// los abonados; el mes siguiente se ajusta contra lo realmente consumido.
// Los pagos de invitados quedan a cuenta del pozo automáticamente porque
// todo es un balance por jugador: pagos (+) menos consumos (−).
// ============================================================

// Cantidad de fechas de abono del mes (jugadas o por jugar, no canceladas)
export function abonoNightsInMonth(events: PadelEvent[], month: string): number {
  return events.filter((e) => e.kind === 'abono' && e.status !== 'cancelada' && monthOf(e.date) === month).length
}

// Costo de una noche: costo del mes / fechas del mes (u override por noche,
// p. ej. cuando se extiende a dos canchas)
export function nightCost(event: PadelEvent, abonoMonth: AbonoMonth | undefined, events: PadelEvent[]): number {
  if (event.nightCostOverride != null) return event.nightCostOverride
  if (event.kind !== 'abono' || !abonoMonth) return 0
  const nights = abonoNightsInMonth(events, abonoMonth.month)
  if (nights === 0) return 0
  return abonoMonth.cost / nights
}

// Cargos de una noche jugada: el costo se divide entre los que jugaron
// (abonados o invitados por igual — pagás porque jugaste).
export function buildConsumos(
  event: PadelEvent,
  playedPlayerIds: string[],
  cost: number,
  createdAt: string,
): LedgerEntry[] {
  if (playedPlayerIds.length === 0 || cost <= 0) return []
  const each = cost / playedPlayerIds.length
  return playedPlayerIds.map((pid) => ({
    id: newId(),
    playerId: pid,
    date: event.date,
    amount: -round2(each),
    type: 'consumo' as const,
    eventId: event.id,
    month: monthOf(event.date),
    createdAt,
  }))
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
