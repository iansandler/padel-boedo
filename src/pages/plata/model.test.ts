import { describe, expect, it } from 'vitest'
import type { AbonoMonth, LedgerEntry, PadelEvent, Player } from '../../lib/types'
import { buildPlataModel, monthStatus, paymentsMessage } from './model'

// Noviembre: $288.000, 4 jueves, 8 abonados → $36.000 cada uno.
const IDS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
const players: Player[] = IDS.map((id) => ({ id, name: id.toUpperCase(), active: true, createdAt: '2026-08-01' }))
const nov: AbonoMonth = { id: 'nov', month: '2026-11', cost: 288000, memberIds: IDS, pairs: [] }
const events: PadelEvent[] = ['2026-11-05', '2026-11-12', '2026-11-19', '2026-11-26'].map((date) => ({
  id: date,
  date,
  kind: 'abono',
  cupos: 4,
  status: 'abierta',
  preassigned: [],
  pairs: [],
  createdAt: '2026-10-01',
}))
const pay = (playerId: string, amount: number): LedgerEntry => ({
  id: `p-${playerId}`,
  playerId,
  date: '2026-11-01',
  amount,
  type: 'pago',
  month: '2026-11',
  createdAt: '2026-11-01T12:00:00Z',
})
const model = (ledger: LedgerEntry[]) =>
  buildPlataModel('2026-11', players, events, [nov], ledger, 4, '2026-11-01')
const base = 'https://padel-boedo.vercel.app'

describe('mi cuenta del mes: una sola cifra', () => {
  it('abonado que todavía no pagó: le toca su parte', () => {
    const st = monthStatus(model([]), 'a')
    expect(st).toEqual({ kind: 'due', caption: 'Te toca poner', amount: 36000, detail: 'Tu parte de noviembre' })
  })

  it('arrastra deuda de octubre: se suma y se explica', () => {
    const debt: LedgerEntry = { ...pay('a', -18000), id: 'd', type: 'consumo', month: '2026-10', date: '2026-10-29' }
    const st = monthStatus(model([debt]), 'a')
    expect(st.kind === 'due' && st.amount).toBe(54000)
    expect(st.kind === 'due' && st.detail).toBe('Tu parte $36.000 + $18.000 pendiente de octubre')
  })

  it('ya pagó: al día', () => {
    const st = monthStatus(model([pay('a', 36000)]), 'a')
    expect(st.kind).toBe('paid')
    expect(st.kind === 'paid' && st.detail).toBe('Pusiste $36.000 para noviembre')
  })

  it('mes sin precio: no inventa un monto', () => {
    const m = buildPlataModel('2026-11', players, events, [{ ...nov, cost: 0 }], [], 4, '2026-11-01')
    expect(monthStatus(m, 'a').kind).toBe('unset')
  })
})

describe('mensaje de plata para el grupo', () => {
  it('a principio de mes: cuánto pone cada uno', () => {
    const m = model([])
    expect(paymentsMessage(m, IDS, 8, base)).toBe(
      ['🎾 Abono de noviembre · 4 jueves', 'Son $36.000 cada uno.', `${base}/plata?mes=2026-11`].join('\n'),
    )
  })

  it('después: quién falta', () => {
    const m = model(IDS.slice(0, 6).map((id) => pay(id, 36000)))
    expect(paymentsMessage(m, ['g', 'h'], 8, base)).toBe(
      ['Abono de noviembre · pagaron 6 de 8', 'Falta: G $36.000 · H $36.000', `${base}/plata?mes=2026-11`].join('\n'),
    )
  })
})
