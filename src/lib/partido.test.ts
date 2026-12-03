import { describe, expect, it } from 'vitest'
import { duplicateMatch, nightOfMatch, samePairs } from './partido'
import type { Match, PadelEvent } from './types'

const mkMatch = (id: string, date: string, players: string[], eventId?: string): Match => ({
  id,
  date,
  teamA: [players[0], players[1]],
  teamB: [players[2], players[3]],
  sets: [
    { a: 6, b: 3 },
    { a: 6, b: 4 },
  ],
  createdAt: `${date}T23:00:00Z`,
  eventId,
})

const mkEvent = (id: string, date: string, extra: Partial<PadelEvent> = {}): PadelEvent => ({
  id,
  date,
  kind: 'abono',
  cupos: 4,
  status: 'jugada',
  preassigned: [],
  pairs: [],
  createdAt: `${date}T00:00:00Z`,
  ...extra,
})

describe('duplicateMatch', () => {
  const loaded = mkMatch('m1', '2026-11-12', ['ian', 'edu', 'pela', 'sebo'])

  it('mismo día y mismos 4, aunque las parejas estén armadas distinto', () => {
    expect(duplicateMatch([loaded], '2026-11-12', ['pela', 'ian', 'sebo', 'edu'])?.id).toBe('m1')
  })

  it('otro día o un jugador distinto no es duplicado', () => {
    expect(duplicateMatch([loaded], '2026-11-13', ['ian', 'edu', 'pela', 'sebo'])).toBeUndefined()
    expect(duplicateMatch([loaded], '2026-11-12', ['ian', 'edu', 'pela', 'fran'])).toBeUndefined()
  })

  it('con menos de 4 elegidos (o uno repetido) todavía no hay nada que comparar', () => {
    expect(duplicateMatch([loaded], '2026-11-12', ['ian', 'edu', 'pela'])).toBeUndefined()
    expect(duplicateMatch([loaded], '2026-11-12', ['ian', 'ian', 'pela', 'sebo'])).toBeUndefined()
  })

  it('al editar, el propio partido no cuenta', () => {
    expect(duplicateMatch([loaded], '2026-11-12', ['ian', 'edu', 'pela', 'sebo'], 'm1')).toBeUndefined()
  })
})

describe('samePairs', () => {
  const loaded = mkMatch('m1', '2026-11-12', ['ian', 'edu', 'pela', 'sebo'])

  it('las mismas parejas aunque cambie el lado o el orden dentro de la pareja', () => {
    expect(samePairs(loaded, ['ian', 'edu'], ['pela', 'sebo'])).toBe(true)
    expect(samePairs(loaded, ['sebo', 'pela'], ['edu', 'ian'])).toBe(true)
  })

  it('los mismos 4 con otros compañeros es otro partido (un segundo partido rotando)', () => {
    expect(samePairs(loaded, ['ian', 'pela'], ['edu', 'sebo'])).toBe(false)
    expect(samePairs(loaded, ['ian', 'sebo'], ['pela', 'edu'])).toBe(false)
  })
})

describe('nightOfMatch', () => {
  const four = ['ian', 'edu', 'pela', 'sebo']

  it('el partido vinculado a una noche: esa noche, se haya cerrado o no', () => {
    const open = mkEvent('e1', '2026-11-12', { status: 'abierta' })
    expect(nightOfMatch(mkMatch('m', '2026-11-12', four, 'e1'), [open])?.id).toBe('e1')
    expect(nightOfMatch(mkMatch('m', '2026-11-12', four, 'e1'), [mkEvent('e1', '2026-11-12')])?.id).toBe('e1')
  })

  it('vale el vínculo aunque la noche se haya jugado otro día', () => {
    const moved = mkEvent('e1', '2026-11-12', { playDate: '2026-11-14' })
    expect(nightOfMatch(mkMatch('m', '2026-11-14', four, 'e1'), [moved])?.id).toBe('e1')
  })

  it('una fecha suspendida (o que ya no existe) no manda sobre el partido', () => {
    const off = mkEvent('e1', '2026-11-12', { status: 'cancelada' })
    expect(nightOfMatch(mkMatch('m', '2026-11-12', four, 'e1'), [off])).toBeUndefined()
    expect(nightOfMatch(mkMatch('m', '2026-11-12', four, 'borrada'), [off])).toBeUndefined()
  })

  it('partido viejo sin vínculo: la fecha jugada de ese día', () => {
    const events = [mkEvent('e1', '2026-09-10'), mkEvent('e2', '2026-09-17')]
    expect(nightOfMatch(mkMatch('m', '2026-09-10', four), events)?.id).toBe('e1')
  })

  it('partido suelto (un sábado, o un jueves que no se cerró como jugado): ninguna', () => {
    const events = [
      mkEvent('e1', '2026-11-05'),
      mkEvent('e2', '2026-10-22', { status: 'cancelada' }),
      mkEvent('e3', '2026-11-19', { status: 'abierta' }),
      mkEvent('x', '2026-11-07', { kind: 'adhoc' }), // un evento suelto que no es noche del abono
    ]
    expect(nightOfMatch(mkMatch('m', '2026-11-07', four), events)).toBeUndefined()
    expect(nightOfMatch(mkMatch('m', '2026-10-22', four), events)).toBeUndefined()
    expect(nightOfMatch(mkMatch('m', '2026-11-19', four), events)).toBeUndefined()
  })

  it('un partido extra que usa el turno a favor también es una noche', () => {
    const extra = mkEvent('r', '2026-10-24', { kind: 'adhoc', recovers: 'e9' })
    expect(nightOfMatch(mkMatch('m', '2026-10-24', four), [extra])?.id).toBe('r')
  })
})
