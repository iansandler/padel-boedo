import { describe, expect, it } from 'vitest'
import { analyzeMatches, isEven, pairRecords } from './analysis'
import { computeAll, winProbability } from './ratings'
import { pairKey, type Match, type Player, type SetScore } from './types'

const players: Player[] = ['ian', 'gabi', 'lucas', 'nico', 'pela', 'edu'].map((id, i) => ({
  id,
  name: id,
  active: true,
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
const DRAW: SetScore[] = [
  { a: 6, b: 4 },
  { a: 4, b: 6 },
]

let n = 0
function mk(date: string, teamA: [string, string], teamB: [string, string], sets: SetScore[]): Match {
  n++
  return { id: `m${n}`, date, teamA, teamB, sets, createdAt: `2026-01-01T00:00:${String(n).padStart(2, '0')}Z` }
}

describe('analyzeMatches', () => {
  it('el primer partido es 50-50: no hay favorito', () => {
    const m = mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A)
    const a = analyzeMatches(players, [m])
    expect(a.byMatch[m.id].pA).toBeCloseTo(0.5, 6)
    expect(a.byMatch[m.id].favoriteWon).toBeNull()
    expect(a.favorite).toEqual({ won: 0, decided: 0 })
    expect(isEven(0.504)).toBe(true)
    expect(isEven(0.54)).toBe(true)
    expect(isEven(0.56)).toBe(false)
    expect(isEven(0.44)).toBe(false)
  })

  it('usa el rating de ANTES del partido (el que la app mostraba esa noche)', () => {
    const m1 = mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A)
    const m2 = mk('2026-09-10', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A)
    const a = analyzeMatches(players, [m2, m1]) // el orden de entrada no importa
    const after1 = computeAll(players, [m1]).ratings
    const expected = winProbability([after1.ian, after1.gabi], [after1.lucas, after1.nico])
    expect(a.byMatch[m2.id].pA).toBeCloseTo(expected, 10)
    expect(a.byMatch[m2.id].pWinner).toBeCloseTo(expected, 10)
    expect(a.byMatch[m2.id].favoriteWon).toBe(true)
    expect(a.favorite).toEqual({ won: 1, decided: 1 })
  })

  it('una sorpresa: gana la pareja con poco pronóstico', () => {
    const ms = [
      mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-10', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-17', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-24', ['ian', 'gabi'], ['lucas', 'nico'], WIN_B),
    ]
    const a = analyzeMatches(players, ms)
    const last = a.byMatch[ms[3].id]
    expect(last.winner).toBe('B')
    expect(last.pWinner).toBeLessThan(0.4)
    expect(last.upset).toBe(true)
    expect(last.favoriteWon).toBe(false)
    expect(a.favorite).toEqual({ won: 2, decided: 3 })
    expect(a.biggestUpset).toMatchObject({ matchId: ms[3].id, date: '2026-09-24', winners: ['lucas', 'nico'] })
  })

  it('los empates no cuentan para el favorito ni para sorpresas', () => {
    const ms = [
      mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-10', ['ian', 'gabi'], ['lucas', 'nico'], DRAW),
    ]
    const a = analyzeMatches(players, ms)
    expect(a.byMatch[ms[1].id].pWinner).toBeNull()
    expect(a.byMatch[ms[1].id].favoriteWon).toBeNull()
    expect(a.byMatch[ms[1].id].upset).toBe(false)
    expect(a.favorite.decided).toBe(0)
    expect(a.biggestUpset).toBeNull()
  })

  it('mejores duplas: 2+ juntos, récord ganador, por % y después por partidos (top 3)', () => {
    const ms = [
      mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-10', ['gabi', 'ian'], ['pela', 'edu'], WIN_A),
      mk('2026-09-17', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-24', ['pela', 'edu'], ['lucas', 'nico'], WIN_A),
      mk('2026-10-01', ['pela', 'edu'], ['lucas', 'nico'], WIN_A),
      mk('2026-10-08', ['pela', 'lucas'], ['edu', 'nico'], WIN_A), // una sola vez juntos: no cuenta
    ]
    const a = analyzeMatches(players, ms)
    expect(a.bestPairs.map((p) => [p.pair, `${p.wins}-${p.losses}`])).toEqual([
      [['gabi', 'ian'], '3-0'],
      [['edu', 'pela'], '2-1'],
    ])
    expect(pairRecords(ms)[pairKey('lucas', 'nico')]).toMatchObject({ matches: 4, wins: 0, losses: 4 })
  })

  it('clásico: el partido más repetido, con el récord desde la pareja que más ganó', () => {
    const ms = [
      mk('2026-09-03', ['lucas', 'nico'], ['ian', 'gabi'], WIN_A),
      mk('2026-09-10', ['gabi', 'ian'], ['nico', 'lucas'], WIN_A),
      mk('2026-09-17', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-24', ['ian', 'pela'], ['lucas', 'edu'], WIN_A),
    ]
    const a = analyzeMatches(players, ms)
    expect(a.classic).toMatchObject({ matches: 3, wins: 2, losses: 1, draws: 0 })
    expect(pairKey(...a.classic!.a)).toBe(pairKey('ian', 'gabi'))
    expect(pairKey(...a.classic!.b)).toBe(pairKey('lucas', 'nico'))
  })

  it('perder siendo favorito sin llegar a sorpresa (~44%) no es la "Mayor sorpresa"', () => {
    const close: SetScore[] = [
      { a: 6, b: 4 },
      { a: 6, b: 4 },
    ]
    const ms = [
      mk('2026-09-03', ['ian', 'pela'], ['lucas', 'nico'], close),
      mk('2026-09-10', ['ian', 'pela'], ['lucas', 'edu'], WIN_B),
    ]
    const a = analyzeMatches(players, ms)
    const m = a.byMatch[ms[1].id]
    expect(m.pWinner).toBeGreaterThanOrEqual(0.4)
    expect(m.pWinner).toBeLessThan(0.45) // fuera de la franja pareja: había favorito
    expect(m.favoriteWon).toBe(false)
    expect(m.upset).toBe(false)
    expect(a.biggestUpset).toBeNull() // la tarjeta y la fila del partido dicen lo mismo
  })

  it('mejores duplas: solo de dos activos (el mismo criterio que la insignia)', () => {
    const ms = [
      mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-10', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-17', ['pela', 'edu'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-24', ['pela', 'edu'], ['lucas', 'nico'], WIN_A),
      mk('2026-10-01', ['pela', 'edu'], ['ian', 'gabi'], WIN_B),
    ]
    const withGabiOut = players.map((p) => (p.id === 'gabi' ? { ...p, active: false } : p))
    const a = analyzeMatches(withGabiOut, ms)
    expect(a.bestPairs.map((p) => p.pair)).toEqual([['edu', 'pela']])
  })

  it('sin partidos repetidos no hay clásico; sin partidos, nada', () => {
    const one = analyzeMatches(players, [mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A)])
    expect(one.classic).toBeNull()
    const none = analyzeMatches(players, [])
    expect(none).toEqual({ byMatch: {}, favorite: { won: 0, decided: 0 }, bestPairs: [], classic: null, biggestUpset: null })
  })
})
