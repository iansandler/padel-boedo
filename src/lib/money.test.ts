import { describe, expect, it } from 'vitest'
import {
  abonoNightsInMonth,
  aporteSugerido,
  balances,
  creditOfMonth,
  deriveConsumos,
  effectiveLedger,
  nightCharge,
  newPayment,
  pendingCredits,
  turnoOf,
  turnPrice,
} from './money'
import type { AbonoMonth, LedgerEntry, PadelEvent, Signup } from './types'

// Caso real de octubre 2026: 5 jueves, abono $200.000, 8 abonados que ponen
// $25.000 cada uno. El 8/10 llovió y se jugó en La Normanda (pagaron aparte):
// el turno de SB5 queda a favor y tiene que llegar a noviembre UNA sola vez.

const A8 = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']
let seq = 0
const nid = () => `m-${seq++}`

function ev(date: string, over: Partial<PadelEvent> = {}): PadelEvent {
  return {
    id: `ev-${date}`,
    date,
    kind: 'abono',
    cupos: 4,
    status: 'jugada',
    preassigned: [],
    pairs: [],
    createdAt: '2026-09-28T00:00:00Z',
    ...over,
  }
}

function played(e: PadelEvent, ids: string[]): Signup[] {
  return ids.map((p) => ({ id: nid(), eventId: e.id, playerId: p, status: 'jugo', createdAt: '2026-09-28T10:00:00Z' }))
}

const month = (m: string, cost: number): AbonoMonth => ({ id: nid(), month: m, cost, memberIds: A8, pairs: [] })

function october() {
  const events = [
    ev('2026-10-01'),
    ev('2026-10-08', { venue: 'La Normanda', turno: 'a_favor' }),
    ev('2026-10-15'),
    ev('2026-10-22'),
    ev('2026-10-29'),
  ]
  const signups = [
    ...played(events[0], ['A', 'B', 'C', 'D']),
    ...played(events[1], ['A', 'E', 'F', 'G']), // en La Normanda: no se cobra en la app
    ...played(events[2], ['B', 'C', 'E', 'H']),
    ...played(events[3], ['A', 'D', 'F', 'H']),
    ...played(events[4], ['B', 'E', 'G', 'H']),
  ]
  const months = [month('2026-10', 200000)]
  const pagos: LedgerEntry[] = A8.map((p) => newPayment(p, 25000, '2026-10', '2026-10-01', '2026-10-01T10:00:00Z'))
  return { events, signups, months, pagos }
}

describe('turnos del abono', () => {
  it('qué pasó con el turno: otra cancha y suspendida a favor no se pierden; canceladas viejas sí', () => {
    expect(turnoOf(ev('2026-10-08', { venue: 'La Normanda' }))).toBe('a_favor')
    expect(turnoOf(ev('2026-10-08', { status: 'cancelada' }))).toBe('perdido')
    expect(turnoOf(ev('2026-10-08', { status: 'cancelada', turno: 'a_favor' }))).toBe('a_favor')
    expect(turnoOf(ev('2026-10-15', { status: 'abierta' }))).toBe('pendiente')
  })

  it('octubre: el 8/10 en otra cancha NO cambia el precio de las demás noches (C/5)', () => {
    const { events, months } = october()
    expect(abonoNightsInMonth(events, '2026-10')).toBe(5)
    expect(turnPrice('2026-10', months, events)).toBe(40000)
    expect(nightCharge(events[1], events, months)).toBe(0)
    expect(nightCharge(events[0], events, months)).toBe(40000)
  })

  it('octubre: los saldos suman exactamente el turno a favor (C/5)', () => {
    const { events, signups, months, pagos } = october()
    const ledger = effectiveLedger(pagos, events, signups, months)
    const bal = balances(ledger, '2026-10')
    expect(bal).toMatchObject({ A: 5000, B: -5000, C: 5000, D: 5000, E: 5000, F: 15000, G: 15000, H: -5000 })
    const sum = Object.values(bal).reduce((a, b) => a + b, 0)
    expect(sum).toBe(40000)
    expect(creditOfMonth('2026-10', events, months)).toBe(40000)
  })

  it('noviembre: con el precio LLENO, los aportes suman lo que factura el club (lleno − a favor)', () => {
    const { events, signups, months, pagos } = october()
    const ledger = effectiveLedger(pagos, events, signups, months)
    const nov = month('2026-11', 160000) // 4 jueves × $40.000
    const aportes = aporteSugerido(nov, balances(ledger, '2026-10'))
    const total = Object.values(aportes).reduce((a, b) => a + b, 0)
    expect(total).toBe(120000)
    expect(aportes).toMatchObject({ A: 15000, B: 25000, F: 5000, H: 25000 })
  })

  it('el crédito se descuenta UNA sola vez: después de noviembre los saldos vuelven a cero', () => {
    const { events, signups, months, pagos } = october()
    const nov = month('2026-11', 160000)
    const novEvents = ['2026-11-05', '2026-11-12', '2026-11-19', '2026-11-26'].map((d) => ev(d))
    const allEvents = [...events, ...novEvents]
    const novSignups = [
      ...played(novEvents[0], ['A', 'B', 'C', 'D']),
      ...played(novEvents[1], ['E', 'F', 'G', 'H']),
      ...played(novEvents[2], ['A', 'B', 'C', 'D']),
      ...played(novEvents[3], ['E', 'F', 'G', 'H']),
    ]
    const before = effectiveLedger(pagos, allEvents, [...signups, ...novSignups], [...months, nov])
    const aportes = aporteSugerido(nov, balances(before, '2026-10'))
    const novPagos = Object.entries(aportes).map(([p, a]) => newPayment(p, a, '2026-11', '2026-11-02', 'x'))
    const after = effectiveLedger([...pagos, ...novPagos], allEvents, [...signups, ...novSignups], [...months, nov])
    const sum = Object.values(balances(after, '2026-11')).reduce((a, b) => a + b, 0)
    expect(Math.abs(sum)).toBeLessThan(0.05)
  })

  it('turno perdido: lo absorben las otras noches (C/4) y no queda crédito', () => {
    const { events, months } = october()
    const lost = events.map((e) => (e.date === '2026-10-08' ? { ...e, status: 'cancelada' as const, turno: 'perdido' as const, venue: undefined } : e))
    expect(turnPrice('2026-10', months, lost)).toBe(50000)
    expect(creditOfMonth('2026-10', lost, months)).toBe(0)
  })

  it('cambiar el costo después recalcula todas las noches ya jugadas', () => {
    const { events, signups, pagos } = october()
    const l1 = effectiveLedger(pagos, events, signups, [month('2026-10', 200000)])
    const l2 = effectiveLedger(pagos, events, signups, [month('2026-10', 210000)])
    const consumed = (l: LedgerEntry[]) => -l.filter((x) => x.type === 'consumo').reduce((a, x) => a + x.amount, 0)
    expect(consumed(l1)).toBe(160000)
    expect(consumed(l2)).toBe(168000)
  })

  it('una noche cerrada antes de cargar el costo igual se cobra cuando se carga', () => {
    const { events, signups } = october()
    expect(deriveConsumos(events, signups, [])).toHaveLength(0)
    expect(deriveConsumos(events, signups, [month('2026-10', 200000)])).toHaveLength(16)
  })

  it('las filas "consumo" viejas guardadas se ignoran (no se cobra dos veces)', () => {
    const { events, signups, months, pagos } = october()
    const viejo: LedgerEntry = {
      id: 'old',
      playerId: 'A',
      date: '2026-10-01',
      amount: -40000,
      type: 'consumo',
      eventId: events[0].id,
      month: '2026-10',
      createdAt: 'x',
    }
    const ledger = effectiveLedger([...pagos, viejo], events, signups, months)
    expect(ledger.find((l) => l.id === 'old')).toBeUndefined()
  })

  it('pasada a otro día: se cobra al precio del mes original e imputa a ese mes', () => {
    const { events, signups, months } = october()
    const moved = events.map((e) => (e.date === '2026-10-29' ? { ...e, playDate: '2026-11-03' } : e))
    const c = deriveConsumos(moved, signups, months).filter((x) => x.eventId === 'ev-2026-10-29')
    expect(c).toHaveLength(4)
    expect(c[0].month).toBe('2026-10')
    expect(c[0].date).toBe('2026-11-03')
    expect(c[0].amount).toBe(-10000)
  })

  it('partido extra con el turno a favor: lo cobra a su precio y el crédito deja de estar pendiente', () => {
    const { events, signups, months } = october()
    const extra: PadelEvent = { ...ev('2026-11-20'), id: 'extra', kind: 'adhoc', recovers: 'ev-2026-10-08' }
    const all = [...events, extra]
    expect(pendingCredits('2026-10', all)).toHaveLength(0)
    expect(creditOfMonth('2026-10', all, months)).toBe(0)
    const c = deriveConsumos(all, [...signups, ...played(extra, ['A', 'B', 'C', 'D'])], months).filter(
      (x) => x.eventId === 'extra',
    )
    expect(c.map((x) => x.amount)).toEqual([-10000, -10000, -10000, -10000])
    expect(c[0].month).toBe('2026-10')
  })
})
