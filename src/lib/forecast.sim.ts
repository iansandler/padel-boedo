import { isEven, UPSET_BELOW } from './analysis'
import { suggestFor4 } from './matchmaker'
import { computeAll, DEFAULT_MU, DEFAULT_SIGMA } from './ratings'
import { matchWinner, type Match, type Player, type Rating, type SetScore } from './types'

// Banco de pruebas del PRONÓSTICO (no del ranking): simula un grupo como el
// del jueves (8 jugadores, 4 por noche, parejas armadas como las arma la app,
// partidos game a game al mejor de 3 sets) y mide qué tan bien calibrado está
// un pronóstico pre-partido reproduciendo la historia en orden, con el estado
// que la app tenía ANTES de cada partido.
//
// Todo es determinístico (semilla) y puro: sirve para comparar fórmulas de
// pronóstico sin tocar rate() ni los puntos del ranking.

// --- Azar reproducible -------------------------------------------------------

export function mulberry32(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** normal estándar (Box-Muller) */
export function gaussian(rnd: () => number): number {
  const u = 1 - rnd() // (0, 1]: evita log(0)
  const v = rnd()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

const logistic = (x: number) => 1 / (1 + Math.exp(-x))

// --- Modelo "real" del partido ----------------------------------------------
// Cada jugador tiene un nivel oculto ~ N(0, 1). La pareja vale el promedio de
// sus dos jugadores. Cada game lo gana A con prob logistic(k·Δ + forma), donde
// Δ = nivel(A) − nivel(B) y "forma" ~ N(0, formSd) es el día de cada pareja
// (una por partido). Sets a 6 con diferencia de 2 y tiebreak (1 punto) en 6-6.

export type NoiseParams = {
  /** pendiente por game: cuánto pesa 1 desvío de nivel promedio de pareja */
  k: number
  /** desvío de la "forma de la noche" (logit por game, un valor por partido) */
  formSd: number
}

export type NoiseRegime = 'low' | 'medium' | 'high'

/**
 * Tres regímenes de azar para pádel amateur. Lo que gana un partido una pareja
 * con 1 desvío más de nivel promedio (ver matchWinProbability):
 * low ≈ 85%, medium ≈ 72%, high ≈ 63%.
 */
export const NOISE_REGIMES: Record<NoiseRegime, NoiseParams> = {
  low: { k: 0.42, formSd: 0.15 },
  medium: { k: 0.29, formSd: 0.3 },
  high: { k: 0.195, formSd: 0.45 },
}

const resolveNoise = (noise: NoiseRegime | NoiseParams): NoiseParams =>
  typeof noise === 'string' ? NOISE_REGIMES[noise] : noise

/** probabilidad de ganar un set dado p = prob de ganar cada game (exacta) */
export function setWinProbability(pGame: number): number {
  const memo = new Map<number, number>()
  const from = (a: number, b: number): number => {
    if (a === 6 && b === 6) return pGame // tiebreak, como un game más
    if ((a >= 6 || b >= 6) && Math.abs(a - b) >= 2) return a > b ? 1 : 0
    const key = a * 16 + b
    const hit = memo.get(key)
    if (hit !== undefined) return hit
    const v = pGame * from(a + 1, b) + (1 - pGame) * from(a, b + 1)
    memo.set(key, v)
    return v
  }
  return from(0, 0)
}

/** al mejor de 3 sets */
export function bestOf3(pSet: number): number {
  return pSet * pSet * (3 - 2 * pSet)
}

/**
 * Probabilidad REAL (oráculo) de que gane A con una diferencia de nivel
 * promedio `skillDiff`, integrando la forma de la noche (cuadratura en ±6σ).
 */
export function matchWinProbability(skillDiff: number, noise: NoiseRegime | NoiseParams = 'medium'): number {
  const { k, formSd } = resolveNoise(noise)
  if (formSd === 0) return bestOf3(setWinProbability(logistic(k * skillDiff)))
  let num = 0
  let den = 0
  for (let i = -60; i <= 60; i++) {
    const z = i / 10
    const w = Math.exp((-z * z) / 2)
    num += w * bestOf3(setWinProbability(logistic(k * skillDiff + formSd * z)))
    den += w
  }
  return num / den
}

function playSet(pGame: number, rnd: () => number): SetScore {
  let a = 0
  let b = 0
  for (;;) {
    if (a === 6 && b === 6) return rnd() < pGame ? { a: 7, b: 6 } : { a: 6, b: 7 }
    if (rnd() < pGame) a++
    else b++
    if ((a >= 6 || b >= 6) && Math.abs(a - b) >= 2) return { a, b }
  }
}

function playMatch(pGame: number, rnd: () => number): SetScore[] {
  const sets: SetScore[] = []
  let wa = 0
  let wb = 0
  while (wa < 2 && wb < 2) {
    const s = playSet(pGame, rnd)
    sets.push(s)
    if (s.a > s.b) wa++
    else wb++
  }
  return sets
}

// --- Simulación de un grupo --------------------------------------------------

export type SimMatch = Match & {
  /** prob. real (oráculo) de que gane A, con los niveles verdaderos de esa noche */
  trueP: number
  /** nivel promedio verdadero de A − el de B */
  skillDiff: number
}

export type SimOptions = {
  seed: number
  /** jugadores del grupo (default 8) */
  players?: number
  /** noches jugadas, un partido por noche (default 120) */
  nights?: number
  /** régimen de azar (default 'medium') */
  noise?: NoiseRegime | NoiseParams
  /** prob. de que las parejas salgan "a dedo" en vez de las que sugiere la app (default 0.2) */
  randomPairs?: number
  /** caminata aleatoria del nivel por noche (default 0: niveles fijos) */
  skillDrift?: number
  /** primer jueves, YYYY-MM-DD (default 2025-01-02) */
  startDate?: string
}

export type SimGroup = {
  players: Player[]
  /** nivel verdadero final de cada jugador */
  skills: Record<string, number>
  /** qué tan seguido puede venir cada uno (0.35..1) */
  availability: Record<string, number>
  matches: SimMatch[]
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** saca n ids sin reposición, con prob. proporcional al peso */
function weightedSample(ids: string[], weight: (id: string) => number, n: number, rnd: () => number): string[] {
  const pool = [...ids]
  const out: string[] = []
  while (out.length < n && pool.length > 0) {
    const total = pool.reduce((acc, id) => acc + weight(id), 0)
    let r = rnd() * total
    let idx = pool.length - 1
    for (let i = 0; i < pool.length; i++) {
      r -= weight(pool[i])
      if (r <= 0) {
        idx = i
        break
      }
    }
    out.push(pool[idx])
    pool.splice(idx, 1)
  }
  return out
}

/**
 * Simula `nights` jueves de un grupo. Cada noche juegan 4 (los más disponibles
 * vienen más; quien lleva noches sin jugar tiene más chances), las parejas
 * salen de suggestFor4 con los ratings que la app tenía esa noche (o al azar
 * con prob. `randomPairs`) y el partido se juega game a game.
 */
export function simulateGroupDetailed(opts: SimOptions): SimGroup {
  const {
    seed,
    players: nPlayers = 8,
    nights = 120,
    noise = 'medium',
    randomPairs = 0.2,
    skillDrift = 0,
    startDate = '2025-01-02',
  } = opts
  if (nPlayers < 4) throw new Error('simulateGroup: hacen falta al menos 4 jugadores')
  const params = resolveNoise(noise)
  const rnd = mulberry32(seed)

  const players: Player[] = Array.from({ length: nPlayers }, (_, i) => ({
    id: `p${i}`,
    name: `Jugador ${i}`,
    active: true,
    createdAt: `${startDate}T00:00:${String(i).padStart(2, '0')}.000Z`,
  }))
  const ids = players.map((p) => p.id)
  const skills: Record<string, number> = {}
  const availability: Record<string, number> = {}
  const idle: Record<string, number> = {}
  for (const id of ids) {
    skills[id] = gaussian(rnd)
    availability[id] = 0.35 + 0.65 * rnd()
    idle[id] = 0
  }

  const matches: SimMatch[] = []
  for (let night = 0; night < nights; night++) {
    if (skillDrift > 0) for (const id of ids) skills[id] += skillDrift * gaussian(rnd)

    const four = weightedSample(ids, (id) => availability[id] * (1 + 0.35 * Math.min(idle[id], 6)), 4, rnd)
    for (const id of ids) idle[id] = four.includes(id) ? 0 : idle[id] + 1

    let teamA: [string, string]
    let teamB: [string, string]
    if (rnd() < randomPairs) {
      const [a, b, c, d] = four
      const options: [[string, string], [string, string]][] = [
        [
          [a, b],
          [c, d],
        ],
        [
          [a, c],
          [b, d],
        ],
        [
          [a, d],
          [b, c],
        ],
      ]
      ;[teamA, teamB] = options[Math.floor(rnd() * 3)]
    } else {
      // las parejas que la app hubiera sugerido esa noche (ratings de ANTES)
      const state = computeAll(players, matches)
      const best = suggestFor4(four, state.ratings, state.pairCounts, state.matchupCounts)[0]
      teamA = best.teamA
      teamB = best.teamB
    }

    const skillDiff = (skills[teamA[0]] + skills[teamA[1]]) / 2 - (skills[teamB[0]] + skills[teamB[1]]) / 2
    const form = params.formSd * gaussian(rnd)
    const sets = playMatch(logistic(params.k * skillDiff + form), rnd)
    const date = addDays(startDate, 7 * night)
    matches.push({
      id: `s${seed}-m${String(night).padStart(4, '0')}`,
      date,
      teamA,
      teamB,
      sets,
      createdAt: `${date}T22:00:00.000Z`,
      trueP: matchWinProbability(skillDiff, params),
      skillDiff,
    })
  }
  return { players, skills, availability, matches }
}

/** lo mismo que simulateGroupDetailed, solo los partidos (en orden) */
export function simulateGroup(opts: SimOptions): SimMatch[] {
  return simulateGroupDetailed(opts).matches
}

// --- Evaluación de un pronóstico --------------------------------------------

export type ForecastContext = {
  match: Match
  /** posición del partido en el orden cronológico */
  index: number
  /** rating de TODOS los jugadores justo antes de este partido (lo que mostraba la app) */
  ratings: Record<string, Rating>
  /** partidos jugados por cada uno antes de este */
  played: Record<string, number>
}

/** prob. de que gane la pareja A; winProbability de ratings.ts encaja tal cual */
export type ForecastFn = (teamA: Rating[], teamB: Rating[], ctx: ForecastContext) => number

export type CalibrationBin = {
  lo: number
  hi: number
  n: number
  /** pronóstico promedio del bin */
  meanP: number
  /** frecuencia observada */
  observed: number
}

export type ForecastMetrics = {
  /** partidos con ganador (los empates no se puntúan) */
  n: number
  logLoss: number
  brier: number
  /** error de calibración esperado, sobre los bins del favorito */
  ece: number
  /** promedio de |p − 0.5| */
  meanAbsDev: number
  /** el pronóstico más extremo: max de max(p, 1 − p) */
  maxP: number
  /** lo menos que se le dio al que terminó ganando ("ganaron con 1%") */
  minWinnerP: number
  /** el favorito ganó esta fracción (sin partidos que redondean a 50%) */
  favWinRate: number
  /** prob. promedio que se le daba al favorito (mismos partidos) */
  meanFavP: number
  /** fracción de pronósticos con favorito ≥ 85% */
  extremeShare: number
  /** fracción de "Sorpresa" (el ganador tenía < UPSET_BELOW) */
  upsetShare: number
  /** 10 bins de 10% sobre p(A) */
  calibration: CalibrationBin[]
  /** 5 bins sobre la prob. del favorito: 50-60 … 90-100 */
  favCalibration: CalibrationBin[]
}

export type ForecastRow = {
  matchId: string
  pA: number
  /** 1 ganó A, 0 ganó B, 0.5 empate */
  y: number
  /** algún jugador estaba en sus primeros `earlyMatches` partidos */
  early: boolean
  trueP?: number
}

export type ForecastEvaluation = {
  all: ForecastMetrics
  /** partidos donde alguno de los 4 estaba en sus primeros 10 */
  early: ForecastMetrics
  /** el resto */
  late: ForecastMetrics
  rows: ForecastRow[]
}

const P_CLIP = 1e-6
const byPlayed = (a: Match, b: Match) =>
  a.date !== b.date ? a.date.localeCompare(b.date) : a.createdAt.localeCompare(b.createdAt)

function bins(points: { p: number; y: number }[], lo: number, hi: number, count: number): CalibrationBin[] {
  const width = (hi - lo) / count
  const out: CalibrationBin[] = Array.from({ length: count }, (_, i) => ({
    lo: lo + i * width,
    hi: lo + (i + 1) * width,
    n: 0,
    meanP: 0,
    observed: 0,
  }))
  for (const { p, y } of points) {
    const i = Math.min(count - 1, Math.max(0, Math.floor((p - lo) / width)))
    out[i].n++
    out[i].meanP += p
    out[i].observed += y
  }
  for (const b of out) {
    if (b.n > 0) {
      b.meanP /= b.n
      b.observed /= b.n
    } else {
      b.meanP = NaN
      b.observed = NaN
    }
  }
  return out
}

export function forecastMetrics(rows: ForecastRow[]): ForecastMetrics {
  const scored = rows.filter((r) => r.y !== 0.5)
  const n = scored.length
  let logLoss = 0
  let brier = 0
  let absDev = 0
  let maxP = 0
  let minWinnerP = 1
  let favDecided = 0
  let favWon = 0
  let favPSum = 0
  let extreme = 0
  let upsets = 0
  const fav: { p: number; y: number }[] = []
  for (const { pA, y } of scored) {
    const p = Math.min(1 - P_CLIP, Math.max(P_CLIP, pA))
    logLoss += -(y * Math.log(p) + (1 - y) * Math.log(1 - p))
    brier += (pA - y) ** 2
    absDev += Math.abs(pA - 0.5)
    const favP = Math.max(pA, 1 - pA)
    maxP = Math.max(maxP, favP)
    const winnerP = y === 1 ? pA : 1 - pA
    minWinnerP = Math.min(minWinnerP, winnerP)
    if (winnerP < UPSET_BELOW) upsets++
    if (favP >= 0.85) extreme++
    // sin favorito (exactamente 50%): cuenta medio ganado, como "nadie"
    const favY = pA === 0.5 ? 0.5 : pA > 0.5 ? y : 1 - y
    fav.push({ p: favP, y: favY })
    if (!isEven(pA)) {
      favDecided++
      favWon += favY
      favPSum += favP
    }
  }
  const favCalibration = bins(fav, 0.5, 1, 5)
  const ece = n > 0 ? favCalibration.reduce((acc, b) => (b.n > 0 ? acc + (b.n / n) * Math.abs(b.meanP - b.observed) : acc), 0) : NaN
  return {
    n,
    logLoss: n > 0 ? logLoss / n : NaN,
    brier: n > 0 ? brier / n : NaN,
    ece,
    meanAbsDev: n > 0 ? absDev / n : NaN,
    maxP: n > 0 ? maxP : NaN,
    minWinnerP: n > 0 ? minWinnerP : NaN,
    favWinRate: favDecided > 0 ? favWon / favDecided : NaN,
    meanFavP: favDecided > 0 ? favPSum / favDecided : NaN,
    extremeShare: n > 0 ? extreme / n : NaN,
    upsetShare: n > 0 ? upsets / n : NaN,
    calibration: bins(
      scored.map((r) => ({ p: r.pA, y: r.y })),
      0,
      1,
      10,
    ),
    favCalibration,
  }
}

/**
 * Reproduce los partidos EN ORDEN y, para cada uno, pide el pronóstico con el
 * estado de la app justo ANTES de jugarlo. Los ratings salen de una sola
 * pasada de computeAll (history de cada jugador, como analysis.ts): son los
 * mismos que daría computeAll sobre el prefijo, sin el costo cuadrático.
 */
export function evaluateForecast(
  matches: Match[],
  forecastFn: ForecastFn,
  opts: { earlyMatches?: number; players?: Player[] } = {},
): ForecastEvaluation {
  const { earlyMatches = 10, players = [] } = opts
  const ordered = [...matches].sort(byPlayed)
  const { stats } = computeAll(players, ordered)

  // rating de cada jugador DESPUÉS de cada partido (por matchId)
  const after = new Map<string, Record<string, Rating>>()
  for (const [id, st] of Object.entries(stats)) {
    for (const h of st.history) {
      let row = after.get(h.matchId)
      if (!row) after.set(h.matchId, (row = {}))
      row[id] = { mu: h.mu, sigma: h.sigma }
    }
  }

  const current: Record<string, Rating> = {}
  const played: Record<string, number> = {}
  for (const id of Object.keys(stats)) {
    current[id] = { mu: DEFAULT_MU, sigma: DEFAULT_SIGMA }
    played[id] = 0
  }

  const rows: ForecastRow[] = []
  ordered.forEach((m, index) => {
    const ids = [...m.teamA, ...m.teamB]
    const ctx: ForecastContext = { match: m, index, ratings: { ...current }, played: { ...played } }
    const pA = forecastFn(
      m.teamA.map((id) => current[id]),
      m.teamB.map((id) => current[id]),
      ctx,
    )
    const w = matchWinner(m.sets)
    const trueP = (m as Partial<SimMatch>).trueP
    rows.push({
      matchId: m.id,
      pA,
      y: w === 'A' ? 1 : w === 'B' ? 0 : 0.5,
      early: ids.some((id) => played[id] < earlyMatches),
      ...(trueP !== undefined ? { trueP } : {}),
    })
    const post = after.get(m.id) ?? {}
    for (const id of ids) {
      if (post[id]) current[id] = post[id]
      played[id]++
    }
  })

  return {
    all: forecastMetrics(rows),
    early: forecastMetrics(rows.filter((r) => r.early)),
    late: forecastMetrics(rows.filter((r) => !r.early)),
    rows,
  }
}

/** el pronóstico perfecto (sabe los niveles reales): la cota de lo alcanzable */
export const oracleForecast: ForecastFn = (_a, _b, ctx) => {
  const p = (ctx.match as Partial<SimMatch>).trueP
  if (p === undefined) throw new Error('oracleForecast: el partido no viene de simulateGroup')
  return p
}

// --- Benchmark ---------------------------------------------------------------

export type BenchmarkRow = {
  forecast: string
  regime: NoiseRegime
  seed: number
  n: number
  logLoss: number
  brier: number
  ece: number
  meanAbsDev: number
  maxP: number
  minWinnerP: number
  favWinRate: number
  meanFavP: number
  extremeShare: number
  upsetShare: number
  earlyN: number
  earlyLogLoss: number
  earlyEce: number
  earlyMeanAbsDev: number
  earlyMaxP: number
  earlyFavWinRate: number
  earlyMeanFavP: number
}

function toRow(forecast: string, regime: NoiseRegime, seed: number, ev: ForecastEvaluation): BenchmarkRow {
  const { all, early } = ev
  return {
    forecast,
    regime,
    seed,
    n: all.n,
    logLoss: all.logLoss,
    brier: all.brier,
    ece: all.ece,
    meanAbsDev: all.meanAbsDev,
    maxP: all.maxP,
    minWinnerP: all.minWinnerP,
    favWinRate: all.favWinRate,
    meanFavP: all.meanFavP,
    extremeShare: all.extremeShare,
    upsetShare: all.upsetShare,
    earlyN: early.n,
    earlyLogLoss: early.logLoss,
    earlyEce: early.ece,
    earlyMeanAbsDev: early.meanAbsDev,
    earlyMaxP: early.maxP,
    earlyFavWinRate: early.favWinRate,
    earlyMeanFavP: early.meanFavP,
  }
}

/**
 * Corre cada pronóstico sobre los mismos grupos simulados (semilla × régimen).
 * Con includeOracle agrega la fila "oracle" (los niveles reales) como cota.
 */
export function benchmarkForecasts(
  forecasts: Record<string, ForecastFn>,
  opts: {
    seeds: number[]
    regimes?: NoiseRegime[]
    nights?: number
    players?: number
    randomPairs?: number
    skillDrift?: number
    includeOracle?: boolean
  },
): BenchmarkRow[] {
  const { seeds, regimes = ['low', 'medium', 'high'], includeOracle = true, ...sim } = opts
  const fns: Record<string, ForecastFn> = includeOracle ? { ...forecasts, oracle: oracleForecast } : forecasts
  const rows: BenchmarkRow[] = []
  for (const regime of regimes) {
    for (const seed of seeds) {
      const matches = simulateGroup({ seed, noise: regime, ...sim })
      for (const [name, fn] of Object.entries(fns)) rows.push(toRow(name, regime, seed, evaluateForecast(matches, fn)))
    }
  }
  return rows
}

type NumericKey = Exclude<keyof BenchmarkRow, 'forecast' | 'regime' | 'seed'>

/** promedio sobre semillas por (pronóstico, régimen); maxP/earlyMaxP = máximo, minWinnerP = mínimo */
export function summarizeBenchmark(rows: BenchmarkRow[]): Omit<BenchmarkRow, 'seed'>[] {
  const groups = new Map<string, BenchmarkRow[]>()
  for (const r of rows) {
    const k = `${r.forecast}\u0000${r.regime}`
    const g = groups.get(k)
    if (g) g.push(r)
    else groups.set(k, [r])
  }
  const out: Omit<BenchmarkRow, 'seed'>[] = []
  for (const g of groups.values()) {
    const agg = (key: NumericKey): number => {
      const vals = g.map((r) => r[key]).filter((v) => Number.isFinite(v))
      if (vals.length === 0) return NaN
      if (key === 'maxP' || key === 'earlyMaxP') return Math.max(...vals)
      if (key === 'minWinnerP') return Math.min(...vals)
      return vals.reduce((a, b) => a + b, 0) / vals.length
    }
    out.push({
      forecast: g[0].forecast,
      regime: g[0].regime,
      n: agg('n'),
      logLoss: agg('logLoss'),
      brier: agg('brier'),
      ece: agg('ece'),
      meanAbsDev: agg('meanAbsDev'),
      maxP: agg('maxP'),
      minWinnerP: agg('minWinnerP'),
      favWinRate: agg('favWinRate'),
      meanFavP: agg('meanFavP'),
      extremeShare: agg('extremeShare'),
      upsetShare: agg('upsetShare'),
      earlyN: agg('earlyN'),
      earlyLogLoss: agg('earlyLogLoss'),
      earlyEce: agg('earlyEce'),
      earlyMeanAbsDev: agg('earlyMeanAbsDev'),
      earlyMaxP: agg('earlyMaxP'),
      earlyFavWinRate: agg('earlyFavWinRate'),
      earlyMeanFavP: agg('earlyMeanFavP'),
    })
  }
  return out
}

/** redondea los números de una tabla para console.table */
export function roundTable<T extends Record<string, unknown>>(rows: T[], digits = 3): Record<string, unknown>[] {
  const f = 10 ** digits
  return rows.map((r) =>
    Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * f) / f : v])),
  )
}
