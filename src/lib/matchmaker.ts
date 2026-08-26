import { winProbability } from './ratings'
import { pairKey, type Rating } from './types'

// Recomendador de partidos: dado el conjunto de disponibles, enumera todas
// las formas de armar parejas y las puntúa por equilibrio (probabilidad de
// victoria cercana al 50/50) con una penalización leve por repetir parejas.

export type MatchOption = {
  teamA: [string, string]
  teamB: [string, string]
  pWinA: number // probabilidad de que gane la pareja A
  balance: number // 1 = perfecto 50/50, 0 = totalmente desparejo
  repeats: number // veces que estas parejas ya jugaron juntas (suma de ambas)
  score: number
}

export type CourtsOption = {
  courts: [MatchOption, MatchOption]
  score: number
}

// Peso de la penalización por pareja repetida (por repetición, con tope).
const VARIETY_WEIGHT = 0.015
const VARIETY_CAP = 5

function buildOption(
  teamA: [string, string],
  teamB: [string, string],
  ratings: Record<string, Rating>,
  pairCounts: Record<string, number>,
): MatchOption {
  const pWinA = winProbability(
    teamA.map((id) => ratings[id]),
    teamB.map((id) => ratings[id]),
  )
  const balance = 1 - 2 * Math.abs(pWinA - 0.5)
  const repeats =
    (pairCounts[pairKey(teamA[0], teamA[1])] ?? 0) + (pairCounts[pairKey(teamB[0], teamB[1])] ?? 0)
  const score = balance - VARIETY_WEIGHT * Math.min(repeats, VARIETY_CAP)
  return { teamA, teamB, pWinA, balance, repeats, score }
}

// Las 3 particiones posibles de 4 jugadores en 2 parejas, ordenadas de más
// pareja a menos pareja.
export function suggestFor4(
  ids: string[],
  ratings: Record<string, Rating>,
  pairCounts: Record<string, number>,
): MatchOption[] {
  const [a, b, c, d] = ids
  const options = [
    buildOption([a, b], [c, d], ratings, pairCounts),
    buildOption([a, c], [b, d], ratings, pairCounts),
    buildOption([a, d], [b, c], ratings, pairCounts),
  ]
  return options.sort((x, y) => y.score - x.score)
}

// Todas las formas de partir un conjunto par de jugadores en parejas.
function allPairings(ids: string[]): [string, string][][] {
  if (ids.length === 0) return [[]]
  const [first, ...rest] = ids
  const result: [string, string][][] = []
  for (let i = 0; i < rest.length; i++) {
    const partner = rest[i]
    const remaining = rest.filter((_, j) => j !== i)
    for (const sub of allPairings(remaining)) {
      result.push([[first, partner], ...sub])
    }
  }
  return result
}

export type CourtMode = 'parejas' | 'nivel'

// 8 jugadores → 2 canchas. Enumera las 105 particiones en 4 parejas y las 3
// asignaciones a canchas de cada una (315 configuraciones) y las puntúa.
// mode 'parejas': las dos canchas quedan de fuerza similar (se mezclan niveles).
// mode 'nivel': agrupa cancha "fuerte" y cancha "más tranquila".
export function suggestFor8(
  ids: string[],
  ratings: Record<string, Rating>,
  pairCounts: Record<string, number>,
  mode: CourtMode,
  topN = 3,
): CourtsOption[] {
  const options: CourtsOption[] = []
  const pairStrength = (p: [string, string]) => ratings[p[0]].mu + ratings[p[1]].mu

  for (const pairs of allPairings(ids)) {
    const courtSplits: [number[], number[]][] = [
      [
        [0, 1],
        [2, 3],
      ],
      [
        [0, 2],
        [1, 3],
      ],
      [
        [0, 3],
        [1, 2],
      ],
    ]
    for (const [c1, c2] of courtSplits) {
      const court1 = buildOption(pairs[c1[0]], pairs[c1[1]], ratings, pairCounts)
      const court2 = buildOption(pairs[c2[0]], pairs[c2[1]], ratings, pairCounts)
      const balanceScore = (court1.score + court2.score) / 2

      // Diferencia de fuerza entre canchas, normalizada a ~[0,1]
      const s1 = pairStrength(pairs[c1[0]]) + pairStrength(pairs[c1[1]])
      const s2 = pairStrength(pairs[c2[0]]) + pairStrength(pairs[c2[1]])
      const courtGap = Math.min(Math.abs(s1 - s2) / 40, 1)

      const score = mode === 'parejas' ? balanceScore - 0.3 * courtGap : balanceScore + 0.3 * courtGap
      options.push({ courts: [court1, court2], score })
    }
  }

  options.sort((x, y) => y.score - x.score)

  // Deduplicar configuraciones equivalentes (mismas parejas, canchas invertidas)
  const seen = new Set<string>()
  const unique: CourtsOption[] = []
  for (const opt of options) {
    const key = opt.courts
      .map((c) => [pairKey(c.teamA[0], c.teamA[1]), pairKey(c.teamB[0], c.teamB[1])].sort().join('~'))
      .sort()
      .join('#')
    if (!seen.has(key)) {
      seen.add(key)
      unique.push(opt)
    }
    if (unique.length >= topN) break
  }
  return unique
}
