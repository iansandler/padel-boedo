import { useMemo } from 'react'
import { useData } from '../../context/DataContext'
import { atNoon, shiftMonth, todayAR } from '../../lib/dates'
import { fmtDay, money } from '../../lib/format'
import {
  abonoNightsInMonth,
  aporteSugerido,
  balances,
  creditOfMonth,
  pendingCredits,
  poolStatus,
  type PoolStatus,
} from '../../lib/money'
import {
  monthOf,
  type AbonoMonth,
  type LedgerEntry,
  type PadelEvent,
  type Pair,
  type Player,
} from '../../lib/types'

// Todo lo que la pantalla de Plata calcula para un mes, en un solo lugar.

export type ConfigDraft = { cost: number | null; memberIds: string[]; pairs: Pair[] }

export type Owe = { text: string; amount?: number }

export type PlataModel = {
  month: string
  prev: string
  next: string
  abonoMonth?: AbonoMonth
  prevAbono?: AbonoMonth
  /** el mes tiene precio cargado */
  configured: boolean
  names: Record<string, string>
  /** turnos del mes (incluye los jueves que todavía no tienen fecha creada) */
  nights: number
  /** precio de la noche */
  price: number
  /** borrador para "Copiar de {mes anterior}" (abonados, parejas y precio por noche) */
  copyDraft: ConfigDraft | null
  /** turnos a favor de este mes, sin usar (en plata) */
  credit: number
  /** lo que dejó a favor el mes anterior */
  prevCredit: number
  pending: PadelEvent[]
  pool: PoolStatus
  /** lo que cobra el club este mes (precio − lo a favor del mes anterior) */
  target: number
  /** movimientos del mes, del más nuevo al más viejo */
  monthLedger: LedgerEntry[]
  /** abonados + cualquiera con movimientos en el mes */
  rowIds: string[]
  /** el mes ya tiene noches jugadas (cambiar el precio cambia lo que paga cada uno) */
  hasPlayedNights: boolean
  name: (pid: string) => string
  isMember: (pid: string) => boolean
  /** cuenta acumulada hasta el mes */
  balance: (pid: string) => number
  paid: (pid: string) => number
  played: (pid: string) => number
  aporte: (pid: string) => number | undefined
  /** lo que le falta poner este mes (abonado: su parte; invitado: lo que debe) */
  toPay: (pid: string) => number
}

/** el mes del próximo jueves de abono (a fin de mes ya se paga el que viene) */
export function defaultMonth(events: PadelEvent[], today: string): string {
  const next = events
    .filter((e) => e.kind === 'abono' && e.status !== 'cancelada' && e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))[0]
  return next ? monthOf(next.date) : today.slice(0, 7)
}

// Turnos de un mes. Las fechas del abono se crean de a 5 por delante, así que
// al configurar el mes que viene pueden faltar jueves: se cuentan igual (solo
// los futuros) para que el precio por noche no salga inflado.
export function turnsInMonth(month: string, events: PadelEvent[], weekday: number | null, today: string): number {
  let missing = 0
  if (weekday != null) {
    for (let day = 1; day <= 31; day++) {
      const date = `${month}-${String(day).padStart(2, '0')}`
      const d = atNoon(date)
      if (d.getMonth() + 1 !== Number(month.slice(5, 7))) break // 31 de un mes de 30, etc.
      if (d.getDay() !== weekday || date < today) continue
      if (!events.some((e) => e.kind === 'abono' && e.date === date)) missing++
    }
  }
  return abonoNightsInMonth(events, month) + missing
}

export function buildPlataModel(
  month: string,
  players: Player[],
  events: PadelEvent[],
  abonoMonths: AbonoMonth[],
  ledger: LedgerEntry[],
  weekday: number | null,
  today: string,
): PlataModel {
  const prev = shiftMonth(month, -1)
  const next = shiftMonth(month, 1)
  const names: Record<string, string> = Object.fromEntries(players.map((p) => [p.id, p.name]))
  const abonoMonth = abonoMonths.find((m) => m.month === month)
  const prevAbono = abonoMonths.find((m) => m.month === prev)
  const members = new Set(abonoMonth?.memberIds ?? [])
  const totals = balances(ledger, month)
  const aportes = abonoMonth ? aporteSugerido(abonoMonth, balances(ledger, prev)) : {}

  const monthLedger = ledger
    .filter((e) => e.month === month)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))

  const paid: Record<string, number> = {}
  const played: Record<string, number> = {}
  for (const e of monthLedger) {
    if (e.amount > 0) paid[e.playerId] = (paid[e.playerId] ?? 0) + e.amount
    if (e.type === 'consumo') played[e.playerId] = (played[e.playerId] ?? 0) + 1
  }

  const name = (pid: string) => names[pid] ?? '?'
  const toPay = (pid: string) => {
    if (members.has(pid)) return Math.max(0, Math.round((aportes[pid] ?? 0) - (paid[pid] ?? 0)))
    return Math.max(0, Math.round(-(totals[pid] ?? 0)))
  }

  const ids = new Set<string>(members)
  for (const e of monthLedger) ids.add(e.playerId)
  const rowIds = [...ids].sort(
    (a, b) => Number(members.has(b)) - Number(members.has(a)) || name(a).localeCompare(name(b), 'es'),
  )

  // lo que cobra el club: el precio lleno menos lo que dejó a favor el mes anterior
  const prevCredit = creditOfMonth(prev, events, abonoMonths)
  const target = Math.max(0, Math.round((abonoMonth?.cost ?? 0) - prevCredit))

  const hasPlayedNights =
    monthLedger.some((e) => e.type === 'consumo') ||
    events.some((e) => e.kind === 'abono' && monthOf(e.date) === month && e.status === 'jugada')

  const nights = turnsInMonth(month, events, weekday, today)
  const cost = abonoMonth?.cost ?? 0
  let copyDraft: ConfigDraft | null = null
  if (prevAbono) {
    // precio de lista por jueves: el costo del mes anterior ÷ TODOS sus jueves
    // (un turno perdido no abarata el precio que cobra el club)
    const prevSlots = events.filter((e) => e.kind === 'abono' && monthOf(e.date) === prev).length
    const prevTurns = Math.max(prevSlots, turnsInMonth(prev, events, weekday, today))
    const prevPrice = prevTurns > 0 ? prevAbono.cost / prevTurns : 0
    copyDraft = {
      cost: prevPrice > 0 && nights > 0 ? Math.round(prevPrice * nights) : prevAbono.cost || null,
      memberIds: prevAbono.memberIds,
      pairs: prevAbono.pairs,
    }
  }

  return {
    month,
    prev,
    next,
    abonoMonth,
    prevAbono,
    configured: Boolean(abonoMonth && abonoMonth.cost > 0),
    names,
    nights,
    price: nights > 0 ? cost / nights : 0,
    copyDraft,
    credit: creditOfMonth(month, events, abonoMonths),
    prevCredit,
    pending: pendingCredits(month, events).sort((a, b) => a.date.localeCompare(b.date)),
    pool: poolStatus(month, abonoMonth, ledger),
    target,
    monthLedger,
    rowIds,
    hasPlayedNights,
    name,
    isMember: (pid) => members.has(pid),
    balance: (pid) => totals[pid] ?? 0,
    paid: (pid) => paid[pid] ?? 0,
    played: (pid) => played[pid] ?? 0,
    aporte: (pid) => aportes[pid],
    toPay,
  }
}

export function usePlataModel(month: string): PlataModel {
  const { players, events, abonoMonths, ledger, group } = useData()
  const weekday = group?.abonoWeekday ?? null
  const today = todayAR()
  return useMemo(
    () => buildPlataModel(month, players, events, abonoMonths, ledger, weekday, today),
    [month, players, events, abonoMonths, ledger, weekday, today],
  )
}

/** "Te toca poner $8.000" · "Ya pusiste tu parte" (solo abonados de un mes con precio) */
export function oweLine(m: PlataModel, pid: string, self: boolean): Owe | null {
  if (!m.configured || !m.isMember(pid)) return null
  const rest = m.toPay(pid)
  if (rest > 0) return { text: self ? 'Te toca poner' : 'Le toca poner', amount: rest }
  if (Math.round(m.aporte(pid) ?? 0) === 0 && m.paid(pid) === 0)
    return { text: self ? 'No te toca poner nada' : 'No le toca poner nada' }
  return { text: self ? 'Ya pusiste tu parte' : 'Ya puso su parte' }
}

/** "+$5.000" · "−$5.000" · "$0" */
export function signedMoney(n: number): string {
  const v = Math.round(n)
  return v > 0 ? `+${money(v)}` : money(v)
}

/** ordena por nombre, con "yo" primero si se pasa */
export function byName(m: PlataModel, me?: string | null) {
  return (a: string, b: string) =>
    Number(b === me) - Number(a === me) || m.name(a).localeCompare(m.name(b), 'es')
}

/** "jue 8 oct · Suspendida" / "jue 8 oct · Club X" */
export function creditTitle(e: PadelEvent): string {
  return `${fmtDay(e.date)} · ${e.venue || 'Suspendida'}`
}
