import { useMemo } from 'react'
import { useData } from '../../context/DataContext'
import { todayAR } from '../../lib/dates'
import { fmtDayShort, joinNames, money, monthName } from '../../lib/format'
import {
  accountOf,
  buildPlanilla,
  coverage,
  pendingCharges,
  settleUp,
  transferOf,
  type Charge,
  type Coverage,
  type MoneyState,
  type PersonAccount,
  type Planilla,
  type Settlement,
} from '../../lib/pozo'
import { APP_URL } from '../../lib/share'
import { effectiveDate, type LedgerEntry, type PadelEvent, type Player } from '../../lib/types'

// Todo lo que la pantalla de Plata muestra, en un solo lugar. No hay "mes":
// la cuenta es una sola y arrastra siempre (ver lib/pozo.ts).

export type PlataView = {
  state: MoneyState
  today: string
  /** los abonados de hoy (los del próximo jueves) */
  members: string[]
  names: Record<string, string>
  name: (pid: string) => string
  isMember: (pid: string) => boolean
  balance: (pid: string) => number
  account: (pid: string) => PersonAccount
  /** lo que la app sugiere que ponga cada uno de lo que falta juntar */
  toPay: (pid: string) => number
  /** lo que falta juntar: lo que cobró el club menos lo que se puso (0 si no falta nada) */
  gap: number
  /** las compras que se están juntando */
  pending: Charge[]
  /** "el abono de diciembre" · "la cancha de noviembre" */
  purpose: string
  cover: Coverage
  planilla: Planilla
  /** abonados + cualquiera con cuenta abierta; abonados primero, por nombre */
  rowIds: string[]
  /** precio del último turno comprado (sugerencia para la próxima compra) */
  lastPrice: number
  /** quién le pasaría cuánto a quién para quedar todos parejos (opcional) */
  settle: Settlement[]
}

/** "el abono de diciembre" (varios turnos) · "la cancha de noviembre" (uno solo) */
export function chargeLabel(c: { month: string; turns: number }): string {
  return c.turns === 1 ? `la cancha de ${monthName(c.month)}` : `el abono de ${monthName(c.month)}`
}

export function buildPlataView(state: MoneyState, players: Player[], events: PadelEvent[], today: string): PlataView {
  const names: Record<string, string> = Object.fromEntries(players.map((p) => [p.id, p.name]))
  const name = (pid: string) => names[pid] ?? '?'
  const members = state.members.filter((id) => names[id])
  const memberSet = new Set(members)
  const pending = pendingCharges(state)

  const ids = new Set<string>(members)
  for (const [pid, v] of Object.entries(state.balances)) if (Math.abs(v) >= 1 && names[pid]) ids.add(pid)
  for (const l of state.ledger) if (names[l.playerId]) ids.add(l.playerId)
  const rowIds = [...ids].sort(
    (a, b) => Number(memberSet.has(b)) - Number(memberSet.has(a)) || name(a).localeCompare(name(b), 'es'),
  )

  const lastLot = [...state.lots].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1)
  const known = Object.fromEntries(Object.entries(state.balances).filter(([pid]) => names[pid]))
  return {
    state,
    today,
    members,
    names,
    name,
    isMember: (pid) => memberSet.has(pid),
    balance: (pid) => state.balances[pid] ?? 0,
    account: (pid) => accountOf(pid, state),
    toPay: (pid) => state.dues[pid] ?? 0,
    gap: state.gap,
    pending,
    purpose: joinNames([...new Set(pending.map(chargeLabel))]),
    cover: coverage(state, events, today),
    planilla: buildPlanilla(state, events, rowIds, today),
    rowIds,
    lastPrice: lastLot ? Math.round(lastLot.price) : 0,
    settle: settleUp(known, members),
  }
}

export function usePlata(): PlataView {
  const { money: state, players, events } = useData()
  const today = todayAR()
  return useMemo(() => buildPlataView(state, players, events, today), [state, players, events, today])
}

/** "+$5.000" · "−$5.000" · "$0" */
export function signedMoney(n: number): string {
  const v = Math.round(n)
  return v > 0 ? `+${money(v)}` : money(v)
}

/** ordena por nombre, con "yo" primero si se pasa */
export function byName(v: PlataView, me?: string | null) {
  return (a: string, b: string) => Number(b === me) - Number(a === me) || v.name(a).localeCompare(v.name(b), 'es')
}

// ---------- lo que se lee ----------

/** "Puso" · "Jugó" · "Le pagó a Ian" · "Cobró de Axel" · "Ajuste" */
export function entryVerb(e: LedgerEntry, name: (pid: string) => string): string {
  if (e.type === 'consumo') return e.notes === 'Turno perdido' ? 'Turno perdido' : 'Jugó'
  const t = transferOf(e)
  if (t) return t.dir === 'out' ? `Le pagó a ${name(t.other)}` : `Cobró de ${name(t.other)}`
  return e.type === 'pago' ? 'Puso' : 'Ajuste'
}

/** la nota de un movimiento, si es texto para leer (las de transferencia son internas) */
export function entryNote(e: LedgerEntry): string | undefined {
  if (transferOf(e) || e.type === 'consumo') return undefined
  return e.notes
}

/** "Queda 1 turno pago" · "Quedan 3 turnos pagos" · "No quedan turnos pagos" */
export function poolTitle(turns: number): string {
  if (turns <= 0) return 'No quedan turnos pagos'
  return turns === 1 ? 'Queda 1 turno pago' : `Quedan ${turns} turnos pagos`
}

const lower = (date: string) => fmtDayShort(date).toLowerCase()

/**
 * "Alcanza hasta el jueves 19/11. El jueves 26/11 hay que pagar la cancha."
 * Si hay una fecha sin turno ANTES de las cubiertas (se compró el mes que
 * viene y falta una cancha de este): "El jueves 26/11 no tiene turno pago.
 * Después alcanza hasta el jueves 17/12."
 */
export function coverageText(cover: Coverage): string {
  const last = cover.covered[cover.covered.length - 1]
  const first = cover.nextUnpaid
  const parts: string[] = []
  if (first && last && effectiveDate(first) < effectiveDate(last)) {
    parts.push(`El ${lower(effectiveDate(first))} no tiene turno pago: hay que pagar esa cancha.`)
    parts.push(`Después alcanza hasta el ${lower(effectiveDate(last))}.`)
  } else {
    if (last) parts.push(`Alcanza hasta el ${lower(effectiveDate(last))}.`)
    if (first) parts.push(`El ${lower(effectiveDate(first))} hay que pagar la cancha.`)
  }
  if (last) parts.push('Si no se juega, el turno pasa al jueves siguiente.')
  return parts.join(' ')
}

/** para el grupo de WhatsApp: cuánto pone cada uno, o cómo está el pozo */
export function paymentsMessage(v: PlataView, base: string = APP_URL): string {
  const link = `${base}/plata`
  if (v.gap <= 0) return [`🎾 ${poolTitle(v.state.pool.turns)}.`, coverageText(v.cover), link].filter(Boolean).join('\n')
  const owing = v.rowIds
    .filter((pid) => v.toPay(pid) > 0)
    .sort((a, b) => v.toPay(b) - v.toPay(a) || v.name(a).localeCompare(v.name(b), 'es'))
  const amounts = new Set(owing.map((pid) => v.toPay(pid)))
  const head = `🎾 Falta juntar ${money(v.gap)} para ${v.purpose}.`
  if (owing.length > 1 && amounts.size === 1)
    return [head, `Son ${money([...amounts][0])} cada uno: ${joinNames(owing.map(v.name))}.`, link].join('\n')
  return [head, 'Para quedar parejos, pone cada uno:', ...owing.map((pid) => `${v.name(pid)} ${money(v.toPay(pid))}`), link].join('\n')
}
