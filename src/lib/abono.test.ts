import { describe, expect, it } from 'vitest'
import {
  abonoNightsInMonth,
  aporteSugerido,
  balances,
  buildConsumos,
  nightCost,
  newPayment,
  poolStatus,
} from './money'
import { computeLineup, dayTierOf, mondayOf } from './priority'
import type { AbonoMonth, LedgerEntry, PadelEvent, Pair, Signup } from './types'

// ---------- helpers ----------

let idSeq = 0
const nid = () => `id-${idSeq++}`

function mkEvent(date: string, over: Partial<PadelEvent> = {}): PadelEvent {
  return {
    id: nid(),
    date,
    kind: 'abono',
    cupos: 4,
    status: 'abierta',
    preassigned: [],
    pairs: [],
    createdAt: date + 'T00:00:00Z',
    ...over,
  }
}

// createdAt controla el DÍA de confirmación (escalón) y el orden fino
function mkSignup(eventId: string, playerId: string, createdAt: string, over: Partial<Signup> = {}): Signup {
  return { id: nid(), eventId, playerId, status: 'anotado', createdAt, ...over }
}

// Jueves de septiembre 2026 (lunes de esas semanas: 8/31, 9/7, 9/14, 9/21)
const J1 = '2026-09-03'
const J2 = '2026-09-10'
const P8 = ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']
const RANKING = Object.fromEntries(P8.map((p, i) => [p, 1000 + i * 10])) // p7 el mejor

function lineupFor(
  event: PadelEvent,
  signups: Signup[],
  history: { event: PadelEvent; signups: Signup[] }[],
  over: Partial<Parameters<typeof computeLineup>[0]> = {},
) {
  return computeLineup({
    target: event,
    candidateIds: signups.filter((s) => s.status === 'anotado').map((s) => s.playerId),
    targetSignups: signups,
    history,
    abonoMemberIds: P8,
    rankingPoints: RANKING,
    monthPairs: [],
    ...over,
  })
}

describe('helpers de semana', () => {
  it('mondayOf devuelve el lunes de la semana del evento', () => {
    expect(mondayOf('2026-09-03')).toBe('2026-08-31') // jueves → su lunes
    expect(mondayOf('2026-08-31')).toBe('2026-08-31') // lunes → sí mismo
  })
  it('confirmar antes del lunes cuenta como lunes', () => {
    expect(dayTierOf('2026-08-29T10:00:00', J1)).toBe(0) // sábado previo
    expect(dayTierOf('2026-08-31T10:00:00', J1)).toBe(0) // lunes
    expect(dayTierOf('2026-09-01T10:00:00', J1)).toBe(1) // martes
  })

  it('el día de confirmación se mide en hora ARGENTINA, no UTC', () => {
    // miércoles 2/9 a las 23:30 de Argentina = jueves 3/9 02:30 UTC.
    // Debe contar como MIÉRCOLES (tier 2), no jueves.
    expect(dayTierOf('2026-09-03T02:30:00Z', J1)).toBe(2)
    // lunes 31/8 a las 22:00 ART = martes 1/9 01:00 UTC → cuenta como LUNES
    expect(dayTierOf('2026-09-01T01:00:00Z', J1)).toBe(0)
  })
})

describe('prioridades v2 (reglas del grupo)', () => {
  it('si el lunes confirman 4, juegan esos 4', () => {
    const e = mkEvent(J1)
    const signups = ['p0', 'p1', 'p2', 'p3'].map((p, i) => mkSignup(e.id, p, `2026-08-31T10:0${i}:00`))
    const { lineup } = lineupFor(e, signups, [])
    expect(lineup.cupo.sort()).toEqual(['p0', 'p1', 'p2', 'p3'])
    expect(lineup.espera).toHaveLength(0)
  })

  it('el del martes queda en espera aunque haya jugado menos que los del lunes', () => {
    // p4 jugó 0 este mes pero confirma martes; los del lunes ya jugaron 1
    const e1 = mkEvent(J1, { status: 'jugada' })
    const h1 = ['p0', 'p1', 'p2', 'p3'].map((p) => mkSignup(e1.id, p, '2026-08-31T10:00:00', { status: 'jugo' }))
    const e2 = mkEvent(J2)
    const signups = [
      ...['p0', 'p1', 'p2', 'p3'].map((p, i) => mkSignup(e2.id, p, `2026-09-07T10:0${i}:00`)), // lunes
      mkSignup(e2.id, 'p4', '2026-09-08T09:00:00'), // martes
    ]
    const { lineup } = lineupFor(e2, signups, [{ event: e1, signups: h1 }])
    expect(lineup.cupo.sort()).toEqual(['p0', 'p1', 'p2', 'p3'])
    expect(lineup.espera).toEqual(['p4'])
  })

  it('con 5 el lunes, el que más jugó en el mes queda afuera', () => {
    const e1 = mkEvent(J1, { status: 'jugada' })
    const h1 = ['p0', 'p1', 'p2', 'p3'].map((p) => mkSignup(e1.id, p, '2026-08-31T10:00:00', { status: 'jugo' }))
    const e2 = mkEvent(J2)
    // los 4 que jugaron + p4 (0 jugados), todos lunes
    const signups = ['p0', 'p1', 'p2', 'p3', 'p4'].map((p, i) => mkSignup(e2.id, p, `2026-09-07T10:0${i}:00`))
    const { lineup } = lineupFor(e2, signups, [{ event: e1, signups: h1 }])
    expect(lineup.cupo).toContain('p4') // el que menos jugó entra
    expect(lineup.espera).toHaveLength(1) // uno de los que jugó queda afuera
  })

  it('bajarse tras confirmar penaliza las semanas siguientes, y decae', () => {
    // p0 confirmó y se bajó el mismo día del partido en J1
    const e1 = mkEvent(J1, { status: 'jugada' })
    const h1 = [
      mkSignup(e1.id, 'p0', '2026-08-31T10:00:00', { status: 'baja', cancelledAt: '2026-09-03T15:00:00' }),
      ...['p1', 'p2', 'p3', 'p4'].map((p) => mkSignup(e1.id, p, '2026-08-31T10:00:00', { status: 'jugo' })),
    ]
    // J2: p0 y p5 confirman lunes, ambos 0 jugados → decide la penalización
    const e2 = mkEvent(J2)
    const s2 = [mkSignup(e2.id, 'p0', '2026-09-07T10:00:00'), mkSignup(e2.id, 'p5', '2026-09-07T11:00:00')]
    const { scores } = lineupFor(e2, s2, [{ event: e1, signups: h1 }])
    expect(scores['p0'].cancelPenalty).toBeGreaterThan(0)
    expect(scores['p5'].cancelPenalty).toBe(0)

    // 6 semanas después (decay de 4 semanas) la penalización desapareció
    const eLate = mkEvent('2026-10-15')
    const sLate = [mkSignup(eLate.id, 'p0', '2026-10-12T10:00:00')]
    const { scores: late } = lineupFor(eLate, sLate, [{ event: e1, signups: h1 }])
    expect(late['p0'].cancelPenalty).toBe(0)
  })

  it('no-show pesa más que bajarse el mismo día', () => {
    const e1 = mkEvent(J1, { status: 'jugada' })
    const h1 = [
      mkSignup(e1.id, 'p0', '2026-08-31T10:00:00', { status: 'no_show' }),
      mkSignup(e1.id, 'p1', '2026-08-31T10:00:00', { status: 'baja', cancelledAt: '2026-09-03T15:00:00' }),
    ]
    const e2 = mkEvent(J2)
    const s2 = [mkSignup(e2.id, 'p0', '2026-09-07T10:00:00'), mkSignup(e2.id, 'p1', '2026-09-07T10:01:00')]
    const { scores } = lineupFor(e2, s2, [{ event: e1, signups: h1 }])
    expect(scores['p0'].cancelPenalty).toBeGreaterThan(scores['p1'].cancelPenalty)
  })

  it('desempate final por mejor ranking', () => {
    const e = mkEvent(J1)
    // 5 confirman el lunes, cero historia: decide el ranking (p7 > p6 > ... )
    const signups = ['p3', 'p4', 'p5', 'p6', 'p7'].map((p) => mkSignup(e.id, p, '2026-08-31T10:00:00'))
    const { lineup } = lineupFor(e, signups, [])
    expect(lineup.cupo.sort()).toEqual(['p4', 'p5', 'p6', 'p7'])
    expect(lineup.espera).toEqual(['p3']) // el peor ranking queda afuera
  })

  it('abonados antes que invitados, aunque el invitado confirme el lunes', () => {
    const e = mkEvent(J1)
    const signups = [
      mkSignup(e.id, 'invitado', '2026-08-31T08:00:00'),
      ...['p0', 'p1', 'p2', 'p3'].map((p) => mkSignup(e.id, p, '2026-09-02T10:00:00')), // ¡miércoles!
    ]
    const { lineup } = lineupFor(e, signups, [], { rankingPoints: { ...RANKING, invitado: 2000 } })
    expect(lineup.cupo.sort()).toEqual(['p0', 'p1', 'p2', 'p3'])
    expect(lineup.espera).toEqual(['invitado'])
  })

  it('calendario pre-armado manda (bootstrap)', () => {
    const e = mkEvent(J1, { preassigned: ['p6', 'p7', 'p0', 'p1'] })
    const signups = P8.map((p) => mkSignup(e.id, p, '2026-08-31T10:00:00'))
    const { lineup } = lineupFor(e, signups, [])
    expect(lineup.cupo).toEqual(['p6', 'p7', 'p0', 'p1'])
  })
})

describe('modo parejas fijas', () => {
  const PAIRS: Pair[] = [
    ['p0', 'p1'],
    ['p2', 'p3'],
    ['p4', 'p5'],
    ['p6', 'p7'],
  ]

  it('entran las 2 parejas completas que menos jugaron juntas en el mes', () => {
    // J1: jugaron p0+p1 y p2+p3
    const e1 = mkEvent(J1, { status: 'jugada' })
    const h1 = ['p0', 'p1', 'p2', 'p3'].map((p) => mkSignup(e1.id, p, '2026-08-31T10:00:00', { status: 'jugo' }))
    // J2: confirman TODOS el lunes
    const e2 = mkEvent(J2)
    const signups = P8.map((p, i) => mkSignup(e2.id, p, `2026-09-07T10:0${i}:00`))
    const { lineup } = lineupFor(e2, signups, [{ event: e1, signups: h1 }], { monthPairs: PAIRS })
    expect(lineup.cupo.sort()).toEqual(['p4', 'p5', 'p6', 'p7']) // las que no jugaron
    expect(lineup.pairsIn).toHaveLength(2)
  })

  it('pareja incompleta no entra como pareja; los sueltos llenan por prioridad individual', () => {
    const e = mkEvent(J1)
    // p0+p1 completa (lunes); de p2+p3 solo p2; p4 suelto de otra pareja
    const signups = [
      mkSignup(e.id, 'p0', '2026-08-31T10:00:00'),
      mkSignup(e.id, 'p1', '2026-08-31T10:01:00'),
      mkSignup(e.id, 'p2', '2026-08-31T10:02:00'),
      mkSignup(e.id, 'p4', '2026-08-31T10:03:00'),
    ]
    const { lineup } = lineupFor(e, signups, [], { monthPairs: PAIRS })
    expect(lineup.pairsIn).toEqual([['p0', 'p1']])
    expect(lineup.cupo).toHaveLength(4)
    expect(lineup.cupo.slice(0, 2)).toEqual(['p0', 'p1'])
    expect(lineup.cupo.slice(2).sort()).toEqual(['p2', 'p4']) // sueltos completan
  })

  it('la pareja con un miembro que confirmó martes va detrás de la pareja completa del lunes', () => {
    const e = mkEvent(J1)
    const signups = [
      mkSignup(e.id, 'p0', '2026-08-31T10:00:00'),
      mkSignup(e.id, 'p1', '2026-09-01T10:00:00'), // martes → la pareja hereda martes
      mkSignup(e.id, 'p2', '2026-08-31T10:00:00'),
      mkSignup(e.id, 'p3', '2026-08-31T10:01:00'),
      mkSignup(e.id, 'p4', '2026-08-31T10:02:00'),
      mkSignup(e.id, 'p5', '2026-08-31T10:03:00'),
    ]
    const { lineup } = lineupFor(e, signups, [], { monthPairs: PAIRS })
    expect(lineup.pairsIn.map((p) => p.join('+')).sort()).toEqual(['p2+p3', 'p4+p5'])
    expect(lineup.espera).toContain('p0')
  })
})

// ---------- cuenta corriente (modelo confirmado por el grupo: intacto) ----------

describe('cuenta corriente', () => {
  const SEPT = ['2026-09-03', '2026-09-10', '2026-09-17', '2026-09-24']
  const ABONADOS = P8
  const COST = 100000

  function mkMonth(month: string, memberIds = ABONADOS, cost = COST): AbonoMonth {
    return { id: nid(), month, cost, memberIds, pairs: [] }
  }

  it('los cargos de una noche suman exactamente el costo de la noche', () => {
    const events = SEPT.map((d) => mkEvent(d))
    const m = mkMonth('2026-09')
    const cost = nightCost(events[0], m, events)
    expect(cost).toBe(25000)
    const consumos = buildConsumos(events[0], ['p0', 'p1', 'p2', 'p3'], cost, '2026-09-03T23:00:00Z')
    const total = consumos.reduce((a, c) => a + c.amount, 0)
    expect(Math.abs(total + 25000)).toBeLessThan(0.05)
  })

  it('la regla del grupo: "quien jugó 2 paga 2" — el aporte del mes siguiente es exactamente lo consumido', () => {
    const events = SEPT.map((d) => mkEvent(d, { status: 'jugada' }))
    const m = mkMonth('2026-09')
    const ledger: LedgerEntry[] = []
    // todos aportan su cuota al inicio (100000/8 = 12500)
    for (const pid of ABONADOS) ledger.push(newPayment(pid, 12500, '2026-09', '2026-09-01', '2026-09-01T10:00:00Z'))
    // p0 juega 2 noches, p1 juega 1, p7 ninguna
    const nights = [
      ['p0', 'p1', 'p2', 'p3'],
      ['p0', 'p2', 'p4', 'p5'],
      ['p3', 'p4', 'p5', 'p6'],
      ['p2', 'p3', 'p6', 'g1'],
    ]
    events.forEach((e, i) => ledger.push(...buildConsumos(e, nights[i], nightCost(e, m, events), e.date + 'T23:00:00Z')))

    const bal = balances(ledger)
    const oct = mkMonth('2026-10', ABONADOS, 100000) // mismo costo
    const aportes = aporteSugerido(oct, bal)
    // quien jugó 2 paga 2 noches de su parte (2 × 6250), quien jugó 1 paga 1, quien jugó 0 paga 0
    expect(aportes['p0']).toBeCloseTo(2 * 6250, 1)
    expect(aportes['p1']).toBeCloseTo(1 * 6250, 1)
    expect(aportes['p7']).toBeCloseTo(0, 1)
  })

  it('el invitado paga su noche y queda a cuenta del pozo', () => {
    const events = SEPT.map((d) => mkEvent(d, { status: 'jugada' }))
    const m = mkMonth('2026-09')
    const ledger: LedgerEntry[] = [
      ...buildConsumos(events[0], ['p0', 'p1', 'p2', 'g1'], nightCost(events[0], m, events), 'x'),
      newPayment('g1', 6250, '2026-09', '2026-09-03', '2026-09-03T23:30:00Z'),
    ]
    expect(balances(ledger)['g1']).toBe(0)
    expect(poolStatus('2026-09', m, ledger).cobrado).toBe(6250)
  })

  it('el aporte sugerido nunca es negativo', () => {
    const m = mkMonth('2026-10', ['p0', 'p1'], 10000)
    const aportes = aporteSugerido(m, { p0: 999999, p1: 0 })
    expect(aportes['p0']).toBe(0)
    expect(aportes['p1']).toBe(5000)
  })

  it('las noches canceladas no cuentan para el costo por noche', () => {
    const events = SEPT.map((d, i) => mkEvent(d, { status: i === 3 ? 'cancelada' : 'abierta' }))
    expect(abonoNightsInMonth(events, '2026-09')).toBe(3)
    const m = mkMonth('2026-09')
    expect(nightCost(events[0], m, events)).toBeCloseTo(100000 / 3, 1)
  })
})
