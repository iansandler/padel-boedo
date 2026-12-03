import { addDays, atNoon, isoDateAR } from './dates'
import { membersFor } from './priority'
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
// La plata del grupo: UN POZO DE TURNOS (la planilla de Ian, hecha app).
//
//   1. El club cobra por TURNO (una cancha, una noche). Una COMPRA son N
//      turnos por $X: el abono de un mes, o una sola cancha. Precio del
//      turno = X ÷ N.
//   2. Los turnos pagos quedan en el POZO y no son de una fecha: si llueve o
//      se juega en otra cancha, el turno sigue ahí y lo usa la próxima noche
//      que se juegue en el club — sea del mes que sea.
//   3. Cada noche jugada en el club gasta el turno más viejo del pozo y lo
//      pagan, en partes iguales, los que jugaron.
//   4. Saldo de cada uno = lo que puso − lo que jugó. Arrastra siempre.
//   5. FALTA JUNTAR = todo lo que cobró el club − todo lo que se puso. Es
//      plata real: no depende de quién la ponga. La app SUGIERE cómo
//      repartirla entre los abonados: pone más el que está más abajo, hasta
//      emparejar. Si la ponen de otra forma, igual deja de faltar y la
//      diferencia queda en los saldos para la próxima vez.
//   6. Un invitado que le paga a alguien = plata que pasa de una persona a
//      otra: el invitado queda al día y el que cobró la debe al grupo.
//   7. Un turno que se pierde (se pagó y no se pudo usar) lo absorben todos
//      los abonados por igual.
//
// Sin cambios en la base: una compra es un movimiento de $0 con el detalle
// en la nota; una transferencia son dos movimientos espejados. Lo jugado no
// se guarda: sale de las fechas. Corregir quién jugó recalcula todo solo.
// ============================================================

export type TurnoState = 'usado' | 'pendiente' | 'a_favor' | 'perdido'

/** qué pasó con el turno del club de una fecha del abono */
export function turnoOf(e: PadelEvent): TurnoState {
  if (e.turno) return e.turno
  if (e.status === 'cancelada') return 'perdido' // canceladas viejas: como siempre
  if (e.venue) return 'a_favor'
  return e.status === 'jugada' ? 'usado' : 'pendiente'
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100
}

const ms = (iso: string) => Date.parse(iso) || 0

// ---------- compras de turnos ----------

const BUY = '#compra '
const OUT = '#→'
const IN = '#←'

export type Purchase = {
  id: string
  /** desde qué mes se pueden usar los turnos (no paga noches de meses anteriores) */
  month: string
  turns: number
  /** lo que cobró el club */
  cost: number
  date: string
  createdAt: string
}

export function purchaseOf(e: LedgerEntry): Purchase | null {
  if (!e.notes?.startsWith(BUY)) return null
  try {
    const d = JSON.parse(e.notes.slice(BUY.length)) as { t?: number; c?: number }
    const turns = Math.max(0, Math.round(Number(d.t) || 0))
    const cost = Math.max(0, Number(d.c) || 0)
    if (turns <= 0 || cost <= 0) return null
    return { id: e.id, month: e.month, turns, cost, date: e.date, createdAt: e.createdAt }
  } catch {
    return null
  }
}

/** el movimiento que guarda una compra (monto $0: no toca el saldo de nadie) */
export function newPurchase(
  byPlayerId: string,
  p: { month: string; turns: number; cost: number },
  date: string,
  createdAt: string,
): LedgerEntry {
  return {
    id: newId(),
    playerId: byPlayerId,
    date,
    amount: 0,
    type: 'ajuste',
    month: p.month,
    notes: BUY + JSON.stringify({ t: Math.round(p.turns), c: round2(p.cost) }),
    createdAt,
  }
}

/** los días del abono (p. ej. jueves) de un mes */
export function weekdaysOfMonth(month: string, weekday: number): string[] {
  const out: string[] = []
  for (let day = 1; day <= 31; day++) {
    const date = `${month}-${String(day).padStart(2, '0')}`
    const d = atNoon(date)
    if (Number.isNaN(d.getTime()) || d.getMonth() + 1 !== Number(month.slice(5, 7))) break
    if (d.getDay() === weekday) out.push(date)
  }
  return out
}

/**
 * Abonos cargados con la versión anterior (el costo del mes, sin cantidad de
 * turnos): compraron los jueves de ese mes. Las fechas se crean de a 5 por
 * delante, así que de un mes futuro pueden faltar: se cuentan igual.
 */
export function legacyTurns(month: string, events: PadelEvent[], weekday: number | null, today: string): number {
  const own = events.filter((e) => e.kind === 'abono' && monthOf(e.date) === month)
  let missing = 0
  if (weekday != null) {
    for (const date of weekdaysOfMonth(month, weekday)) {
      if (date >= today && !own.some((e) => e.date === date)) missing++
    }
  }
  return own.length + missing
}

export type Lot = {
  /** id del movimiento de la compra ('legacy:2026-10' para los abonos viejos) */
  id: string
  month: string
  cost: number
  turns: number
  /** precio de cada turno */
  price: number
  /** turnos ya jugados (o perdidos) */
  used: number
  /** el día en que se cargó (los abonos viejos: el 1º de su mes) */
  boughtOn: string
  createdAt: string
  /** cargado con la versión anterior (el costo del mes en abono_months) */
  legacy: boolean
}

// ---------- noches ----------

export type NightSource =
  | 'turno' // usó un turno pago del pozo
  | 'perdido' // el turno se pagó y se perdió: lo absorben los abonados
  | 'suelta' // cancha con monto propio cargado en la fecha (fuera del pozo)
  | 'sin_pagar' // se jugó en el club sin turno pago: falta cargar la compra
  | 'previa' // anterior a la primera compra cargada: no se lleva la cuenta

export type NightBill = {
  event: PadelEvent
  /** el día en que se jugó */
  date: string
  /** a quiénes se les cobra (los que jugaron; en un turno perdido, los abonados) */
  players: string[]
  source: NightSource
  /** lo que costó la cancha */
  cost: number
  /** lo que le toca a cada uno */
  each: number
  /** de qué compra salió el turno */
  lotId?: string
  /** cómo quedó el pozo después de esta noche (de las compras que ya existían ese día) */
  turnsLeft: number
  poolAfter: number
}

/** se jugó en el club (gasta un turno del pozo) */
export function isClubNight(e: PadelEvent): boolean {
  if (e.status !== 'jugada') return false
  if (e.kind === 'abono') return turnoOf(e) === 'usado'
  return Boolean(e.recovers) // partido extra que usa un turno pago
}

/** el turno de esa fecha se pagó y se perdió */
function isForfeit(e: PadelEvent): boolean {
  return e.kind === 'abono' && (e.status === 'cancelada' || e.status === 'jugada') && turnoOf(e) === 'perdido'
}

const byPlayDate = (a: PadelEvent, b: PadelEvent) =>
  effectiveDate(a).localeCompare(effectiveDate(b)) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)

/**
 * El mes que manda para usar un turno: el del jueves o el del día en que se
 * jugó, el que sea después (el jueves 3/12 adelantado al lunes 30/11 usa el
 * abono de diciembre).
 */
function usableMonth(e: PadelEvent): string {
  const a = monthOf(e.date)
  const b = monthOf(effectiveDate(e))
  return a > b ? a : b
}

function takeTurn(lots: Lot[], month: string): Lot | undefined {
  // el turno más viejo; una compra no paga noches de meses anteriores a ella
  const lot = lots.find((l) => l.used < l.turns && l.month <= month)
  if (lot) lot.used++
  return lot
}

const poolOf = (lots: Lot[]) => ({
  turns: lots.reduce((t, l) => t + (l.turns - l.used), 0),
  value: round2(lots.reduce((t, l) => t + (l.turns - l.used) * l.price, 0)),
})

/** el pozo como se veía ese día: solo las compras que ya estaban cargadas (o que ya se usaron) */
const poolOn = (lots: Lot[], date: string) => poolOf(lots.filter((l) => l.boughtOn <= date || l.used > 0))

// ---------- el estado completo ----------

export type MoneyInput = {
  events: PadelEvent[]
  signups: Signup[]
  abonoMonths: AbonoMonth[]
  /** movimientos guardados (pagos, ajustes, compras; los 'consumo' viejos se ignoran) */
  ledger: LedgerEntry[]
  weekday: number | null
  today: string
}

export type MoneyState = {
  lots: Lot[]
  nights: NightBill[]
  /** pagos y ajustes guardados + lo jugado (derivado), para listar movimientos */
  ledger: LedgerEntry[]
  balances: Record<string, number>
  /** turnos pagos que quedan, y lo que valen */
  pool: { turns: number; value: number }
  /** todo lo que cobró el club */
  charged: number
  /** todo lo que se puso */
  paidIn: number
  /** lo que falta juntar: lo cobrado − lo puesto (0 si no falta) */
  gap: number
  /** lo puesto de más (queda para la próxima compra) */
  surplus: number
  /** cómo conviene repartir lo que falta entre los abonados (sugerencia) */
  dues: Record<string, number>
  /** los abonados de hoy (los del próximo jueves) */
  members: string[]
  /** noches jugadas en el club sin turno pago */
  unpaid: NightBill[]
}

export function consumoId(eventId: string, playerId: string): string {
  return `consumo:${eventId}:${playerId}`
}

/** el mes del próximo jueves de abono (a fin de mes ya se paga el que viene) */
export function nextAbonoMonth(events: PadelEvent[], today: string): string {
  const next = events
    .filter((e) => e.kind === 'abono' && e.status !== 'cancelada' && e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))[0]
  return next ? monthOf(next.date) : today.slice(0, 7)
}

export function buildMoney(input: MoneyInput): MoneyState {
  const { events, signups, abonoMonths, weekday, today } = input
  const stored = input.ledger.filter((l) => l.type !== 'consumo')
  const movements = stored.filter((l) => !purchaseOf(l))

  const lots: Lot[] = [
    ...abonoMonths
      .filter((m) => m.cost > 0)
      .map((m) => {
        const turns = legacyTurns(m.month, events, weekday, today)
        return {
          id: `legacy:${m.month}`,
          month: m.month,
          cost: m.cost,
          turns,
          price: turns > 0 ? m.cost / turns : 0,
          used: 0,
          boughtOn: `${m.month}-01`,
          createdAt: `${m.month}-01T00:00:00Z`,
          legacy: true,
        }
      }),
    ...stored.flatMap((l) => {
      const p = purchaseOf(l)
      if (!p) return []
      return [
        {
          id: p.id,
          month: p.month,
          cost: p.cost,
          turns: p.turns,
          price: p.cost / p.turns,
          used: 0,
          boughtOn: ms(p.createdAt) ? isoDateAR(p.createdAt) : p.date,
          createdAt: p.createdAt,
          legacy: false,
        },
      ]
    }),
  ].sort((a, b) => a.month.localeCompare(b.month) || ms(a.createdAt) - ms(b.createdAt) || a.id.localeCompare(b.id))
  const firstMonth = lots[0]?.month

  const nights: NightBill[] = []
  const consumos: LedgerEntry[] = []
  const relevant = events.filter((e) => e.status === 'jugada' || isForfeit(e)).sort(byPlayDate)
  for (const e of relevant) {
    const date = effectiveDate(e)
    const month = usableMonth(e)
    let players = signups.filter((s) => s.eventId === e.id && s.status === 'jugo').map((s) => s.playerId)
    let source: NightSource
    let cost = 0
    let lotId: string | undefined
    if (isForfeit(e)) {
      // se pagó y se perdió: gasta un turno y lo absorben los abonados (si no hay turno pago, no se perdió nada)
      if (!firstMonth || month < firstMonth) continue
      const members = [...new Set(membersFor(month, abonoMonths))]
      if (members.length === 0) continue
      const lot = takeTurn(lots, month)
      if (!lot) continue
      source = 'perdido'
      cost = lot.price
      lotId = lot.id
      players = members
    } else if (e.nightCostOverride != null) {
      if (players.length === 0 || e.nightCostOverride <= 0) continue
      source = 'suelta'
      cost = e.nightCostOverride
    } else if (!isClubNight(e) || players.length === 0) {
      continue // otra cancha pagada entre ellos, o una noche sin nadie marcado
    } else {
      const lot = takeTurn(lots, month)
      if (lot) {
        source = 'turno'
        cost = lot.price
        lotId = lot.id
      } else if (!firstMonth || month < firstMonth) {
        source = 'previa'
      } else {
        source = 'sin_pagar'
      }
    }
    const each = round2(cost / players.length)
    const pool = poolOn(lots, date)
    nights.push({ event: e, date, players, source, cost, each, lotId, turnsLeft: pool.turns, poolAfter: pool.value })
    if (each > 0) {
      for (const pid of players) {
        consumos.push({
          id: consumoId(e.id, pid),
          playerId: pid,
          date,
          amount: -each,
          type: 'consumo',
          eventId: e.id,
          month: monthOf(date),
          notes: source === 'perdido' ? 'Turno perdido' : undefined,
          createdAt: `${date}T23:00:00Z`,
        })
      }
    }
  }

  const ledger = [...movements, ...consumos]
  const balances: Record<string, number> = {}
  for (const l of ledger) balances[l.playerId] = round2((balances[l.playerId] ?? 0) + l.amount)

  const charged = round2(
    lots.reduce((t, l) => t + l.cost, 0) + nights.reduce((t, n) => t + (n.source === 'suelta' ? n.cost : 0), 0),
  )
  const paidIn = round2(movements.reduce((t, l) => t + l.amount, 0))
  const gap = Math.max(0, Math.round(charged - paidIn))
  const members = [...new Set(membersFor(nextAbonoMonth(events, today), abonoMonths))]

  // El reparto sugerido mira los saldos como estaban al cargar la última
  // compra: lo que se jugó DESPUÉS no le cambia la cuenta a nadie (si no, el
  // que ya puso lo suyo y juega el jueves vería que le "falta" de nuevo).
  const last = [...lots].sort((a, b) => ms(a.createdAt) - ms(b.createdAt)).at(-1)
  const atPurchase = { ...balances }
  if (last && gap > 0) {
    for (const n of nights) {
      const after = n.date > last.boughtOn || (n.date === last.boughtOn && n.lotId !== last.id)
      if (after && n.each > 0) for (const pid of n.players) atPurchase[pid] = round2((atPurchase[pid] ?? 0) + n.each)
    }
  }

  return {
    lots,
    nights,
    ledger,
    balances,
    pool: poolOf(lots),
    charged,
    paidIn,
    gap,
    surplus: Math.max(0, Math.round(paidIn - charged)),
    dues: contributions(gap, atPurchase, members),
    members,
    unpaid: nights.filter((n) => n.source === 'sin_pagar'),
  }
}

// ---------- quién pone ----------

/**
 * Reparte un monto entre los abonados: pone primero el que está más abajo,
 * hasta emparejar ("llenar desde abajo"). Después, todos los que pusieron
 * quedan con la misma plata a favor. Sin deudas ni saldos a favor, da partes
 * iguales. Pesos enteros; la suma es exactamente el monto.
 */
export function contributions(amount: number, balances: Record<string, number>, memberIds: string[]): Record<string, number> {
  const total = Math.round(amount)
  const people = [...new Set(memberIds)].map((id) => ({ id, bal: balances[id] ?? 0 }))
  if (total <= 0 || people.length === 0) return {}

  const put = (level: number) => people.map((p) => Math.max(0, level - p.bal))
  const sum = (level: number) => put(level).reduce((a, b) => a + b, 0)
  let lo = Math.min(...people.map((p) => p.bal))
  let hi = Math.max(...people.map((p) => p.bal)) + total
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2
    if (sum(mid) < total) lo = mid
    else hi = mid
  }
  const rounded = put(hi).map((x) => Math.round(x))
  // el redondeo no puede cambiar el total: la diferencia va al que más pone
  const diff = total - rounded.reduce((a, b) => a + b, 0)
  if (diff !== 0) rounded[rounded.indexOf(Math.max(...rounded))] += diff
  const out: Record<string, number> = {}
  people.forEach((p, i) => {
    if (rounded[i] > 0) out[p.id] = rounded[i]
  })
  return out
}

// ---------- para qué se está juntando ----------

export type Charge = { lotId: string; month: string; turns: number; amount: number; /** lo que falta juntar de esta compra */ missing: number }

/**
 * Las compras que todavía no se terminaron de juntar. Lo puesto se imputa de
 * la más vieja a la más nueva: lo que falta es siempre de lo último.
 */
export function pendingCharges(state: MoneyState): Charge[] {
  let left = state.paidIn
  const out: Charge[] = []
  for (const l of [...state.lots].sort((a, b) => ms(a.createdAt) - ms(b.createdAt))) {
    const covered = Math.max(0, Math.min(left, l.cost))
    left -= covered
    if (l.cost - covered >= 1) out.push({ lotId: l.id, month: l.month, turns: l.turns, amount: l.cost, missing: Math.round(l.cost - covered) })
  }
  return out
}

// ---------- hasta cuándo alcanza ----------

export type Coverage = {
  /** próximas fechas del abono que ya tienen turno pago */
  covered: PadelEvent[]
  /** próximas fechas del abono sin turno pago (habrá que pagarlas), en orden */
  uncovered: PadelEvent[]
  /** la primera fecha por venir sin turno pago */
  nextUnpaid?: PadelEvent
}

/** Reparte los turnos que quedan entre las próximas fechas del abono. */
export function coverage(state: MoneyState, events: PadelEvent[], today: string): Coverage {
  const lots = state.lots.map((l) => ({ ...l }))
  const from = addDays(today, -6) // una noche de esta semana que todavía nadie cerró
  const upcoming = events
    .filter(
      (e) => e.kind === 'abono' && (e.status === 'abierta' || e.status === 'confirmada') && effectiveDate(e) >= from,
    )
    .sort(byPlayDate)
  const covered: PadelEvent[] = []
  const uncovered: PadelEvent[] = []
  for (const e of upcoming) {
    if (e.nightCostOverride != null) continue // ya tiene su monto: no usa turno
    if (takeTurn(lots, usableMonth(e))) covered.push(e)
    else uncovered.push(e)
  }
  return { covered, uncovered, nextUnpaid: uncovered[0] }
}

/**
 * Lo que cuesta (o va a costar) la cancha de una noche: lo ya cobrado, o el
 * precio del turno que le tocaría usar. 0 si no hay turno pago (todavía no
 * se sabe cuánto sale) o si no se juega en el club.
 */
export function nightPrice(e: PadelEvent, state: MoneyState): number {
  const bill = state.nights.find((n) => n.event.id === e.id)
  if (bill && isClubNight(e)) return bill.cost
  if (e.nightCostOverride != null) return e.nightCostOverride
  if (!isClubNight({ ...e, status: 'jugada' })) return 0
  const lot = state.lots.find((l) => l.used < l.turns && l.month <= usableMonth(e))
  return lot ? lot.price : 0
}

// ---------- pagos ----------

export function newPayment(playerId: string, amount: number, date: string, createdAt: string, notes?: string): LedgerEntry {
  return { id: newId(), playerId, date, amount: round2(Math.abs(amount)), type: 'pago', month: monthOf(date), notes, createdAt }
}

// ---------- plata que pasa de una persona a otra ----------
// (un invitado le paga su noche a alguien; alguien le devuelve a otro)
// Son dos movimientos espejados, guardados juntos: el que paga suma, el que
// recibe resta. La pareja se reconoce por la nota y la misma hora de carga.

export type TransferSide = { dir: 'out' | 'in'; other: string }

export function transferOf(e: LedgerEntry): TransferSide | null {
  if (!e.notes) return null
  if (e.notes.startsWith(OUT)) return { dir: 'out', other: e.notes.slice(OUT.length) }
  if (e.notes.startsWith(IN)) return { dir: 'in', other: e.notes.slice(IN.length) }
  return null
}

export function newTransfer(
  fromId: string,
  toId: string,
  amount: number,
  date: string,
  createdAt: string,
  eventId?: string,
): [LedgerEntry, LedgerEntry] {
  const v = round2(Math.abs(amount))
  const month = monthOf(date)
  return [
    { id: newId(), playerId: fromId, date, amount: v, type: 'pago', month, notes: `${OUT}${toId}`, createdAt, eventId },
    { id: newId(), playerId: toId, date, amount: -v, type: 'ajuste', month, notes: `${IN}${fromId}`, createdAt, eventId },
  ]
}

/** el otro lado de una transferencia (para borrar o mostrar las dos juntas) */
export function transferPeer(e: LedgerEntry, ledger: LedgerEntry[]): LedgerEntry | undefined {
  const side = transferOf(e)
  if (!side) return undefined
  return ledger.find((x) => {
    const xs = transferOf(x)
    return (
      x.id !== e.id &&
      xs !== null &&
      xs.dir !== side.dir &&
      x.playerId === side.other &&
      xs.other === e.playerId &&
      ms(x.createdAt) === ms(e.createdAt) &&
      Math.abs(x.amount + e.amount) < 0.005
    )
  })
}

// ---------- emparejar ----------

export type Settlement = { from: string; to: string; amount: number }

/**
 * Quién le pasa cuánto a quién para que todos los abonados queden con la
 * misma plata a favor y los que no son abonados queden en cero. Sirve para
 * saldar sin esperar a la próxima compra: devolverle a alguien que deja el
 * grupo, o reembolsar al que pagó todo de su bolsillo. Pocas transferencias:
 * el que más debe le paga al que más tiene de sobra.
 */
export function settleUp(balances: Record<string, number>, memberIds: string[], minAmount = 100): Settlement[] {
  const members = [...new Set(memberIds)]
  const ids = new Set([...members, ...Object.keys(balances)])
  const total = [...ids].reduce((t, id) => t + (balances[id] ?? 0), 0)
  const level = members.length > 0 ? total / members.length : 0
  const isMember = new Set(members)
  const diff = [...ids].map((id) => ({ id, d: Math.round((balances[id] ?? 0) - (isMember.has(id) ? level : 0)) }))
  const debtors = diff.filter((x) => x.d <= -minAmount).sort((a, b) => a.d - b.d)
  const creditors = diff.filter((x) => x.d >= minAmount).sort((a, b) => b.d - a.d)
  const out: Settlement[] = []
  let i = 0
  let j = 0
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(-debtors[i].d, creditors[j].d)
    if (amount >= minAmount) out.push({ from: debtors[i].id, to: creditors[j].id, amount })
    debtors[i].d += amount
    creditors[j].d -= amount
    if (-debtors[i].d < minAmount) i++
    if (creditors[j].d < minAmount) j++
  }
  return out
}

// ---------- la cuenta de una persona ----------

export type PersonAccount = {
  playerId: string
  /** lo que puso (para el club, o pagándole a otro) */
  put: number
  /** lo que cobró de otros (número positivo) */
  holds: number
  /** otros ajustes a mano (con signo) */
  adjusted: number
  /** noches que se le cobraron */
  nights: number
  /** lo que jugó (número positivo) */
  played: number
  balance: number
}

export function accountOf(pid: string, state: MoneyState): PersonAccount {
  const a: PersonAccount = { playerId: pid, put: 0, holds: 0, adjusted: 0, nights: 0, played: 0, balance: 0 }
  for (const l of state.ledger) {
    if (l.playerId !== pid) continue
    if (l.type === 'consumo') {
      a.nights++
      a.played += -l.amount
    } else if (transferOf(l)?.dir === 'in') a.holds += -l.amount
    else if (l.type === 'pago') a.put += l.amount
    else a.adjusted += l.amount
  }
  a.put = round2(a.put)
  a.holds = round2(a.holds)
  a.adjusted = round2(a.adjusted)
  a.played = round2(a.played)
  a.balance = state.balances[pid] ?? 0
  return a
}

// ---------- la planilla ----------

export type SheetColumn = {
  event: PadelEvent
  date: string
  /** noche = se cobró · sin_pagar = falta la compra · lluvia/aparte = no gastó turno · futura = por venir */
  kind: 'noche' | 'perdido' | 'sin_pagar' | 'lluvia' | 'aparte' | 'futura'
  /** lo que le tocó a cada uno */
  each: number
  cost: number
  players: string[]
  /** el pozo después de esta fecha (lo que valen los turnos pagos que quedan) */
  poolAfter: number
  /** la fecha por venir ya tiene turno pago */
  covered?: boolean
}

export type PlanillaRow = PersonAccount & {
  /** lo que jugó en fechas anteriores a las que se muestran (número negativo o 0) */
  earlier: number
  cells: (number | null)[]
}

export type Planilla = {
  columns: SheetColumn[]
  rows: PlanillaRow[]
  /** hay fechas anteriores resumidas en una sola columna */
  hasEarlier: boolean
  totals: { put: number; holds: number; adjusted: number; earlier: number; balance: number; /** todo lo que cobró el club */ charged: number }
}

/**
 * La planilla del grupo: una fila por persona, una columna por fecha del
 * abono desde la primera compra cargada, y el saldo. Igual que el Excel.
 * Si la historia es larga, las fechas viejas se resumen en "Antes".
 */
export function buildPlanilla(
  state: MoneyState,
  events: PadelEvent[],
  playerIds: string[],
  today: string,
  opts: { maxPast?: number; future?: number } = {},
): Planilla {
  const maxPast = opts.maxPast ?? 10
  const futureColumns = opts.future ?? 2
  const first = state.lots[0]?.month
  const billByEvent = new Map(state.nights.map((n) => [n.event.id, n]))
  const cover = coverage(state, events, today)
  const all: SheetColumn[] = []
  let future = 0
  const relevant = events
    .filter((e) => (first ? usableMonth(e) >= first : false))
    .filter((e) => e.kind === 'abono' || billByEvent.has(e.id))
    .sort(byPlayDate)
  /** el pozo a un día sin noche cobrada: lo comprado hasta ahí menos lo ya gastado */
  const poolAt = (date: string) => {
    const spentByLot = new Map<string, number>()
    for (const n of state.nights) if (n.lotId && n.date <= date) spentByLot.set(n.lotId, (spentByLot.get(n.lotId) ?? 0) + n.cost)
    let total = 0
    for (const l of state.lots) if (l.boughtOn <= date || spentByLot.has(l.id)) total += l.cost - (spentByLot.get(l.id) ?? 0)
    return round2(total)
  }
  for (const e of relevant) {
    const date = effectiveDate(e)
    const bill = billByEvent.get(e.id)
    if (bill && bill.source !== 'previa') {
      const kind = bill.source === 'sin_pagar' ? 'sin_pagar' : bill.source === 'perdido' ? 'perdido' : 'noche'
      all.push({ event: e, date, kind, each: bill.each, cost: bill.cost, players: bill.players, poolAfter: bill.poolAfter })
      continue
    }
    if (e.kind !== 'abono') continue
    const base = { event: e, date, each: 0, cost: 0, players: [], poolAfter: poolAt(date) }
    if (e.status === 'jugada') all.push({ ...base, kind: 'aparte' })
    else if (e.status === 'cancelada') all.push({ ...base, kind: 'lluvia' })
    else if (future < futureColumns && date >= addDays(today, -6)) {
      future++
      all.push({ ...base, poolAfter: state.pool.value, kind: 'futura', covered: cover.covered.some((c) => c.id === e.id) })
    }
  }

  const past = all.filter((c) => c.kind !== 'futura')
  const hidden = past.slice(0, Math.max(0, past.length - maxPast))
  const columns = all.filter((c) => !hidden.includes(c))
  const charges = (c: SheetColumn, pid: string) => ((c.kind === 'noche' || c.kind === 'perdido') && c.players.includes(pid) ? -c.each : null)

  const ids = new Set(playerIds)
  for (const id of Object.keys(state.balances)) ids.add(id)
  const rows = [...ids]
    .map((pid) => {
      const acc = accountOf(pid, state)
      const cells = columns.map((c) => charges(c, pid))
      const shown = cells.reduce<number>((t, v) => t + (v ?? 0), 0)
      // lo jugado que no entra en las columnas a la vista (fechas viejas, canchas fuera del abono)
      return { ...acc, cells, earlier: round2(-acc.played - shown) }
    })
    .filter((r) => r.put !== 0 || r.holds !== 0 || r.adjusted !== 0 || r.nights > 0 || playerIds.includes(r.playerId))
  const totals = rows.reduce(
    (t, r) => ({
      ...t,
      put: round2(t.put + r.put),
      holds: round2(t.holds + r.holds),
      adjusted: round2(t.adjusted + r.adjusted),
      earlier: round2(t.earlier + r.earlier),
      balance: round2(t.balance + r.balance),
    }),
    { put: 0, holds: 0, adjusted: 0, earlier: 0, balance: 0, charged: state.charged },
  )
  return { columns, rows, hasEarlier: rows.some((r) => Math.abs(r.earlier) >= 1), totals }
}
