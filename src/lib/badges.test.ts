import { describe, expect, it } from 'vitest'
import { computeBadges, presentRuns } from './badges'
import { computeAll } from './ratings'
import type { Match, Player, SetScore } from './types'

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

function badges(players: Player[], matches: Match[]) {
  return computeBadges(players, matches, computeAll(players, matches).stats)
}

const keys = (b: Record<string, { key: string }[]>, id: string) => (b[id] ?? []).map((x) => x.key)

describe('presentRuns', () => {
  it('cuenta fechas seguidas desde la última y se corta en la primera que faltó', () => {
    const ms = [
      mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-10', ['pela', 'gabi'], ['lucas', 'nico'], WIN_A), // Ian no jugó
      mk('2026-09-17', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-24', ['ian', 'gabi'], ['lucas', 'edu'], WIN_A),
    ]
    const runs = presentRuns(ms)
    expect(runs.ian).toBe(2)
    expect(runs.gabi).toBe(4)
    expect(runs.lucas).toBe(4)
    expect(runs.nico).toBe(0) // faltó en la última
    expect(runs.pela).toBe(0)
  })

  it('dos partidos el mismo día son una sola fecha', () => {
    const ms = [
      mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-03', ['pela', 'edu'], ['seba', 'tomi'], WIN_A),
      mk('2026-09-10', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
    ]
    expect(presentRuns(ms)).toMatchObject({ ian: 2, pela: 0 })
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

  it('presente: la mayor cantidad de fechas seguidas (mínimo 3)', () => {
    const ms = [
      mk('2026-09-03', ['ian', 'gabi'], ['lucas', 'nico'], WIN_A),
      mk('2026-09-10', ['pela', 'gabi'], ['lucas', 'nico'], WIN_B),
      mk('2026-09-17', ['ian', 'gabi'], ['lucas', 'edu'], WIN_A),
    ]
    const b = badges(mkPlayers(ids), ms)
    expect(b.gabi.find((x) => x.key === 'presente')?.detail).toBe('Jugó las últimas 3 fechas seguidas')
    expect(keys(b, 'lucas')).toContain('presente')
    expect(keys(b, 'ian')).not.toContain('presente')
    expect(keys(b, 'nico')).not.toContain('presente')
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
