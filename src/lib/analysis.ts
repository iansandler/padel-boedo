import { computeAll, DEFAULT_MU, DEFAULT_SIGMA, winProbability } from './ratings'
import { matchWinner, matchupKey, pairKey, type Match, type Pair, type Player, type PlayerStats, type Rating } from './types'

// Análisis de los partidos jugados: no hay estadísticas de adentro del
// partido, pero sí de quiénes jugaron, cómo se armaron las parejas y qué
// decía el pronóstico ANTES de jugar (winProbability: los ratings del
// ranking de esa noche, con la diferencia de nivel calibrada; ver ratings.ts).

/** debajo de esto, que gane esa pareja es una sorpresa */
export const UPSET_BELOW = 0.4

export type MatchInsight = {
  /** probabilidad previa de que gane la pareja A */
  pA: number
  winner: 'A' | 'B' | 'draw'
  /** probabilidad previa de la pareja que ganó (null si fue empate) */
  pWinner: number | null
  /** null: empate, o un partido parejo (ahí no había favorito) */
  favoriteWon: boolean | null
  upset: boolean
}

export type PairRecord = { pair: Pair; matches: number; wins: number; losses: number; draws: number }

export type MatchupRecord = {
  /** la pareja desde cuyo lado se lee el récord (la que más ganó) */
  a: Pair
  b: Pair
  matches: number
  wins: number
  losses: number
  draws: number
}

export type Upset = { matchId: string; date: string; winners: Pair; losers: Pair; pWinner: number }

export type Analysis = {
  byMatch: Record<string, MatchInsight>
  /** el favorito ganó `won` de `decided` (sin empates ni partidos parejos) */
  favorite: { won: number; decided: number }
  /** hasta 3 parejas de dos activos con 2+ partidos juntos y más ganados que perdidos */
  bestPairs: PairRecord[]
  /** el partido (mismas dos parejas) que más veces se jugó, si fue 2+ veces */
  classic: MatchupRecord | null
  /** de las sorpresas (pWinner < UPSET_BELOW), la que ganó con menos pronóstico a favor */
  biggestUpset: Upset | null
}

/** partidos juntos mínimos para que una pareja cuente en "mejores duplas" */
export const MIN_TOGETHER = 2

const byPlayed = (a: Match, b: Match) =>
  a.date !== b.date ? a.date.localeCompare(b.date) : a.createdAt.localeCompare(b.createdAt)

/** con el pronóstico calibrado casi todos los partidos andan entre 45 y 55%:
 *  ahí no hay favorito (decir "ganó el favorito" con 51% sería contar monedas) */
export const EVEN_WITHIN = 0.05

/** partido parejo: nadie llega a 55% */
export function isEven(p: number): boolean {
  return Math.abs(p - 0.5) < EVEN_WITHIN
}

/** % de partidos ganados (un empate no es ganado) */
export function winRate(r: { matches: number; wins: number }): number {
  return r.matches > 0 ? r.wins / r.matches : 0
}

/** récord de cada pareja que jugó junta, por pairKey */
export function pairRecords(matches: Match[]): Record<string, PairRecord> {
  const out: Record<string, PairRecord> = {}
  for (const m of matches) {
    const w = matchWinner(m.sets)
    const add = (team: Pair, res: 'wins' | 'losses' | 'draws') => {
      const k = pairKey(team[0], team[1])
      const sorted: Pair = team[0] < team[1] ? [team[0], team[1]] : [team[1], team[0]]
      const rec = (out[k] ??= { pair: sorted, matches: 0, wins: 0, losses: 0, draws: 0 })
      rec.matches++
      rec[res]++
    }
    add(m.teamA, w === 'A' ? 'wins' : w === 'B' ? 'losses' : 'draws')
    add(m.teamB, w === 'B' ? 'wins' : w === 'A' ? 'losses' : 'draws')
  }
  return out
}

/** mejor primero: más % ganado y, a igual %, más partidos juntos */
export function byWinRate(x: PairRecord, y: PairRecord): number {
  return winRate(y) - winRate(x) || y.matches - x.matches
}

/**
 * Rating de cada jugador justo ANTES de cada partido, sacado de la historia
 * que ya arma computeAll (un punto por partido, en el mismo orden): así el
 * pronóstico es exactamente el que la app hubiera mostrado esa noche.
 */
function ratingsBefore(stats: Record<string, PlayerStats>): Record<string, Record<string, Rating>> {
  const out: Record<string, Record<string, Rating>> = {}
  for (const [id, st] of Object.entries(stats)) {
    let prev: Rating = { mu: DEFAULT_MU, sigma: DEFAULT_SIGMA }
    for (const h of st.history) {
      const row = (out[h.matchId] ??= {})
      row[id] = prev
      prev = { mu: h.mu, sigma: h.sigma }
    }
  }
  return out
}

export function analyzeMatches(
  players: Player[],
  matches: Match[],
  stats: Record<string, PlayerStats> = computeAll(players, matches).stats,
): Analysis {
  const before = ratingsBefore(stats)
  const fresh: Rating = { mu: DEFAULT_MU, sigma: DEFAULT_SIGMA }
  const ordered = [...matches].sort(byPlayed)

  const byMatch: Record<string, MatchInsight> = {}
  const favorite = { won: 0, decided: 0 }
  let biggestUpset: Upset | null = null

  for (const m of ordered) {
    const r = (id: string) => before[m.id]?.[id] ?? fresh
    const pA = winProbability(m.teamA.map(r), m.teamB.map(r))
    const winner = matchWinner(m.sets)
    const pWinner = winner === 'A' ? pA : winner === 'B' ? 1 - pA : null
    const favoriteWon = pWinner === null || isEven(pWinner) ? null : pWinner > 0.5
    const upset = pWinner !== null && pWinner < UPSET_BELOW
    byMatch[m.id] = { pA, winner, pWinner, favoriteWon, upset }

    if (favoriteWon !== null) {
      favorite.decided++
      if (favoriteWon) favorite.won++
    }
    // la mayor sorpresa: solo entre las sorpresas (debajo de UPSET_BELOW, las
    // mismas filas que dicen "Sorpresa"; ganar con 45% no lo es), la de menos
    // pronóstico (a igual %, la más reciente: `ordered` va de viejo a nuevo)
    if (upset && (!biggestUpset || pWinner <= biggestUpset.pWinner)) {
      const winners = winner === 'A' ? m.teamA : m.teamB
      const losers = winner === 'A' ? m.teamB : m.teamA
      biggestUpset = { matchId: m.id, date: m.date, winners, losers, pWinner }
    }
  }

  // mismo criterio que la insignia "Mejor dupla" (los dos activos): si no, el
  // mismo rótulo diría una dupla acá y otra en la tabla
  const active = new Set(players.filter((p) => p.active).map((p) => p.id))
  const bestPairs = Object.values(pairRecords(matches))
    .filter((p) => active.has(p.pair[0]) && active.has(p.pair[1]))
    .filter((p) => p.matches >= MIN_TOGETHER && p.wins > p.losses)
    .sort(byWinRate)
    .slice(0, 3)

  return { byMatch, favorite, bestPairs, classic: classicMatchup(ordered), biggestUpset }
}

/** el partido más repetido (2+ veces; a igual cantidad, el último jugado) */
function classicMatchup(ordered: Match[]): MatchupRecord | null {
  const groups = new Map<string, { matches: Match[]; last: number }>()
  ordered.forEach((m, i) => {
    const k = matchupKey(m.teamA, m.teamB)
    const g = groups.get(k) ?? { matches: [], last: i }
    g.matches.push(m)
    g.last = i
    groups.set(k, g)
  })
  let top: { matches: Match[]; last: number } | null = null
  for (const g of groups.values()) {
    if (g.matches.length < 2) continue
    if (!top || g.matches.length > top.matches.length || (g.matches.length === top.matches.length && g.last > top.last))
      top = g
  }
  if (!top) return null

  // récord desde una pareja fija (la del primer partido), después se da vuelta
  // para que se lea desde la que más ganó ("2-1", no "1-2")
  const first = top.matches[0]
  const ref = pairKey(first.teamA[0], first.teamA[1])
  const rec = { wins: 0, losses: 0, draws: 0 }
  for (const m of top.matches) {
    const w = matchWinner(m.sets)
    const refIsA = pairKey(m.teamA[0], m.teamA[1]) === ref
    if (w === 'draw') rec.draws++
    else if ((w === 'A') === refIsA) rec.wins++
    else rec.losses++
  }
  const flip = rec.losses > rec.wins
  return {
    a: flip ? first.teamB : first.teamA,
    b: flip ? first.teamA : first.teamB,
    matches: top.matches.length,
    wins: flip ? rec.losses : rec.wins,
    losses: flip ? rec.wins : rec.losses,
    draws: rec.draws,
  }
}
