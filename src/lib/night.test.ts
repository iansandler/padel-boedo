import { describe, expect, it } from 'vitest'
import { availabilityOf } from './priority'
import {
  autoCloseDay,
  autoClosePlan,
  closesByItself,
  defaultMarks,
  matchesOfNight,
  nightPhase,
  pendingNights,
  playedFromMarks,
  removalsFromMarks,
  resolveNightStatuses,
} from './night'
import type { Match, PadelEvent, Signup } from './types'

let seq = 0
const nid = () => `n-${seq++}`

function ev(over: Partial<PadelEvent> = {}): PadelEvent {
  return {
    id: 'ev1',
    date: '2026-10-15',
    kind: 'abono',
    cupos: 4,
    status: 'abierta',
    preassigned: [],
    pairs: [],
    createdAt: '2026-10-01T00:00:00Z',
    ...over,
  }
}

function su(playerId: string, status: Signup['status'], over: Partial<Signup> = {}): Signup {
  return { id: nid(), eventId: 'ev1', playerId, status, createdAt: '2026-10-12T10:00:00Z', ...over }
}

describe('cerrar la noche: marcas explícitas', () => {
  it('primer cierre: el cupo jugó, la espera quedó afuera, la baja sigue baja', () => {
    const signups = [
      su('a', 'anotado'),
      su('b', 'anotado'),
      su('c', 'anotado'),
      su('d', 'anotado'),
      su('e', 'anotado'),
      su('f', 'baja', { cancelledAt: '2026-10-13T10:00:00Z' }),
    ]
    const marks = defaultMarks(ev(), signups, ['a', 'b', 'c', 'd'])
    expect(marks).toEqual({ a: 'jugo', b: 'jugo', c: 'jugo', d: 'jugo', e: 'afuera', f: 'baja' })
    const changes = resolveNightStatuses('ev1', signups, marks, '2026-10-15T23:00:00Z')
    expect(changes.map((s) => `${s.playerId}:${s.status}`).sort()).toEqual(['a:jugo', 'b:jugo', 'c:jugo', 'd:jugo'])
  })

  it('REGRESIÓN: corregir una noche jugada sin tocar nada no cambia ningún estado', () => {
    // antes: la espera (e) pasaba a "faltó" y el no-show real (g) volvía a "anotado"
    const played = ev({ status: 'jugada' })
    const signups = [
      su('a', 'jugo'),
      su('b', 'jugo'),
      su('c', 'jugo'),
      su('e', 'anotado'),
      su('g', 'no_show'),
      su('h', 'cedio'),
    ]
    const marks = defaultMarks(played, signups, [])
    expect(marks).toEqual({ a: 'jugo', b: 'jugo', c: 'jugo', e: 'afuera', g: 'no_show', h: 'cedio' })
    expect(resolveNightStatuses('ev1', signups, marks, '2026-10-16T10:00:00Z')).toEqual([])
  })

  it('ceder y faltar se registran; afuera limpia una baja', () => {
    const signups = [su('a', 'anotado'), su('b', 'anotado'), su('c', 'baja', { cancelledAt: '2026-10-14T10:00:00Z' })]
    const changes = resolveNightStatuses('ev1', signups, { a: 'cedio', b: 'no_show', c: 'afuera' }, 'x')
    const by = Object.fromEntries(changes.map((s) => [s.playerId, s]))
    expect(by.a.status).toBe('cedio')
    expect(by.b.status).toBe('no_show')
    expect(by.c.status).toBe('anotado')
    expect(by.c.cancelledAt).toBeUndefined()
  })

  it('quien jugó sin anotarse (invitado) se agrega como jugó', () => {
    const signups = [su('a', 'anotado')]
    const changes = resolveNightStatuses('ev1', signups, { a: 'jugo', guest: 'jugo' }, '2026-10-15T23:00:00Z')
    expect(changes.find((s) => s.playerId === 'guest')?.status).toBe('jugo')
    expect(playedFromMarks({ a: 'jugo', guest: 'jugo', z: 'afuera' }).sort()).toEqual(['a', 'guest'])
  })
})

describe('estado de cada fecha', () => {
  const today = '2026-10-13' // martes
  it('fases según el día y el estado', () => {
    expect(nightPhase(ev({ date: '2026-10-22' }), [], today)).toBe('proxima') // abre el lun 19
    expect(nightPhase(ev({ date: '2026-10-15' }), [], today)).toBe('abierta')
    expect(nightPhase(ev({ date: '2026-10-13' }), [], today)).toBe('hoy')
    expect(nightPhase(ev({ date: '2026-10-08' }), [], today)).toBe('por_cargar')
    expect(nightPhase(ev({ date: '2026-10-08', status: 'jugada' }), [], today)).toBe('jugada')
    expect(nightPhase(ev({ date: '2026-10-08', status: 'cancelada' }), [], today)).toBe('suspendida')
  })

  it('una fecha pasada a otro día usa el día nuevo', () => {
    expect(nightPhase(ev({ date: '2026-10-08', playDate: '2026-10-14' }), [], today)).toBe('abierta')
  })

  it('las noches pasadas sin cerrar quedan pendientes hasta resolverse (aunque sean viejas)', () => {
    const recent = ev({ id: 'r', date: '2026-10-08' })
    const old = ev({ id: 'o', date: '2026-09-10' })
    const closed = ev({ id: 'c', date: '2026-10-01', status: 'jugada' })
    const signups = [su('a', 'anotado', { eventId: 'r' })]
    expect(pendingNights([recent, old, closed], signups, [], today).map((e) => e.id)).toEqual(['o', 'r'])
  })

  it('"No estaba" borra la inscripción y no la cambia', () => {
    const signups = [su('a', 'jugo'), su('b', 'anotado')]
    expect(resolveNightStatuses('ev1', signups, { a: 'jugo', b: 'nada' }, 'x')).toEqual([])
    expect(removalsFromMarks(signups, { a: 'jugo', b: 'nada' })).toEqual([signups[1].id])
  })

  it('los partidos de una fecha: vinculados o del mismo día', () => {
    const e = ev({ id: 'x', date: '2026-10-08' })
    const linked = { id: 'm1', date: '2026-10-09', teamA: ['a', 'b'], teamB: ['c', 'd'], sets: [], createdAt: '1', eventId: 'x' } as Match
    const sameDay = { id: 'm2', date: '2026-10-08', teamA: ['a', 'b'], teamB: ['c', 'd'], sets: [], createdAt: '2' } as Match
    const other = { id: 'm3', date: '2026-10-08', teamA: ['a', 'b'], teamB: ['c', 'd'], sets: [], createdAt: '3', eventId: 'y' } as Match
    expect(matchesOfNight(e, [linked, sameDay, other]).map((m) => m.id)).toEqual(['m1', 'm2'])
  })
})

describe('"Avisó" por WhatsApp al cerrar', () => {
  it('avisó antes: baja del día anterior; con reemplazo no penaliza', () => {
    const signups = [su('a', 'anotado'), su('b', 'anotado'), su('c', 'anotado'), su('d', 'anotado'), su('e', 'anotado')]
    const marks = { a: 'aviso_antes', b: 'jugo', c: 'jugo', d: 'jugo', e: 'jugo' } as const
    const changes = resolveNightStatuses('ev1', signups, marks, '2026-10-16T10:00:00Z', '2026-10-15')
    const a = changes.find((s) => s.playerId === 'a')!
    expect(a.status).toBe('baja')
    expect(a.cancelledAt).toBe('2026-10-14T15:00:00Z')
    const after = signups.map((s) => changes.find((c) => c.id === s.id) ?? s)
    const played = ev({ status: 'jugada' })
    expect(availabilityOf('a', [{ event: played, signups: after }]).penalty).toBe(0)
  })

  it('avisó el mismo día: −2 aunque haya reemplazo', () => {
    const signups = [su('a', 'anotado'), su('b', 'anotado'), su('c', 'anotado'), su('d', 'anotado'), su('e', 'anotado')]
    const marks = { a: 'aviso_dia', b: 'jugo', c: 'jugo', d: 'jugo', e: 'jugo' } as const
    const changes = resolveNightStatuses('ev1', signups, marks, '2026-10-16T10:00:00Z', '2026-10-15')
    const after = signups.map((s) => changes.find((c) => c.id === s.id) ?? s)
    expect(after[0].cancelledAt).toBe('2026-10-15T15:00:00Z')
    expect(availabilityOf('a', [{ event: ev({ status: 'jugada' }), signups: after }]).penalty).toBe(2)
  })
})

describe('cierre automático', () => {
  const base = { abonoMonths: [], rankingPoints: {} as Record<string, number> }
  const five = () => [
    su('a', 'anotado', { createdAt: '2026-10-12T10:00:00Z' }),
    su('b', 'anotado', { createdAt: '2026-10-12T10:01:00Z' }),
    su('c', 'anotado', { createdAt: '2026-10-12T10:02:00Z' }),
    su('d', 'anotado', { createdAt: '2026-10-12T10:03:00Z' }),
    su('e', 'anotado', { createdAt: '2026-10-13T10:00:00Z' }), // martes: queda en espera
  ]

  it('sin partido: recién el lunes siguiente, la lista jugó y la espera quedó afuera', () => {
    const e = ev()
    expect(autoCloseDay(e)).toBe('2026-10-19')
    const input = { ...base, events: [e], signups: five(), matches: [] }
    expect(autoClosePlan({ ...input, today: '2026-10-18' })).toEqual([])
    const [plan] = autoClosePlan({ ...input, today: '2026-10-19' })
    expect(plan.reason).toBe('lunes')
    expect(plan.marks).toEqual({ a: 'jugo', b: 'jugo', c: 'jugo', d: 'jugo', e: 'afuera' })
  })

  it('con partido: apenas pasa el día, y suma al invitado que jugó', () => {
    const e = ev()
    const signups = five().slice(0, 3) // a, b, c anotados; jugó un invitado
    const m = { id: 'm', date: '2026-10-15', teamA: ['a', 'b'], teamB: ['c', 'guest'], sets: [], createdAt: '1' } as Match
    const [plan] = autoClosePlan({ ...base, events: [e], signups, matches: [m], today: '2026-10-16' })
    expect(plan.reason).toBe('partido')
    expect(plan.marks).toEqual({ a: 'jugo', b: 'jugo', c: 'jugo', guest: 'jugo' })
  })

  it('no adivina: alguien de la lista no está en el partido → queda para una persona', () => {
    const m = { id: 'm', date: '2026-10-15', teamA: ['a', 'b'], teamB: ['c', 'x'], sets: [], createdAt: '1' } as Match
    expect(autoClosePlan({ ...base, events: [ev()], signups: five(), matches: [m], today: '2026-10-30' })).toEqual([])
  })

  it('no adivina: lista incompleta y sin partido', () => {
    expect(autoClosePlan({ ...base, events: [ev()], signups: five().slice(0, 3), matches: [], today: '2026-10-30' })).toEqual([])
    expect(closesByItself(ev(), 3)).toBe(false)
    expect(closesByItself(ev(), 4)).toBe(true)
  })

  it('noche vieja con el resultado cargado: el partido manda (jugaron los 4, el resto afuera)', () => {
    const old = ev({ id: 'old', date: '2026-09-24' })
    const signups = [
      su('a', 'anotado', { eventId: 'old' }),
      su('b', 'anotado', { eventId: 'old' }),
      su('c', 'anotado', { eventId: 'old' }),
      su('d', 'anotado', { eventId: 'old' }),
      su('e', 'anotado', { eventId: 'old' }), // quedó afuera
      su('f', 'baja', { eventId: 'old', cancelledAt: '2026-09-22T10:00:00Z' }),
    ]
    // jugó un invitado en lugar de "d" (que no figura en el partido)
    const m = { id: 'm', date: '2026-09-24', teamA: ['a', 'b'], teamB: ['c', 'g'], sets: [], createdAt: '1' } as Match
    const [plan] = autoClosePlan({ ...base, events: [old], signups, matches: [m], today: '2026-10-13' })
    expect(plan.reason).toBe('partido')
    expect(plan.marks).toEqual({ a: 'jugo', b: 'jugo', c: 'jugo', g: 'jugo', d: 'afuera', e: 'afuera', f: 'baja' })
  })

  it('no toca noches viejas sin resultado, ni las cerradas o suspendidas', () => {
    const old = ev({ id: 'old', date: '2026-10-08' })
    const done = ev({ id: 'done', status: 'jugada' })
    const rain = ev({ id: 'rain', date: '2026-10-22', status: 'cancelada' })
    const signups = five().map((s) => ({ ...s, eventId: 'old' }))
    expect(autoClosePlan({ ...base, events: [old, done, rain], signups, matches: [], today: '2026-11-30' })).toEqual([])
    expect(closesByItself(old, 4)).toBe(false)
  })

  it('en orden: la noche siguiente ya ve a la anterior como jugada (el que quedó afuera entra)', () => {
    const n1 = ev({ id: 'n1', date: '2026-10-15' })
    const n2 = ev({ id: 'n2', date: '2026-10-22' })
    const signups = [
      ...five().map((s) => ({ ...s, eventId: 'n1' })),
      // el 22 se anotan los 5 el mismo lunes: e quedó afuera el 15 → +2, entra
      ...['a', 'b', 'c', 'd', 'e'].map((p, i) =>
        su(p, 'anotado', { eventId: 'n2', createdAt: `2026-10-19T10:0${i}:00Z` }),
      ),
    ]
    const plan = autoClosePlan({ ...base, events: [n1, n2], signups, matches: [], today: '2026-10-26' })
    expect(plan.map((p) => p.event.id)).toEqual(['n1', 'n2'])
    expect(plan[1].marks.e).toBe('jugo')
  })
})
