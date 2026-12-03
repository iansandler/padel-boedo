import { describe, expect, it } from 'vitest'
import { computeBadges, matchDayRuns, presentRuns } from './badges'
import { computeAll } from './ratings'
import type { Match, PadelEvent, Player, SetScore, Signup, SignupStatus } from './types'

const mkPlayers = (ids: string[], inactive: string[] = []): Player[] =>
  ids.map((id, i) => ({
    id,
    name: id[0].toUpperCase() + id.slice(1),
    active: !inactive.includes(id),
    createdAt: new Date(2026, 0, 1, 0, 0, i).toISOString(),
  }))

const WIN_A: SetScore[] = [
  { a: 6, b: 2 },
  { a: 6, b: 3 },
]
const WIN_B: SetScore[] = [
  { a: 2, b: 6 },
  { a: 3, b: 6 },
]

let n = 0
function mk(date: string, teamA: [string, string], teamB: [string, string], sets: SetScore[]): Match {
  n++
  return { id: `m${n}`, date, teamA, teamB, sets, createdAt: `2026-01-01T00:00:${String(n).padStart(2, '0')}Z` }
}

function badges(players: Player[], matches: Match[], nights?: { events: PadelEvent[]; signups: Signup[] }) {
  return computeBadges(players, matches, computeAll(players, matches).stats, nights)
}

/** una fecha del abono (jugada, salvo que se diga otra cosa) */
function night(date: string, extra: Partial<PadelEvent> = {}): PadelEvent {
  return {
    id: `e-${date}`,
    date,
    kind: 'abono',
    cupos: 4,
    status: 'jugada',
    preassigned: [],
    pairs: [],
    createdAt: `${date}T00:00:00Z`,
    ...extra,
  }
}

/** inscripciones de una fecha: los que jugaron y, aparte, los que quedaron de otra forma */
function signupsOf(event: PadelEvent, played: string[], others: Record<string, SignupStatus> = {}): Signup[] {
  const all: [string, SignupStatus][] = [
    ...played.map((id): [string, SignupStatus] => [id, 'jugo']),
    ...Object.entries(others),
  ]
  return all.map(([playerId, status]) => ({
    id: `${event.id}-${playerId}`,
    eventId: event.id,
    playerId,
    status,
    createdAt: `${event.date}T10:00:00Z`,
  }))
}

const keys = (b: Record<string, { key: string }[]>, id: string) => (b[id] ?? []).map((x) => x.key)

describe('presentRuns', () => {
  it('cuenta fechas del abono seguidas desde la última jugada y se corta en la primera que faltó', () => {
    const e1 = night('2026-09-03')
    const e2 = night('2026-09-10')
    const e3 = night('2026-09-17')
    const e4 = night('2026-09-24')
    const signups = [
      ...signupsOf(e1, ['ian', 'gabi', 'lucas', 'nico']),
      ...signupsOf(e2, ['pela', 'gabi', 'lucas', 'nico'], { ian: 'baja' }), // Ian no jugó
      ...signupsOf(e3, ['ian', 'gabi', 'lucas', 'nico']),
      ...signupsOf(e4, ['ian', 'gabi', 'lucas', 'edu'], { nico: 'anotado' }), // Nico quedó afuera
    ]
    // el orden en que llegan las fechas no importa
    const runs = presentRuns([e3, e1, e4, e2], signups)
    expect(runs.ian).toBe(2)
    expect(runs.gabi).toBe(4)
    expect(runs.lucas).toBe(4)
    expect(runs.nico).toBe(0) // faltó en la última
    expect(runs.pela).toBe(0)
    expect(runs.edu).toBe(1)
  })

  it('un partido extra del sábado no es una fecha: no le corta la racha al que no fue', () => {
    // el caso real: Pela jugó todos los jueves; el sábado 7/11 jugaron otros cuatro
    const jueves = ['2026-10-29', '2026-11-05', '2026-11-12'].map((d) => night(d))
    const signups = jueves.flatMap((e) => signupsOf(e, ['pela', 'ian', 'edu', 'sebo']))
    const ms = [
      ...jueves.map((e) => ({ ...mk(e.date, ['pela', 'ian'], ['edu', 'sebo'], WIN_A), eventId: e.id })),
      mk('2026-11-07', ['ian', 'sebo'], ['doggy', 'fran'], WIN_A), // suelto, sin fecha del abono
    ]
    expect(matchDayRuns(ms).pela).toBe(1) // como se contaba antes
    const runs = presentRuns(jueves, signups, ms)
    expect(runs.pela).toBe(3)
    expect(runs.ian).toBe(3)
    expect(runs.doggy).toBeUndefined() // jugar solo el extra no es estar presente en el abono
  })

  it('tampoco cuenta un partido extra con turno a favor (no es una fecha del abono)', () => {
    const e1 = night('2026-10-29')
    const extra = night('2026-10-31', { kind: 'adhoc', recovers: 'e-2026-10-22' })
    const signups = [
      ...signupsOf(e1, ['pela', 'ian', 'edu', 'sebo']),
      ...signupsOf(extra, ['ian', 'edu', 'fran', 'doggy']),
    ]
    expect(presentRuns([e1, extra], signups)).toEqual({ pela: 1, ian: 1, edu: 1, sebo: 1 })
  })

  it('suspendida o todavía abierta: ni cuenta ni corta; en otra cancha cuenta', () => {
    const e1 = night('2026-10-08', { venue: 'La Normanda', turno: 'a_favor' })
    const lluvia = night('2026-10-15', { status: 'cancelada', turno: 'a_favor' })
    const e3 = night('2026-10-29')
    const proxima = night('2026-11-05', { status: 'abierta' })
    const signups = [
      ...signupsOf(e1, ['pela', 'fran', 'sebo', 'alita']),
      ...signupsOf(lluvia, [], { pela: 'anotado', ian: 'anotado' }),
      ...signupsOf(e3, ['pela', 'ian', 'doggy', 'axel']),
      ...signupsOf(proxima, [], { ian: 'anotado', edu: 'anotado' }),
    ]
    const runs = presentRuns([e1, lluvia, e3, proxima], signups)
    expect(runs.pela).toBe(2) // otra cancha + la última; la lluvia del medio no la corta
    expect(runs.ian).toBe(1)
    expect(runs.fran).toBe(0)
    expect(runs.edu).toBeUndefined() // anotado a una fecha que todavía no se jugó
  })

  it('una fecha pasada a otro día va en el orden en que se jugó', () => {
    const movida = night('2026-09-03', { playDate: '2026-09-12' }) // se jugó DESPUÉS de la del 10
    const e2 = night('2026-09-10')
    const signups = [
      ...signupsOf(movida, ['ian', 'gabi', 'lucas', 'nico']),
      ...signupsOf(e2, ['pela', 'gabi', 'lucas', 'nico']),
    ]
    const runs = presentRuns([movida, e2], signups)
    expect(runs.ian).toBe(1) // jugó la última
    expect(runs.pela).toBe(0)
    expect(runs.gabi).toBe(2)
  })

  it('noche cerrada sin nadie marcado: valen los del partido; sin partido, no corta', () => {
    const e1 = night('2026-09-03')
    const e2 = night('2026-09-10') // cerrada a medias: todos siguen "anotado"
    const e3 = night('2026-09-17') // cerrada sin marcas ni partido: no se sabe quién fue
    const signups = [
      ...signupsOf(e1, ['ian', 'gabi', 'lucas', 'nico']),
      ...signupsOf(e2, [], { ian: 'anotado', gabi: 'anotado', lucas: 'anotado', pela: 'anotado' }),
    ]
    const ms = [{ ...mk('2026-09-10', ['ian', 'gabi'], ['lucas', 'pela'], WIN_A), eventId: e2.id }]
    const runs = presentRuns([e1, e2, e3], signups, ms)
    expect(runs.ian).toBe(2)
    expect(runs.pela).toBe(1)
    expect(runs.nico).toBe(0)
  })
})

describe('matchDayRuns (la cuenta vieja, por días con partidos)', () => {
  it('dos partidos el mismo día son un solo día', () => {
    const ms = [
      mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-03', ['pela', 'edu'], ['seba', 'tomi'], WIN_A),
      mk('2026-09-10', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
    ]
    expect(matchDayRuns(ms)).toMatchObject({ ian: 2, pela: 0 })
  })
})

describe('computeBadges', () => {
  const ids = ['ian', 'gabi', 'lucas', 'nico', 'pela', 'edu']

  it('racha: la mayor racha ganadora actual (mínimo 2), empatados la comparten', () => {
    const players = mkPlayers(ids)
    const ms = [
      mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-10', ['ian', 'gabi'], ['pela', 'edu'], WIN_A),
      mk('2026-09-17', ['lucas', 'nico'], ['pela', 'edu'], WIN_A),
    ]
    const b = badges(players, ms)
    expect(b.ian.find((x) => x.key === 'racha')).toEqual({
      key: 'racha',
      title: 'En racha',
      detail: 'Ganó sus últimos 2 partidos',
      value: 2,
    })
    expect(keys(b, 'gabi')).toContain('racha')
    expect(keys(b, 'lucas')).not.toContain('racha') // ganó 1 seguido
  })

  it('racha con un empate en el medio: no dice "sus últimos N" (no sería cierto)', () => {
    const DRAW: SetScore[] = [
      { a: 6, b: 4 },
      { a: 4, b: 6 },
    ]
    const ms = [
      mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-10', ['ian', 'gabi'], ['pela', 'edu'], WIN_A),
      mk('2026-09-17', ['ian', 'gabi'], ['lucas', 'nico'], DRAW), // el empate no corta la racha
    ]
    const b = badges(mkPlayers(ids), ms)
    expect(b.ian.find((x) => x.key === 'racha')).toMatchObject({
      detail: 'Lleva 2 ganados y 1 empate sin perder',
      value: 2,
    })
  })

  it('racha de 1 no es insignia', () => {
    const b = badges(mkPlayers(ids), [mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A)])
    expect(keys(b, 'ian')).not.toContain('racha')
  })

  it('presente: la mayor cantidad de fechas del abono seguidas (mínimo 3)', () => {
    const lineups: [string, [string, string], [string, string]][] = [
      ['2026-09-03', ['ian', 'gabi'], ['lucas', 'nico']],
      ['2026-09-10', ['pela', 'gabi'], ['lucas', 'nico']],
      ['2026-09-17', ['ian', 'gabi'], ['lucas', 'edu']],
    ]
    const events = lineups.map(([d]) => night(d))
    const signups = lineups.flatMap(([, a, b], i) => signupsOf(events[i], [...a, ...b]))
    const ms = [
      ...lineups.map(([d, a, b], i) => ({ ...mk(d, a, b, WIN_A), eventId: events[i].id })),
      // el sábado jugaron cuatro sin Gabi ni Lucas: no les corta la racha de fechas
      mk('2026-09-19', ['ian', 'pela'], ['nico', 'edu'], WIN_A),
    ]
    const b = badges(mkPlayers(ids), ms, { events, signups })
    expect(b.gabi.find((x) => x.key === 'presente')).toEqual({
      key: 'presente',
      title: 'Presente',
      detail: 'Jugó las últimas 3 fechas seguidas',
      value: 3,
    })
    expect(keys(b, 'lucas')).toContain('presente')
    expect(keys(b, 'ian')).not.toContain('presente')
    expect(keys(b, 'nico')).not.toContain('presente')
  })

  it('presente sin las fechas del abono: se cuenta por días con partidos, como antes', () => {
    const ms = [
      mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-10', ['pela', 'gabi'], ['lucas', 'nico'], WIN_B),
      mk('2026-09-17', ['ian', 'gabi'], ['lucas', 'edu'], WIN_A),
    ]
    const b = badges(mkPlayers(ids), ms)
    expect(b.gabi.find((x) => x.key === 'presente')?.detail).toBe('Jugó las últimas 3 fechas seguidas')
    expect(keys(b, 'lucas')).toContain('presente')
    expect(keys(b, 'ian')).not.toContain('presente')
  })

  it('mejor dupla: 2+ juntos, mejor %; a igual %, más partidos; los dos la reciben', () => {
    const ms = [
      mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-10', ['ian', 'gabi'], ['pela', 'edu'], WIN_A),
      mk('2026-09-17', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-24', ['pela', 'edu'], ['lucas', 'nico'], WIN_A),
      mk('2026-10-01', ['pela', 'edu'], ['lucas', 'nico'], WIN_A),
    ]
    const b = badges(mkPlayers(ids), ms)
    expect(b.ian.find((x) => x.key === 'dupla')).toEqual({
      key: 'dupla',
      title: 'Mejor dupla',
      detail: 'Con Gabi: 3 ganados de 3',
      value: 3,
    })
    expect(b.gabi.find((x) => x.key === 'dupla')?.detail).toBe('Con Ian: 3 ganados de 3')
    expect(keys(b, 'pela')).not.toContain('dupla')
  })

  it('duplas empatadas: todas la reciben (una insignia por persona)', () => {
    const ms = [
      mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-10', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-17', ['ian', 'pela'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-24', ['ian', 'pela'], ['lucas', 'nico'], WIN_A),
    ]
    const b = badges(mkPlayers(ids), ms)
    const ian = b.ian.filter((x) => x.key === 'dupla')
    expect(ian).toHaveLength(1)
    expect(ian[0].detail).toBe('Con Gabi y con Pela: 2 ganados de 2 con cada uno')
    expect(keys(b, 'gabi')).toContain('dupla')
    expect(keys(b, 'pela')).toContain('dupla')
  })

  it('solo jugadores activos con partidos', () => {
    const ms = [
      mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-10', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-17', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
    ]
    const b = badges(mkPlayers(ids, ['gabi']), ms)
    expect(b.gabi).toBeUndefined()
    expect(keys(b, 'ian')).toEqual(['racha', 'presente']) // la dupla con un inactivo no cuenta
    expect(b.pela).toBeUndefined()
  })
})
