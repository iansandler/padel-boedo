import { describe, expect, it } from 'vitest'
import {
  accountOf,
  buildMoney,
  buildPlanilla,
  contributions,
  coverage,
  newPayment,
  newPurchase,
  newTransfer,
  pendingCharges,
  purchaseOf,
  settleUp,
  transferOf,
  transferPeer,
  weekdaysOfMonth,
  type MoneyInput,
} from './pozo'
import type { AbonoMonth, LedgerEntry, PadelEvent, Signup } from './types'

// EL CASO REAL (octubre–noviembre 2026), tal como está en la planilla del grupo:
// 8 abonados pusieron $36.000 cada uno ($288.000) por los 5 jueves de octubre
// ($57.600 la cancha, $14.400 por jugador). Llovió: en octubre se jugaron solo
// dos noches en el club (1/10 y 29/10); el 8/10 se jugó en otra cancha, pagada
// aparte. Los 3 turnos que quedaron se están jugando en noviembre. Dos
// invitados (X el 29/10, Y el 5/11) le pagaron $14.400 a A después de jugar.

const A8 = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']
let seq = 0
const nid = () => `id-${seq++}`

function ev(date: string, over: Partial<PadelEvent> = {}): PadelEvent {
  return {
    id: `ev-${date}`,
    date,
    kind: 'abono',
    cupos: 4,
    status: 'jugada',
    preassigned: [],
    pairs: [],
    createdAt: '2026-09-01T00:00:00Z',
    ...over,
  }
}
const played = (e: PadelEvent, ids: string[]): Signup[] =>
  ids.map((p) => ({ id: nid(), eventId: e.id, playerId: p, status: 'jugo', createdAt: '2026-09-28T10:00:00Z' }))
const pago = (pid: string, amount: number, date = '2026-10-13'): LedgerEntry => ({
  id: nid(),
  playerId: pid,
  date,
  amount,
  type: 'pago',
  month: date.slice(0, 7),
  createdAt: `${date}T12:00:00Z`,
})
const month = (m: string, cost: number, memberIds = A8): AbonoMonth => ({ id: nid(), month: m, cost, memberIds, pairs: [] })

function real(today = '2026-11-13'): MoneyInput {
  const events = [
    ev('2026-09-10'),
    ev('2026-09-17'),
    ev('2026-10-01'),
    ev('2026-10-08', { venue: 'Otra cancha', turno: 'a_favor' }),
    ev('2026-10-15', { status: 'cancelada', turno: 'a_favor' }),
    ev('2026-10-22', { status: 'cancelada', turno: 'a_favor' }),
    ev('2026-10-29'),
    ev('2026-11-05'),
    ev('2026-11-12'),
    ev('2026-11-19', { status: 'abierta' }),
    ev('2026-11-26', { status: 'abierta' }),
    ev('2026-12-03', { status: 'abierta' }),
  ]
  const by = (d: string) => events.find((e) => e.date === d)!
  const signups = [
    ...played(by('2026-09-10'), ['A', 'B', 'F', 'G']),
    ...played(by('2026-09-17'), ['A', 'C', 'F', 'B']),
    ...played(by('2026-10-01'), ['A', 'B', 'C', 'F']),
    ...played(by('2026-10-08'), ['B', 'C', 'F', 'H']),
    ...played(by('2026-10-29'), ['A', 'B', 'D', 'X']),
    ...played(by('2026-11-05'), ['A', 'B', 'G', 'Y']),
    ...played(by('2026-11-12'), ['A', 'B', 'C', 'G']),
  ]
  return {
    events,
    signups,
    // septiembre no se llevó en la app; noviembre nunca se pagó (se usan los turnos de octubre)
    abonoMonths: [month('2026-09', 0), month('2026-10', 288000), month('2026-11', 0, [])],
    ledger: A8.map((p) => pago(p, 36000)),
    weekday: 4,
    today,
  }
}

/** carga una compra de turnos */
function buy(input: MoneyInput, p: { month: string; turns: number; cost: number }, at: string) {
  const row = { ...newPurchase('A', p, at.slice(0, 10), at), id: nid() }
  input.ledger.push(row)
  return row
}
const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0)
const withGuests = (input: MoneyInput) => {
  input.ledger.push(...newTransfer('X', 'A', 14400, '2026-10-29', '2026-10-30T00:20:00Z'))
  input.ledger.push(...newTransfer('Y', 'A', 14400, '2026-11-05', '2026-11-06T00:10:00Z'))
  return input
}
const play = (input: MoneyInput, date: string, ids = ['A', 'B', 'C', 'G']) => {
  const e = input.events.find((x) => x.date === date)!
  e.status = 'jugada'
  input.signups.push(...played(e, ids))
}

describe('el pozo de turnos reproduce la planilla', () => {
  it('octubre (cargado con la versión anterior) compró 5 turnos de $57.600', () => {
    const s = buildMoney(real())
    expect(s.lots).toHaveLength(1)
    expect(s.lots[0]).toMatchObject({ id: 'legacy:2026-10', month: '2026-10', turns: 5, price: 57600, used: 4, legacy: true })
  })

  it('los saldos son los del Excel', () => {
    const s = buildMoney(real())
    expect(s.balances).toEqual({
      A: -21600, // jugó 4
      B: -21600, // jugó 4
      C: 7200, // jugó 2
      D: 21600, // jugó 1
      E: 36000, // no jugó
      F: 21600, // jugó 1 (el 8/10 fue en otra cancha: no cuenta)
      G: 7200, // jugó 2
      H: 36000, // no jugó en el club
      X: -14400, // invitado
      Y: -14400, // invitado
    })
  })

  it('las noches de noviembre usan los turnos de octubre aunque en noviembre no se haya pagado nada', () => {
    const s = buildMoney(real())
    const nov = s.nights.filter((n) => n.date.startsWith('2026-11'))
    expect(nov.map((n) => [n.source, n.each, n.lotId])).toEqual([
      ['turno', 14400, 'legacy:2026-10'],
      ['turno', 14400, 'legacy:2026-10'],
    ])
    expect(s.unpaid).toEqual([])
  })

  it('el acumulado baja $57.600 por noche y queda 1 turno', () => {
    const s = buildMoney(real())
    expect(s.nights.filter((n) => n.source === 'turno').map((n) => n.poolAfter)).toEqual([230400, 172800, 115200, 57600])
    expect(s.pool).toEqual({ turns: 1, value: 57600 })
  })

  it('lo de antes de la primera compra no se cobra ni se reclama', () => {
    const s = buildMoney(real())
    expect(s.nights.filter((n) => n.source === 'previa')).toHaveLength(2)
    expect(s.nights.filter((n) => n.source === 'previa').every((n) => n.each === 0)).toBe(true)
  })

  it('la suma de los saldos es lo que vale el pozo (nadie puso de más ni de menos)', () => {
    const s = buildMoney(real())
    expect(sum(s.balances)).toBe(57600)
    expect(s.charged).toBe(288000)
    expect(s.paidIn).toBe(288000)
    expect(s).toMatchObject({ gap: 0, surplus: 0, dues: {} })
  })

  it('las filas "consumo" guardadas por versiones viejas se ignoran', () => {
    const input = real()
    input.ledger.push({ ...pago('A', 0), amount: -18666.67, type: 'consumo', month: '2026-09' })
    expect(buildMoney(input).balances.A).toBe(-21600)
  })
})

describe('invitados: la plata pasa de una persona a otra', () => {
  it('el invitado queda al día y el que cobró lo debe al grupo', () => {
    const s = buildMoney(withGuests(real()))
    expect(s.balances.X).toBe(0)
    expect(s.balances.Y).toBe(0)
    expect(s.balances.A).toBe(-21600 - 28800)
    // sigue cerrando: no entró ni salió plata del grupo
    expect(s.paidIn).toBe(288000)
    expect(sum(s.balances)).toBe(57600)
  })

  it('la cuenta de cada uno separa lo que puso, lo que jugó y lo que tiene del grupo', () => {
    const s = buildMoney(withGuests(real()))
    expect(accountOf('A', s)).toMatchObject({ put: 36000, holds: 28800, nights: 4, played: 57600, balance: -50400 })
    expect(accountOf('X', s)).toMatchObject({ put: 14400, holds: 0, nights: 1, played: 14400, balance: 0 })
  })

  it('cada lado conoce al otro (para mostrar y para borrar los dos juntos)', () => {
    const [out, inn] = newTransfer('X', 'A', 14400, '2026-10-29', '2026-10-30T00:20:00Z')
    expect(transferOf(out)).toEqual({ dir: 'out', other: 'A' })
    expect(transferOf(inn)).toEqual({ dir: 'in', other: 'X' })
    const ledger = [out, inn, ...newTransfer('Y', 'A', 14400, '2026-11-05', '2026-11-06T00:10:00Z')]
    expect(transferPeer(out, ledger)).toBe(inn)
    expect(transferPeer(inn, ledger)).toBe(out)
    expect(transferOf(pago('A', 100))).toBeNull()
    // una nota escrita a mano no se confunde con una transferencia
    expect(transferOf({ ...pago('A', 100), notes: '→ le pagó a alguien' })).toBeNull()
  })

  it('la base puede devolver la hora en otro formato: la pareja se reconoce igual', () => {
    const [out, inn] = newTransfer('X', 'A', 14400, '2026-10-29', '2026-10-30T00:20:00.000Z')
    expect(transferPeer(out, [out, { ...inn, createdAt: '2026-10-30T00:20:00+00:00' }])).toBeDefined()
  })
})

describe('hasta cuándo alcanza', () => {
  it('queda un turno: cubre el 19/11 y el 26/11 hay que pagarlo', () => {
    const input = real()
    const c = coverage(buildMoney(input), input.events, input.today)
    expect(c.covered.map((e) => e.date)).toEqual(['2026-11-19'])
    expect(c.nextUnpaid?.date).toBe('2026-11-26')
  })

  it('si el 19/11 llueve, el turno pasa solo al 26/11', () => {
    const input = real('2026-11-20')
    input.events = input.events.map((e) => (e.date === '2026-11-19' ? { ...e, status: 'cancelada', turno: 'a_favor' } : e))
    const s = buildMoney(input)
    expect(s.pool.turns).toBe(1)
    const c = coverage(s, input.events, input.today)
    expect(c.covered.map((e) => e.date)).toEqual(['2026-11-26'])
    expect(c.nextUnpaid?.date).toBe('2026-12-03')
  })

  it('una compra no paga noches de meses anteriores', () => {
    const input = real('2026-11-28')
    play(input, '2026-11-19')
    play(input, '2026-11-26')
    buy(input, { month: '2026-12', turns: 4, cost: 240000 }, '2026-11-28T15:00:00Z')
    const s = buildMoney(input)
    expect(s.unpaid.map((n) => n.date)).toEqual(['2026-11-26'])
    expect(s.lots.find((l) => l.month === '2026-12')?.used).toBe(0)
  })
})

describe('comprar turnos', () => {
  it('una compra son N turnos por $X, sin mirar el calendario', () => {
    const input = real('2026-11-28')
    const row = buy(input, { month: '2026-12', turns: 3, cost: 180000 }, '2026-11-28T15:00:00Z')
    expect(purchaseOf(row)).toMatchObject({ month: '2026-12', turns: 3, cost: 180000 })
    expect(row.amount).toBe(0)
    const s = buildMoney(input)
    expect(s.lots.at(-1)).toMatchObject({ turns: 3, price: 60000, legacy: false, boughtOn: '2026-11-28' })
    expect(s.pool).toEqual({ turns: 4, value: 57600 + 180000 })
    // la compra no es un movimiento de nadie
    expect(s.ledger.some((l) => purchaseOf(l))).toBe(false)
    expect(s.balances.A).toBe(-21600)
    // falta juntar exactamente lo que cobró el club
    expect(s.gap).toBe(180000)
    expect(pendingCharges(s)).toEqual([{ lotId: row.id, month: '2026-12', turns: 3, amount: 180000, missing: 180000 }])
  })

  it('el reparto sugerido: el que jugó de más pone más; el que pagó y no jugó, casi nada', () => {
    const input = real('2026-11-28')
    buy(input, { month: '2026-12', turns: 4, cost: 240000 }, '2026-11-28T15:00:00Z')
    const s = buildMoney(input)
    expect(sum(s.dues)).toBe(240000)
    // todos quedan al mismo nivel: E y H (pagaron octubre y no jugaron) casi no ponen
    const level = s.balances.A + s.dues.A
    for (const pid of Object.keys(s.dues)) expect(Math.abs(s.balances[pid] + s.dues[pid] - level)).toBeLessThanOrEqual(1)
    expect(s.dues.E).toBe(4800)
    expect(s.dues.H).toBe(4800)
    expect(s.dues.A).toBe(62400)
    expect(s.dues.A).toBeGreaterThan(s.dues.C)
  })

  it('lo que le falta a cada uno no cambia porque después se juegue otra noche', () => {
    const input = real('2026-12-04')
    input.events = input.events.map((e) =>
      e.date <= '2026-11-26' && e.status === 'abierta' ? { ...e, status: 'cancelada', turno: 'a_favor' } : e,
    )
    buy(input, { month: '2026-12', turns: 4, cost: 240000 }, '2026-11-28T15:00:00Z')
    const q = buildMoney(input).dues
    // pagan todos menos B
    for (const [pid, amount] of Object.entries(q))
      if (pid !== 'B') input.ledger.push(newPayment(pid, amount, '2026-11-29', '2026-11-29T12:00:00Z'))
    expect(buildMoney(input).dues).toEqual({ B: q.B })
    play(input, '2026-12-03', ['A', 'C', 'D', 'F'])
    const s = buildMoney(input)
    expect(s.dues).toEqual({ B: q.B })
    expect(s.gap).toBe(q.B)
    expect(pendingCharges(s)[0].missing).toBe(q.B)
  })

  it('si la ponen en partes iguales (no como sugiere la app), igual deja de faltar', () => {
    const input = real('2026-11-28')
    buy(input, { month: '2026-12', turns: 4, cost: 240000 }, '2026-11-28T15:00:00Z')
    for (const pid of A8) input.ledger.push(newPayment(pid, 30000, '2026-11-29', '2026-11-29T12:00:00Z'))
    const s = buildMoney(input)
    expect(s.gap).toBe(0)
    expect(s.dues).toEqual({})
    expect(pendingCharges(s)).toEqual([])
    // la diferencia queda en los saldos: A sigue debajo de E
    expect(s.balances.A).toBe(-21600 + 30000)
    expect(s.balances.E).toBe(36000 + 30000)
  })

  it('un invitado que paga después no hace "faltar" nada: el que cobró pone más la próxima vez', () => {
    const input = real('2026-12-04')
    input.events = input.events.map((e) =>
      e.date <= '2026-11-26' && e.status === 'abierta' ? { ...e, status: 'cancelada', turno: 'a_favor' } : e,
    )
    buy(input, { month: '2026-12', turns: 4, cost: 240000 }, '2026-11-28T15:00:00Z')
    for (const [pid, amount] of Object.entries(buildMoney(input).dues))
      input.ledger.push(newPayment(pid, amount, '2026-11-29', '2026-11-29T12:00:00Z'))
    const before = buildMoney(input)
    expect(before.gap).toBe(0)
    play(input, '2026-12-03', ['A', 'C', 'D', 'X'])
    input.ledger.push(...newTransfer('X', 'A', 14400, '2026-12-03', '2026-12-04T00:10:00Z'))
    const s = buildMoney(input)
    expect(s.gap).toBe(0)
    expect(s.dues).toEqual({})
    expect(s.balances.X).toBe(before.balances.X) // jugó y pagó
    expect(s.balances.A).toBe(before.balances.A - 14400 - 14400) // jugó, y tiene la plata de X
  })

  it('lo que alguien adelantó antes de cargar la compra ya cuenta', () => {
    const input = real('2026-11-28')
    input.ledger.push(newPayment('F', 36000, '2026-11-27', '2026-11-27T12:00:00Z'))
    expect(buildMoney(input)).toMatchObject({ gap: 0, surplus: 36000 })
    buy(input, { month: '2026-12', turns: 5, cost: 288000 }, '2026-11-28T15:00:00Z')
    const s = buildMoney(input)
    expect(s).toMatchObject({ gap: 252000, surplus: 0 })
    expect(sum(s.dues)).toBe(252000)
  })

  it('corregir una compra sin cambiar el monto no le cambia a nadie lo que falta', () => {
    const input = real('2026-11-28')
    const row = buy(input, { month: '2026-12', turns: 5, cost: 288000 }, '2026-11-28T15:00:00Z')
    for (const [pid, amount] of Object.entries(buildMoney(input).dues))
      if (!['B', 'D', 'G'].includes(pid)) input.ledger.push(newPayment(pid, amount, '2026-11-29', '2026-11-29T12:00:00Z'))
    const before = buildMoney(input)
    // eran 4 turnos, no 5: se corrige conservando la hora de carga
    const fixed = { ...newPurchase('A', { month: '2026-12', turns: 4, cost: 288000 }, row.date, row.createdAt), id: nid() }
    input.ledger = [...input.ledger.filter((l) => l.id !== row.id), fixed]
    const after = buildMoney(input)
    expect(after.lots.at(-1)).toMatchObject({ turns: 4, price: 72000 })
    expect(after.gap).toBe(before.gap)
    expect(after.dues).toEqual(before.dues)
  })
})

describe('una noche sin turno pago', () => {
  const lastThursday = () => {
    const input = withGuests(real('2026-11-27'))
    play(input, '2026-11-19')
    play(input, '2026-11-26')
    return input
  }

  it('queda señalada y no cobra hasta que se carga lo que se pagó', () => {
    const s = buildMoney(lastThursday())
    expect(s.unpaid.map((n) => n.date)).toEqual(['2026-11-26'])
    expect(s.pool.turns).toBe(0)
    expect(s.gap).toBe(0)
    expect(s.balances.A).toBe(-50400 - 14400)
  })

  it('se carga como una compra de 1 turno: la pagan los que jugaron y se sugiere que ponga el que más debe', () => {
    const input = lastThursday()
    buy(input, { month: '2026-11', turns: 1, cost: 57600 }, '2026-11-27T12:00:00Z')
    const s = buildMoney(input)
    expect(s.unpaid).toEqual([])
    expect(s.nights.at(-1)).toMatchObject({ date: '2026-11-26', source: 'turno', each: 14400 })
    // A: −50.400 − 14.400 − 14.400 · B: −21.600 − 28.800
    expect(s.balances.A).toBe(-79200)
    expect(s.balances.B).toBe(-50400)
    expect(s.gap).toBe(57600)
    expect(s.dues).toEqual({ A: 43200, B: 14400 })
  })

  it('cuando ponen lo suyo, deja de faltar', () => {
    const input = lastThursday()
    buy(input, { month: '2026-11', turns: 1, cost: 57600 }, '2026-11-27T12:00:00Z')
    input.ledger.push(
      newPayment('A', 43200, '2026-11-27', '2026-11-27T13:00:00Z'),
      newPayment('B', 14400, '2026-11-27', '2026-11-27T13:00:00Z'),
    )
    const s = buildMoney(input)
    expect(s.gap).toBe(0)
    expect(s.dues).toEqual({})
    expect(pendingCharges(s)).toEqual([])
    expect(sum(s.balances)).toBe(0)
  })

  it('si en la cancha cada uno de los 4 pagó su parte, también deja de faltar', () => {
    const input = lastThursday()
    buy(input, { month: '2026-11', turns: 1, cost: 57600 }, '2026-11-27T12:00:00Z')
    for (const pid of ['A', 'B', 'C', 'G']) input.ledger.push(newPayment(pid, 14400, '2026-11-27', '2026-11-27T13:00:00Z'))
    const s = buildMoney(input)
    expect(s.gap).toBe(0)
    expect(s.dues).toEqual({})
    // lo de antes sigue en los saldos (A todavía debe lo de octubre y lo que cobró de los invitados)
    expect(s.balances.A).toBe(-79200 + 14400)
  })

  it('el jueves adelantado al mes anterior usa el abono de su mes', () => {
    const input = real('2026-12-01')
    input.events = input.events.map((e) =>
      e.date <= '2026-11-26' && e.status === 'abierta' ? { ...e, status: 'cancelada', turno: 'perdido' } : e,
    )
    buy(input, { month: '2026-12', turns: 4, cost: 240000 }, '2026-11-28T15:00:00Z')
    const e = input.events.find((x) => x.date === '2026-12-03')!
    e.playDate = '2026-11-30'
    play(input, '2026-12-03')
    const s = buildMoney(input)
    expect(s.unpaid).toEqual([])
    expect(s.nights.at(-1)).toMatchObject({ date: '2026-11-30', source: 'turno', each: 15000 })
  })
})

describe('emparejar', () => {
  it('con los saldos reales: los que jugaron de más les pasan a los que pagaron y no jugaron', () => {
    const s = buildMoney(withGuests(real()))
    expect(settleUp(s.balances, A8)).toEqual([
      { from: 'A', to: 'E', amount: 28800 },
      { from: 'A', to: 'H', amount: 28800 },
      { from: 'B', to: 'D', amount: 14400 },
      { from: 'B', to: 'F', amount: 14400 },
    ])
  })

  it('después de emparejar, todos los abonados quedan con lo mismo a favor', () => {
    const s = buildMoney(withGuests(real()))
    const bal = { ...s.balances }
    for (const t of settleUp(s.balances, A8)) {
      bal[t.from] += t.amount
      bal[t.to] -= t.amount
    }
    for (const id of A8) expect(bal[id]).toBe(7200) // un turno pago entre 8
  })

  it('el que deja el grupo recupera todo lo que tenía a favor; el invitado que debe, paga', () => {
    const s = buildMoney(real())
    const seven = A8.filter((x) => x !== 'E')
    const plan = settleUp(s.balances, seven)
    expect(plan.filter((t) => t.to === 'E').reduce((a, t) => a + t.amount, 0)).toBe(36000)
    expect(plan.filter((t) => t.from === 'X').reduce((a, t) => a + t.amount, 0)).toBe(14400)
    expect(plan.filter((t) => t.from === 'Y').reduce((a, t) => a + t.amount, 0)).toBe(14400)
  })

  it('todos parejos: no hay nada que pasar', () => {
    expect(settleUp({ A: 5000, B: 5000 }, ['A', 'B'])).toEqual([])
    expect(settleUp({}, [])).toEqual([])
  })
})

describe('quién pone cuando hay que juntar', () => {
  it('sin deudas ni saldos a favor: partes iguales', () => {
    expect(Object.values(contributions(288000, {}, A8))).toEqual(Array(8).fill(36000))
  })

  it('el que jugó de más pone más; el que tiene de sobra, nada', () => {
    const balances = { A: -21600, B: -50400, C: -21600, D: 21600, E: 36000, F: 21600, G: -21600, H: 36000 }
    const c = contributions(240000, balances, A8)
    expect(c).toEqual({ A: 49600, B: 78400, C: 49600, D: 6400, F: 6400, G: 49600 })
    for (const [pid, put] of Object.entries(c)) expect(balances[pid as keyof typeof balances] + put).toBe(28000)
  })

  it('reparte pesos enteros sin perder ni inventar plata', () => {
    const c = contributions(100000, {}, ['A', 'B', 'C'])
    expect(sum(c)).toBe(100000)
    expect(Object.values(c).every((v) => Number.isInteger(v))).toBe(true)
  })

  it('un abonado repetido en la lista no pierde plata', () => {
    expect(sum(contributions(100000, {}, ['A', 'A', 'B']))).toBe(100000)
  })

  it('nada que juntar, o nadie a quien pedirle: nadie pone', () => {
    expect(contributions(0, { A: -5000 }, ['A'])).toEqual({})
    expect(contributions(30000, { X: -14400 }, [])).toEqual({})
  })
})

describe('turnos que se pierden', () => {
  it('gasta un turno del pozo y lo absorben todos los abonados por igual', () => {
    const input = real('2026-11-20')
    input.events = input.events.map((e) => (e.date === '2026-11-19' ? { ...e, status: 'cancelada', turno: 'perdido' } : e))
    const s = buildMoney(input)
    expect(s.pool.turns).toBe(0)
    expect(s.nights.at(-1)).toMatchObject({ source: 'perdido', cost: 57600, each: 7200, players: A8 })
    expect(s.balances.E).toBe(36000 - 7200)
    expect(sum(s.balances)).toBe(0)
    expect(coverage(s, input.events, input.today).nextUnpaid?.date).toBe('2026-11-26')
  })

  it('sin turno pago no se pierde nada', () => {
    const input = real('2026-11-27')
    play(input, '2026-11-19')
    input.events = input.events.map((e) => (e.date === '2026-11-26' ? { ...e, status: 'cancelada', turno: 'perdido' } : e))
    const s = buildMoney(input)
    expect(s.nights.some((n) => n.source === 'perdido')).toBe(false)
    expect(sum(s.balances)).toBe(0)
  })
})

describe('dos compras a distinto precio', () => {
  it('se gasta primero el turno más viejo', () => {
    const input = real('2026-12-04')
    play(input, '2026-11-19')
    input.events = input.events.map((e) => (e.date === '2026-11-26' ? { ...e, status: 'cancelada', turno: 'a_favor' } : e))
    buy(input, { month: '2026-12', turns: 5, cost: 325000 }, '2026-11-30T12:00:00Z')
    play(input, '2026-12-03')
    const s = buildMoney(input)
    expect(s.nights.at(-2)).toMatchObject({ date: '2026-11-19', lotId: 'legacy:2026-10', each: 14400 })
    expect(s.nights.at(-1)).toMatchObject({ date: '2026-12-03', each: 16250 })
  })

  it('los jueves del mes, para sugerir cuántos turnos comprar', () => {
    expect(weekdaysOfMonth('2026-12', 4)).toEqual(['2026-12-03', '2026-12-10', '2026-12-17', '2026-12-24', '2026-12-31'])
  })
})

describe('la planilla', () => {
  it('tiene una columna por fecha desde la primera compra, y cierra', () => {
    const input = real()
    const s = buildMoney(input)
    const p = buildPlanilla(s, input.events, [...A8, 'X', 'Y'], input.today)
    expect(p.columns.map((c) => [c.date.slice(5), c.kind])).toEqual([
      ['10-01', 'noche'],
      ['10-08', 'aparte'],
      ['10-15', 'lluvia'],
      ['10-22', 'lluvia'],
      ['10-29', 'noche'],
      ['11-05', 'noche'],
      ['11-12', 'noche'],
      ['11-19', 'futura'],
      ['11-26', 'futura'],
    ])
    expect(p.columns.map((c) => c.poolAfter)).toEqual([230400, 230400, 230400, 230400, 172800, 115200, 57600, 57600, 57600])
    expect(p.columns.filter((c) => c.kind === 'futura').map((c) => c.covered)).toEqual([true, false])
    const a = p.rows.find((r) => r.playerId === 'A')!
    expect(a.put).toBe(36000)
    expect(a.cells).toEqual([-14400, null, null, null, -14400, -14400, -14400, null, null])
    expect(a.balance).toBe(-21600)
    expect(p.hasEarlier).toBe(false)
    expect(p.totals).toMatchObject({ put: 288000, balance: 57600, charged: 288000 })
  })

  it('cargar una compra después no cambia el pozo de las fechas viejas', () => {
    const input = real('2026-11-28')
    buy(input, { month: '2026-12', turns: 4, cost: 240000 }, '2026-11-28T15:00:00Z')
    const p = buildPlanilla(buildMoney(input), input.events, A8, input.today)
    expect(p.columns[0].poolAfter).toBe(230400)
    expect(p.columns.find((c) => c.date === '2026-11-12')?.poolAfter).toBe(57600)
    expect(p.columns.find((c) => c.date === '2026-12-03')?.poolAfter).toBe(57600 + 240000)
  })

  it('con mucha historia, lo viejo se resume en "Antes" y la fila sigue cerrando', () => {
    const input = real()
    const s = buildMoney(input)
    const p = buildPlanilla(s, input.events, [...A8, 'X', 'Y'], input.today, { maxPast: 2 })
    expect(p.columns.filter((c) => c.kind !== 'futura').map((c) => c.date.slice(5))).toEqual(['11-05', '11-12'])
    const a = p.rows.find((r) => r.playerId === 'A')!
    expect(a.earlier).toBe(-28800)
    expect(a.put + a.earlier + a.cells.reduce<number>((t, v) => t + (v ?? 0), 0)).toBe(a.balance)
    expect(p.hasEarlier).toBe(true)
  })
})
