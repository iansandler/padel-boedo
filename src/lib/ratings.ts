import { rate, rating, predictWin } from 'openskill'
import type { Rating as OSRating } from 'openskill'
import {
  type Match,
  type Player,
  type Rating,
  type ComputedState,
  type PlayerStats,
  matchWinner,
  pairKey,
  matchupKey,
} from './types'

// --- Parámetros del modelo -------------------------------------------------
// mu/sigma default de openskill: 25 / 8.333. Todos arrancan iguales.
export const DEFAULT_MU = 25
export const DEFAULT_SIGMA = DEFAULT_MU / 3

// margin=1: un set ganado por 2+ games de diferencia amplifica la
// actualización (crece logarítmico, un 6-0 mueve más que un 6-4).
const SET_MARGIN = 1

// tau: ruido dinámico por actualización; evita que sigma colapse a 0 y
// permite que el ranking siga reaccionando si un jugador mejora con el tiempo.
const TAU = 0.08

// Un jugador se considera "calibrando" mientras su incertidumbre siga alta.
const CALIBRATED_SIGMA = 4.5

// Puntaje visible: estimación conservadora (mu - 3*sigma) reescalada.
// Todos arrancan exactamente en 1000 y el número sube al ganar Y al
// acumular evidencia (sigma baja). Nunca es una "nota" absoluta, es relativa al grupo.
export function displayPoints(r: Rating): number {
  return Math.round(1000 + 25 * (r.mu - 3 * r.sigma))
}

export function isCalibrating(r: Rating): boolean {
  return r.sigma > CALIBRATED_SIGMA
}

function freshRating(): Rating {
  const r = rating({ mu: DEFAULT_MU, sigma: DEFAULT_SIGMA })
  return { mu: r.mu, sigma: r.sigma }
}

// --- Pronóstico (NO toca el ranking) ------------------------------------------
// rate() actualiza una vez por SET y con margen, así que los mu se separan
// rápido: usada tal cual, la diferencia de mu daba 95-99% y "ganaron con 1%"
// (en la simulación, al favorito se le daba ~77% y ganaba ~54%). Para
// pronosticar, la diferencia de nivel cuenta un sexto:
//   P(A) = Φ(FORECAST_SCALE · (Σμ_A − Σμ_B) / √(2β² + Σσ²))
// Es la misma cuenta de openskill (predictWin) con los mu achicados; σ sigue
// en la fórmula, así que si alguno está calibrando queda más cerca de 50%.
// El 1/6 sale de ajustar por log loss con la simulación de src/lib/forecast.sim.ts
// (benchmarkForecasts: 8 jugadores, 3 niveles de azar, grupos de 20 y de 120
// jueves); entre 0.13 y 0.2 rinde casi igual. Revisarlo con ~40 partidos reales
// (evaluateForecast también corre sobre los partidos de la app).
export const FORECAST_SCALE = 1 / 6

/**
 * La probabilidad del modelo del ranking tal cual (sobreconfiada): NO se
 * muestra; el armador la usa para puntuar equilibrio y así sugiere las mismas
 * parejas que antes de calibrar el pronóstico.
 */
export function rawWinProbability(teamA: Rating[], teamB: Rating[]): number {
  const [pA] = predictWin([teamA as OSRating[], teamB as OSRating[]])
  return pA
}

// Probabilidad de que la pareja A le gane a la pareja B (la que se muestra).
export function winProbability(teamA: Rating[], teamB: Rating[]): number {
  const scaled = (r: Rating): OSRating => ({ mu: FORECAST_SCALE * r.mu, sigma: r.sigma })
  const [pA] = predictWin([teamA.map(scaled), teamB.map(scaled)])
  return pA
}

function emptyStats(playerId: string): PlayerStats {
  return {
    playerId,
    rating: freshRating(),
    points: 0,
    calibrating: true,
    matches: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    setsWon: 0,
    setsLost: 0,
    gamesWon: 0,
    gamesLost: 0,
    streak: 0,
    history: [],
    trend: 0,
    partners: {},
    opponents: {},
  }
}

function bump(
  rec: Record<string, { matches: number; wins: number; losses: number; draws: number }>,
  otherId: string,
  result: 'wins' | 'losses' | 'draws',
) {
  if (!rec[otherId]) rec[otherId] = { matches: 0, wins: 0, losses: 0, draws: 0 }
  rec[otherId].matches++
  rec[otherId][result]++
}

// --- Recompute total ---------------------------------------------------------
// Reproduce TODOS los partidos en orden cronológico y deriva ratings, stats
// e historial. Con un grupo chico esto tarda milisegundos, y hace trivial
// editar/borrar partidos: se corrige el dato y se vuelve a llamar.
export function computeAll(players: Player[], matches: Match[]): ComputedState {
  const stats: Record<string, PlayerStats> = {}
  for (const p of players) stats[p.id] = emptyStats(p.id)
  const pairCounts: Record<string, number> = {}
  const matchupCounts: Record<string, number> = {}

  const ordered = [...matches].sort((m1, m2) =>
    m1.date !== m2.date ? m1.date.localeCompare(m2.date) : m1.createdAt.localeCompare(m2.createdAt),
  )

  for (const m of ordered) {
    const ids = [...m.teamA, ...m.teamB]
    // Jugadores borrados de un partido histórico no deberían existir (borrado
    // lógico), pero por robustez se crean stats vacías si faltan.
    for (const id of ids) if (!stats[id]) stats[id] = emptyStats(id)

    const before: Record<string, number> = {}
    for (const id of ids) before[id] = displayPoints(stats[id].rating)

    // Cada set es una observación independiente del modelo.
    for (const s of m.sets) {
      const teamA = m.teamA.map((id) => ({ ...stats[id].rating }))
      const teamB = m.teamB.map((id) => ({ ...stats[id].rating }))
      const [newA, newB] = rate([teamA, teamB], {
        score: [s.a, s.b], // score igual => empate (set sin terminar)
        margin: SET_MARGIN,
        tau: TAU,
        limitSigma: true,
      })
      m.teamA.forEach((id, i) => (stats[id].rating = { mu: newA[i].mu, sigma: newA[i].sigma }))
      m.teamB.forEach((id, i) => (stats[id].rating = { mu: newB[i].mu, sigma: newB[i].sigma }))

      // Stats de sets/games
      for (const id of m.teamA) {
        stats[id].gamesWon += s.a
        stats[id].gamesLost += s.b
        if (s.a > s.b) stats[id].setsWon++
        else if (s.b > s.a) stats[id].setsLost++
      }
      for (const id of m.teamB) {
        stats[id].gamesWon += s.b
        stats[id].gamesLost += s.a
        if (s.b > s.a) stats[id].setsWon++
        else if (s.a > s.b) stats[id].setsLost++
      }
    }

    // Stats a nivel partido
    const winner = matchWinner(m.sets)
    const apply = (team: [string, string], other: [string, string], res: 'wins' | 'losses' | 'draws') => {
      for (const id of team) {
        const st = stats[id]
        st.matches++
        st[res]++
        st.lastMatchDate = m.date
        if (res === 'wins') st.streak = st.streak > 0 ? st.streak + 1 : 1
        else if (res === 'losses') st.streak = st.streak < 0 ? st.streak - 1 : -1
        const partner = team[0] === id ? team[1] : team[0]
        bump(st.partners, partner, res)
        for (const opp of other) bump(st.opponents, opp, res)
      }
    }
    apply(m.teamA, m.teamB, winner === 'A' ? 'wins' : winner === 'B' ? 'losses' : 'draws')
    apply(m.teamB, m.teamA, winner === 'B' ? 'wins' : winner === 'A' ? 'losses' : 'draws')

    const ka = pairKey(m.teamA[0], m.teamA[1])
    const kb = pairKey(m.teamB[0], m.teamB[1])
    pairCounts[ka] = (pairCounts[ka] ?? 0) + 1
    pairCounts[kb] = (pairCounts[kb] ?? 0) + 1
    const km = matchupKey(m.teamA, m.teamB)
    matchupCounts[km] = (matchupCounts[km] ?? 0) + 1

    // Snapshot post-partido para el gráfico de evolución
    for (const id of ids) {
      const st = stats[id]
      const pts = displayPoints(st.rating)
      st.trend = pts - before[id]
      st.history.push({
        matchId: m.id,
        date: m.date,
        mu: st.rating.mu,
        sigma: st.rating.sigma,
        points: pts,
      })
    }
  }

  const ratings: Record<string, Rating> = {}
  for (const id of Object.keys(stats)) {
    const st = stats[id]
    st.points = displayPoints(st.rating)
    st.calibrating = isCalibrating(st.rating)
    ratings[id] = st.rating
  }

  return { ratings, stats, pairCounts, matchupCounts }
}
