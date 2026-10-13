import { describe, expect, it } from 'vitest'
import {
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
