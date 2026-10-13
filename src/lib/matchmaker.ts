import { joinNames } from './format'
import { rawWinProbability, winProbability } from './ratings'
import { matchupKey, pairKey, type Rating } from './types'

// Recomendador de partidos: dado el conjunto de disponibles, enumera todas
// las formas de armar parejas y las puntúa por equilibrio (probabilidad de
// victoria cercana al 50/50) con una penalización leve por repetir parejas.

export type MatchOption = {
  teamA: [string, string]
  teamB: [string, string]
  pWinA: number // probabilidad de que gane la pareja A (el pronóstico calibrado que se muestra)
  balance: number // 1 = perfecto 50/50, 0 = totalmente desparejo (en la escala del ranking: solo para puntuar)
  repeats: number // veces que estas parejas ya jugaron juntas (suma de ambas: para puntuar)
  pairRepeatsA: number // veces que la pareja A ya jugó junta
  pairRepeatsB: number // veces que la pareja B ya jugó junta
  matchRepeats: number // veces que ya se jugó ESTE partido (las mismas dos parejas)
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
  matchupCounts: Record<string, number>,
): MatchOption {
  const ra = teamA.map((id) => ratings[id])
  const rb = teamB.map((id) => ratings[id])
  const pWinA = winProbability(ra, rb) // el % que se muestra (calibrado)
  // El equilibrio se puntúa con la escala del ranking, sin achicar: con 4
  // jugadores fijos ordena igual que el %, y el peso de repetir parejas queda
  // como estaba (con el % calibrado las diferencias se comprimen ~6 veces y
  // la variedad pasaría a mandar). Así las sugerencias no cambian.
  const balance = 1 - 2 * Math.abs(rawWinProbability(ra, rb) - 0.5)
  const pairRepeatsA = pairCounts[pairKey(teamA[0], teamA[1])] ?? 0
  const pairRepeatsB = pairCounts[pairKey(teamB[0], teamB[1])] ?? 0
  const matchRepeats = matchupCounts[matchupKey(teamA, teamB)] ?? 0
  const repeats = pairRepeatsA + pairRepeatsB
  const score = balance - VARIETY_WEIGHT * Math.min(repeats, VARIETY_CAP)
  return { teamA, teamB, pWinA, balance, repeats, pairRepeatsA, pairRepeatsB, matchRepeats, score }
}

/**
 * Qué se repite de una opción, en palabras: el partido entero, una pareja o
 * ninguna ("Partido repetido (1 vez)" · "Pela y Sebolla ya jugaron juntos 2
 * veces" · "Parejas nuevas"). Antes se sumaban las dos parejas y se decía
 * "ya jugaron así" aunque el partido nunca se hubiera jugado.
 */
export function repeatsText(o: MatchOption, names: Record<string, string>): string {
  const veces = (n: number) => `${n} ${n === 1 ? 'vez' : 'veces'}`
  if (o.matchRepeats > 0) return `Partido repetido: ya se jugó ${veces(o.matchRepeats)}`
  const nm = (t: [string, string]) => joinNames([names[t[0]] ?? '?', names[t[1]] ?? '?'])
  const parts: string[] = []
  if (o.pairRepeatsA > 0) parts.push(`${nm(o.teamA)} ya jugaron juntos ${veces(o.pairRepeatsA)}`)
  if (o.pairRepeatsB > 0) parts.push(`${nm(o.teamB)} ya jugaron juntos ${veces(o.pairRepeatsB)}`)
  if (parts.length === 0) return 'Parejas nuevas'
  return parts.join(' · ')
}

// Las 3 particiones posibles de 4 jugadores en 2 parejas, ordenadas de más
// pareja a menos pareja.
export function suggestFor4(
  ids: string[],
  ratings: Record<string, Rating>,
  pairCounts: Record<string, number>,
  matchupCounts: Record<string, number> = {},
): MatchOption[] {
  const [a, b, c, d] = ids
  const options = [
    buildOption([a, b], [c, d], ratings, pairCounts, matchupCounts),
    buildOption([a, c], [b, d], ratings, pairCounts, matchupCounts),
    buildOption([a, d], [b, c], ratings, pairCounts, matchupCounts),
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
  matchupCounts: Record<string, number> = {},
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
      const court1 = buildOption(pairs[c1[0]], pairs[c1[1]], ratings, pairCounts, matchupCounts)
      const court2 = buildOption(pairs[c2[0]], pairs[c2[1]], ratings, pairCounts, matchupCounts)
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
