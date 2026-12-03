import { describe, expect, it } from 'vitest'
import { availabilityOf } from './priority'
import {
  autoCloseDay,
  autoClosePlan,
  closesByItself,
  defaultMarks,
  isFreshSignup,
  leaveNote,
  leaveWaitlist,
  marksForMatch,
  matchesOfNight,
  matchToCorrect,
  nightPhase,
  nightRoster,
  pendingNights,
  playedFromMarks,
  removalsFromMarks,
  reopenSignups,
  REOPENED_NOTE,
  resignedSignup,
  resolveNightStatuses,
  rotatePairs,
  UNDO_WINDOW_MS,
  type NightMark,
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

  it('una noche que una persona reabrió no se vuelve a cerrar sola', () => {
    const e = ev({ notes: REOPENED_NOTE })
    const m = { id: 'm', date: '2026-10-15', teamA: ['a', 'b'], teamB: ['c', 'd'], sets: [], createdAt: '1' } as Match
    expect(autoClosePlan({ ...base, events: [e], signups: five(), matches: [], today: '2026-10-30' })).toEqual([])
    expect(autoClosePlan({ ...base, events: [e], signups: five(), matches: [m], today: '2026-10-30' })).toEqual([])
    expect(closesByItself(e, 4)).toBe(false)
  })

  it('un cierre que se cortó a la mitad (algunos ya en "jugó", la fecha abierta) se termina igual', () => {
    // el cierre escribe primero las inscripciones: a y b quedaron "jugó" y la app murió
    const half = five().map((s) => (s.playerId === 'a' || s.playerId === 'b' ? { ...s, status: 'jugo' as const } : s))
    const [plan] = autoClosePlan({ ...base, events: [ev()], signups: half, matches: [], today: '2026-10-19' })
    expect(plan.marks).toEqual({ a: 'jugo', b: 'jugo', c: 'jugo', d: 'jugo', e: 'afuera' })
    // solo falta escribir a los que no llegaron
    const changes = resolveNightStatuses('ev1', half, plan.marks, '2026-10-15T23:00:00Z', '2026-10-15')
    expect(changes.map((s) => s.playerId).sort()).toEqual(['c', 'd'])
  })
})

describe('quiénes ocupan los lugares y sus parejas', () => {
  it('abierta: los de adentro; cerrada: los que jugaron (incluye al invitado sumado al cerrar)', () => {
    const signups = [su('a', 'jugo'), su('b', 'jugo'), su('c', 'jugo'), su('guest', 'jugo'), su('e', 'anotado')]
    expect(nightRoster(ev(), signups, ['a', 'b', 'c'])).toEqual(['a', 'b', 'c'])
    expect(nightRoster(ev({ status: 'jugada' }), signups, [])).toEqual(['a', 'b', 'c', 'guest'])
  })

  it('"Cambiar parejas" pasa por las 3 formas y vuelve a la primera', () => {
    const key = ([a1, a2, b1, b2]: readonly string[]) => [[a1, a2].sort().join('+'), [b1, b2].sort().join('+')].sort().join(' vs ')
    const s0 = ['a', 'b', 'c', 'd'] as const
    const s1 = rotatePairs(s0)
    const s2 = rotatePairs(s1)
    const s3 = rotatePairs(s2)
    expect(new Set([key(s0), key(s1), key(s2)]).size).toBe(3)
    expect(s3).toEqual(s0)
    // un lugar vacío rota como cualquier otro
    expect(rotatePairs(['a', null, 'c', 'd'])).toEqual(['a', 'c', 'd', null])
  })
})

describe('deshacer', () => {
  it('"Me anoto" por error: dentro de los 15 minutos la baja es gratis', () => {
    const t0 = Date.parse('2026-10-15T20:00:00Z')
    const mine = su('a', 'anotado', { createdAt: '2026-10-15T20:00:00Z' })
    expect(isFreshSignup(mine, t0 + 60_000)).toBe(true)
    expect(isFreshSignup(mine, t0 + UNDO_WINDOW_MS - 1)).toBe(true)
    expect(isFreshSignup(mine, t0 + UNDO_WINDOW_MS)).toBe(false)
    // anotado el lunes y se baja el jueves: es una baja de verdad
    expect(isFreshSignup(su('a', 'anotado'), t0)).toBe(false)
    // solo vale para una inscripción vigente
    expect(isFreshSignup({ ...mine, status: 'jugo' }, t0 + 60_000)).toBe(false)
  })

  it('volver a anotarse enseguida es deshacer la baja: recupera su lugar y no queda rastro', () => {
    const baja = su('a', 'baja', { cancelledAt: '2026-10-15T22:00:00Z' })
    const back = resignedSignup(baja, '2026-10-15T22:05:00Z')
    expect(back).toEqual({ ...baja, status: 'anotado', cancelledAt: undefined })
  })

  it('REGRESIÓN: bajarse el jueves, volver a anotarse y bajarse a los 5 minutos no borra el −2', () => {
    // anotado el lunes, se baja el jueves 19:00 (AR): −2
    const baja = su('a', 'baja', { cancelledAt: '2026-10-15T22:00:00Z' })
    // 19:20 se vuelve a anotar (o lo agrega otro): al final de la fila, con la marca de la baja
    const back = resignedSignup(baja, '2026-10-15T22:20:00Z')
    expect(back.status).toBe('anotado')
    expect(back.createdAt).toBe('2026-10-15T22:20:00Z')
    expect(back.cancelledAt).toBe('2026-10-15T22:00:00Z')
    // 19:25 "No puedo ir": NO es un "Me anoto" por error (antes se borraba la fila, y con ella la baja)
    expect(isFreshSignup(back, Date.parse('2026-10-15T22:25:00Z'))).toBe(false)
    // …así que queda como baja del mismo día, y penaliza
    const again: Signup = { ...back, status: 'baja', cancelledAt: '2026-10-15T22:25:00Z' }
    const others = [su('b', 'jugo'), su('c', 'jugo'), su('d', 'jugo'), su('e', 'jugo')]
    expect(availabilityOf('a', [{ event: ev({ status: 'jugada' }), signups: [again, ...others] }]).penalty).toBe(2)
  })

  it('la marca de quien volvió no se toma como hora de baja al cerrar', () => {
    const back = su('a', 'anotado', { createdAt: '2026-10-15T22:20:00Z', cancelledAt: '2026-10-13T10:00:00Z' })
    const [closed] = resolveNightStatuses('ev1', [back], { a: 'baja' }, '2026-10-16T10:00:00Z')
    expect(closed.cancelledAt).toBe('2026-10-16T10:00:00Z')
    // una cesión marcada "Se bajó" conserva su hora, como antes
    const ceded = su('b', 'cedio', { cancelledAt: '2026-10-14T11:00:00Z' })
    expect(resolveNightStatuses('ev1', [ceded], { b: 'baja' }, '2026-10-16T10:00:00Z')[0].cancelledAt).toBe('2026-10-14T11:00:00Z')
  })

  it('reabrir: los que jugaron o faltaron vuelven a la lista con su hora; bajas y cesiones quedan', () => {
    const signups = [
      su('a', 'jugo', { createdAt: '2026-10-12T10:00:00Z' }),
      su('b', 'no_show', { createdAt: '2026-10-12T10:01:00Z' }),
      su('c', 'anotado'),
      su('d', 'baja', { cancelledAt: '2026-10-14T10:00:00Z' }),
      su('e', 'cedio', { cancelledAt: '2026-10-14T11:00:00Z' }),
    ]
    const back = reopenSignups(signups)
    expect(back.map((s) => `${s.playerId}:${s.status}:${s.createdAt}`)).toEqual([
      'a:anotado:2026-10-12T10:00:00Z',
      'b:anotado:2026-10-12T10:01:00Z',
    ])
    expect(back.every((s) => s.cancelledAt === undefined)).toBe(true)
  })

  it('cerrar con la lista y deshacer deja la lista exactamente como estaba', () => {
    const before = [
      su('a', 'anotado'),
      su('b', 'anotado'),
      su('c', 'anotado'),
      su('d', 'anotado'),
      su('e', 'anotado'), // en espera
      su('f', 'baja', { cancelledAt: '2026-10-13T10:00:00Z' }),
    ]
    const marks = defaultMarks(ev(), before, ['a', 'b', 'c', 'd'])
    const closing = resolveNightStatuses('ev1', before, marks, '2026-10-16T10:00:00Z', '2026-10-15')
    const closed = before.map((s) => closing.find((c) => c.id === s.id) ?? s)
    expect(closed.filter((s) => s.status === 'jugo')).toHaveLength(4)
    const undo = reopenSignups(closed)
    const after = closed.map((s) => undo.find((c) => c.id === s.id) ?? s)
    expect(after).toEqual(before)
  })
})

describe('guardar el resultado de una noche de una cancha', () => {
  const mk = (id: string, date: string, players: string[], eventId?: string) =>
    ({ id, date, teamA: [players[0], players[1]], teamB: [players[2], players[3]], sets: [], createdAt: id, eventId }) as Match
  const four = ['a', 'b', 'c', 'd']

  it('corrige el partido de la noche en vez de sumar otro', () => {
    const linked = mk('m1', '2026-10-15', ['a', 'b', 'c', 'x'], 'ev1')
    expect(matchToCorrect(ev(), [linked], four)?.id).toBe('m1')
    expect(matchToCorrect(ev(), [], four)).toBeUndefined()
  })

  it('adopta el mismo partido cargado desde Ranking pasada la medianoche (suelto, del día siguiente)', () => {
    const friday = mk('m2', '2026-10-16', ['c', 'a', 'd', 'b'])
    expect(matchToCorrect(ev(), [friday], four)?.id).toBe('m2')
  })

  it('no adopta partidos de otra gente, de otra noche o de dos días después', () => {
    expect(matchToCorrect(ev(), [mk('m3', '2026-10-16', ['a', 'b', 'c', 'x'])], four)).toBeUndefined()
    expect(matchToCorrect(ev(), [mk('m4', '2026-10-16', four, 'otra')], four)).toBeUndefined()
    expect(matchToCorrect(ev(), [mk('m5', '2026-10-17', four)], four)).toBeUndefined()
    expect(matchToCorrect(ev(), [mk('m6', '2026-10-16', four)], ['a', 'a', 'b', 'c'])).toBeUndefined()
  })

  it('dos teléfonos cierran con gente distinta: jugaron los 4 del partido, no la unión', () => {
    // el otro teléfono cerró con d "faltó" y el invitado g "jugó"; este panel no sabía de g
    const signups = [su('a', 'jugo'), su('b', 'jugo'), su('c', 'jugo'), su('d', 'no_show'), su('g', 'jugo'), su('e', 'anotado')]
    const stale: Record<string, NightMark> = { a: 'jugo', b: 'jugo', c: 'jugo', d: 'jugo' }
    const marks = marksForMatch(signups, stale, four)
    expect(marks).toEqual({ a: 'jugo', b: 'jugo', c: 'jugo', d: 'jugo', g: 'afuera' })
    const changes = resolveNightStatuses('ev1', signups, marks, '2026-10-16T10:00:00Z')
    const after = signups.map((s) => changes.find((c) => c.id === s.id) ?? s)
    expect(after.filter((s) => s.status === 'jugo').map((s) => s.playerId)).toEqual(four)
  })

  it('no pisa lo que el panel sí marcó ni toca a los del partido', () => {
    const signups = [su('a', 'jugo'), su('b', 'jugo'), su('c', 'jugo'), su('d', 'jugo'), su('g', 'jugo')]
    const marks: Record<string, NightMark> = { a: 'jugo', b: 'jugo', c: 'jugo', d: 'jugo', g: 'cedio' }
    expect(marksForMatch(signups, marks, four)).toEqual(marks)
  })
})

describe('partido extra sin anotados', () => {
  it('uno pasado sigue pendiente (si no, nadie puede decir "no se jugó" y el turno queda usado)', () => {
    const extra = ev({ id: 'x', kind: 'adhoc', date: '2026-10-10', recovers: 'ev0' })
    const loose = ev({ id: 'l', kind: 'adhoc', date: '2026-10-10' }) // un adhoc cualquiera no es del jueves
    expect(pendingNights([extra, loose], [], [], '2026-10-13').map((e) => e.id)).toEqual(['x'])
  })
})

// ============================================================
// Caso real del 3/12/2026 (jueves). Se anotaron el lunes Guido, Fran, Edu,
// Sebolla, Pela e Ian. Ian cedió su lugar y después volvió a anotarse "por si
// alguien se bajaba"; Guido estaba en la espera y salió; Fran se bajó el
// miércoles (no podía ir) y entró Sasa. Reglas: Ian y Guido quedaron afuera
// (+2); Fran se bajó con reemplazo antes del día (ni suma ni resta).
// ============================================================
describe('salir de la espera y corregir la razón de una baja (3/12/2026)', () => {
  const day = '2026-12-03'
  const night = ev({ id: 'ev-dic', date: day })
  const lunes = '2026-11-30T13:00:00Z' // 10 h en Argentina
  const martes = '2026-12-01T15:00:00Z'
  const miercoles = '2026-12-02T15:00:00Z'
  const jueves = '2026-12-03T15:00:00Z'
  const s = (playerId: string, status: Signup['status'], over: Partial<Signup> = {}) =>
    su(playerId, status, { eventId: 'ev-dic', createdAt: lunes, ...over })
  // cómo queda la prioridad de alguien después de esa noche (jugaron 4)
  const scoreAfter = (row: Signup, pid = row.playerId) =>
    availabilityOf(pid, [
      {
        event: { ...night, status: 'jugada' },
        signups: [row, s('edu', 'jugo'), s('sebolla', 'jugo'), s('pela', 'jugo'), s('sasa', 'jugo', { createdAt: martes })],
      },
    ]).score

  it('Guido: anotado el lunes, sale de la espera → cuenta como afuera (+2)', () => {
    const kept = leaveWaitlist(s('guido', 'anotado'), night, miercoles)
    expect(kept?.status).toBe('cedio')
    expect(scoreAfter(kept!)).toBe(2)
  })

  it('anotado el martes, sale de la espera → se borra (0): anotarse tarde y salir no suma', () => {
    expect(leaveWaitlist(s('x', 'anotado', { createdAt: martes }), night, miercoles)).toBeNull()
  })

  it('un "Me anoto" por error del lunes, deshecho a los minutos → se borra', () => {
    expect(leaveWaitlist(s('x', 'anotado'), night, '2026-11-30T13:05:00Z')).toBeNull()
  })

  it('Ian: cedió, volvió a anotarse y sale de la espera → sigue siendo cedió (+2)', () => {
    const cedio = s('ian', 'cedio', { cancelledAt: martes })
    const back = resignedSignup(cedio, '2026-12-01T20:00:00Z')
    expect(back.status).toBe('anotado')
    const kept = leaveWaitlist(back, night, miercoles)
    expect(kept).toMatchObject({ status: 'cedio', cancelledAt: martes })
    expect(scoreAfter(kept!)).toBe(2)
  })

  it('bajarse el jueves, volver y salir de la espera no borra el −2', () => {
    const baja = s('x', 'baja', { cancelledAt: jueves })
    const back = resignedSignup(baja, '2026-12-03T16:00:00Z')
    const kept = leaveWaitlist(back, night, '2026-12-03T17:00:00Z')
    expect(kept).toMatchObject({ status: 'baja', cancelledAt: jueves })
    expect(scoreAfter(kept!)).toBe(-2)
  })

  it('ceder el mismo jueves, volver y salir de la espera sigue siendo cedió (+2), no una baja', () => {
    const cedio = s('x', 'cedio', { cancelledAt: jueves })
    const back = resignedSignup(cedio, '2026-12-03T16:00:00Z', day)
    const kept = leaveWaitlist(back, night, '2026-12-03T17:00:00Z')
    expect(kept?.status).toBe('cedio')
    expect(scoreAfter(kept!)).toBe(2)
    expect(leaveNote(back, night, 'te', '2026-12-03T17:00:00Z')).toBe('Te suma 2 de prioridad, como quedar afuera')
  })

  it('salir de la espera el jueves, volver y salir otra vez sigue sumando +2', () => {
    const first = leaveWaitlist(s('guido', 'anotado'), night, jueves)!
    const back = resignedSignup(first, '2026-12-03T16:00:00Z', day)
    const again = leaveWaitlist(back, night, '2026-12-03T17:00:00Z')
    expect(again?.status).toBe('cedio')
    expect(scoreAfter(again!)).toBe(2)
  })

  it('arrepentirse de ceder a los minutos (deshacer) no deja marca', () => {
    const cedio = s('x', 'cedio', { cancelledAt: jueves })
    expect(resignedSignup(cedio, '2026-12-03T15:05:00Z', day)).toMatchObject({ status: 'anotado', cancelledAt: undefined })
  })

  it('solo se sale de la espera estando anotado', () => {
    expect(leaveWaitlist(s('x', 'jugo'), night, miercoles)).toBeNull()
  })

  it('Fran: tocó "ceder" pero no podía ir → al cerrar se corrige a "Se bajó" con su hora (0)', () => {
    const fran = s('fran', 'cedio', { cancelledAt: miercoles })
    expect(scoreAfter(fran)).toBe(2) // lo que le daba antes de corregir
    const [fixed] = resolveNightStatuses('ev-dic', [fran], { fran: 'baja' }, '2026-12-03T23:00:00Z', day)
    expect(fixed).toMatchObject({ status: 'baja', cancelledAt: miercoles })
    expect(scoreAfter(fixed)).toBe(0)
  })

  it('un cedió viejo sin hora que pasa a "Se bajó" se toma como avisado el día anterior (no el jueves)', () => {
    const old = s('x', 'cedio')
    const [fixed] = resolveNightStatuses('ev-dic', [old], { x: 'baja' }, '2026-12-03T23:00:00Z', day)
    expect(fixed.cancelledAt).toBe('2026-12-02T15:00:00Z')
    expect(scoreAfter(fixed)).toBe(0)
  })

  it('al cerrar se puede marcar "Afuera" a alguien sin inscripción (salió antes de esta regla): +2', () => {
    const rows = resolveNightStatuses('ev-dic', [], { guido: 'afuera', nadie: 'nada' }, '2026-12-03T23:00:00Z', day)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ playerId: 'guido', status: 'anotado', eventId: 'ev-dic' })
    expect(scoreAfter(rows[0])).toBe(2)
  })

  it('el panel dice qué le cambia salir', () => {
    expect(leaveNote(s('guido', 'anotado'), night, 'te', miercoles)).toBe('Te suma 2 de prioridad, como quedar afuera')
    expect(leaveNote(s('x', 'anotado', { createdAt: martes }), night, 'le', miercoles)).toBe('No le cambia nada')
    const back = resignedSignup(s('x', 'baja', { cancelledAt: jueves }), '2026-12-03T16:00:00Z')
    expect(leaveNote(back, night, 'te', '2026-12-03T17:00:00Z')).toBe('Sigue contando tu baja de hoy')
  })
})
