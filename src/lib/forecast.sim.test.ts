import { describe, expect, it } from 'vitest'
import {
  benchmarkForecasts,
  evaluateForecast,
  forecastMetrics,
  matchWinProbability,
  NOISE_REGIMES,
  oracleForecast,
  roundTable,
  simulateGroup,
  simulateGroupDetailed,
  summarizeBenchmark,
  type ForecastContext,
  type NoiseRegime,
  type SimMatch,
} from './forecast.sim'
import { computeAll, rawWinProbability, winProbability } from './ratings'
import { scoreWarning } from './score'
import { matchWinner } from './types'

describe('simulador del grupo', () => {
  it('es determinístico por semilla', () => {
    const a = simulateGroup({ seed: 5, nights: 30 })
    const b = simulateGroup({ seed: 5, nights: 30 })
    const c = simulateGroup({ seed: 6, nights: 30 })
    expect(a).toEqual(b)
    expect(a).not.toEqual(c)
  })

  it('arma partidos válidos: 4 distintos, al mejor de 3, sets que terminan', () => {
    const { players, matches } = simulateGroupDetailed({ seed: 11, nights: 60, noise: 'high' })
    expect(players).toHaveLength(8)
    expect(matches).toHaveLength(60)
    const seen = new Set<string>()
    for (const m of matches) {
      expect(new Set([...m.teamA, ...m.teamB]).size).toBe(4)
      expect(m.sets.length === 2 || m.sets.length === 3).toBe(true)
      expect(scoreWarning(m.sets)).toBeNull()
      const w = matchWinner(m.sets)
      expect(w).not.toBe('draw')
      const setsOfWinner = m.sets.filter((s) => (w === 'A' ? s.a > s.b : s.b > s.a)).length
      expect(setsOfWinner).toBe(2)
      for (const id of [...m.teamA, ...m.teamB]) seen.add(id)
      expect(m.trueP).toBeGreaterThan(0)
      expect(m.trueP).toBeLessThan(1)
    }
    expect(seen.size).toBe(8) // la rotación hace jugar a todos
  })

  it('regímenes de azar plausibles para pádel amateur (pareja 1σ mejor)', () => {
    const low = matchWinProbability(1, 'low')
    const med = matchWinProbability(1, 'medium')
    const high = matchWinProbability(1, 'high')
    expect(low).toBeGreaterThan(0.8)
    expect(low).toBeLessThan(0.9)
    expect(med).toBeGreaterThanOrEqual(0.7)
    expect(med).toBeLessThanOrEqual(0.75)
    expect(high).toBeGreaterThan(0.58)
    expect(high).toBeLessThan(0.68)
    expect(matchWinProbability(0, 'medium')).toBeCloseTo(0.5, 10)
    expect(matchWinProbability(-1, NOISE_REGIMES.medium)).toBeCloseTo(1 - med, 10)
  })

  it('la frecuencia simulada coincide con la prob. del oráculo', () => {
    // muchos partidos con parejas al azar: lo que gana A ≈ promedio de trueP
    const ms = simulateGroup({ seed: 3, nights: 400, randomPairs: 1 })
    const wins = ms.filter((m) => matchWinner(m.sets) === 'A').length / ms.length
    const expected = ms.reduce((acc, m) => acc + m.trueP, 0) / ms.length
    expect(Math.abs(wins - expected)).toBeLessThan(0.06)
  })
})

describe('evaluateForecast', () => {
  it('usa el rating de ANTES de cada partido (igual que computeAll sobre el prefijo)', () => {
    const { players, matches } = simulateGroupDetailed({ seed: 21, nights: 40 })
    const seen: ForecastContext[] = []
    evaluateForecast(matches, (a, b, ctx) => {
      seen.push(ctx)
      return winProbability(a, b)
    })
    for (const i of [0, 1, 7, 20, 39]) {
      const prefix = computeAll(players, matches.slice(0, i))
      const ctx = seen[i]
      expect(ctx.match.id).toBe(matches[i].id)
      for (const id of [...ctx.match.teamA, ...ctx.match.teamB]) {
        expect(ctx.ratings[id].mu).toBeCloseTo(prefix.ratings[id].mu, 12)
        expect(ctx.ratings[id].sigma).toBeCloseTo(prefix.ratings[id].sigma, 12)
        expect(ctx.played[id]).toBe(prefix.stats[id].matches)
      }
    }
  })

  it('el oráculo está bien calibrado y le gana al azar puro', () => {
    const ms = simulateGroup({ seed: 8, nights: 300 })
    const oracle = evaluateForecast(ms, oracleForecast)
    const coin = evaluateForecast(ms, () => 0.5)
    expect(oracle.all.logLoss).toBeLessThan(coin.all.logLoss)
    expect(coin.all.logLoss).toBeCloseTo(Math.log(2), 10)
    expect(oracle.all.ece).toBeLessThan(0.08)
  }, 30_000)

  // semillas 6-8: fuera de las que se usaron para ajustar FORECAST_SCALE (1-5)
  it('el pronóstico de la app está calibrado; la escala cruda del ranking no (3 semillas × 3 regímenes)', () => {
    const t0 = Date.now()
    const rows = benchmarkForecasts({ crudo: rawWinProbability, app: winProbability }, { seeds: [6, 7, 8] })
    const summary = summarizeBenchmark(rows)
    console.table(roundTable(summary))
    console.log(`benchmark: ${Date.now() - t0} ms`)

    expect(rows).toHaveLength(3 * 3 * 3) // regímenes × semillas × (crudo + app + oracle)
    for (const r of rows) expect(Number.isFinite(r.logLoss)).toBe(true)
    const of = (name: string) => summary.filter((s) => s.forecast === name)
    const raw = of('crudo')
    const oracle = of('oracle')

    // lo que vio el dueño con la escala del ranking tal cual: 95%+, y el
    // favorito gana bastante menos de lo que se le daba
    expect(Math.max(...raw.map((s) => s.maxP))).toBeGreaterThan(0.95)
    for (const s of raw) expect(s.meanFavP - s.favWinRate).toBeGreaterThan(0.05)

    for (const s of of('app')) {
      const r = raw.find((x) => x.regime === s.regime)!
      const o = oracle.find((x) => x.regime === s.regime)!
      expect(s.maxP).toBeLessThan(0.95) // nada de 99%
      expect(s.extremeShare).toBeLessThan(0.03) // 85%+ es raro
      expect(s.minWinnerP).toBeGreaterThan(0.1) // nunca más "ganaron con 1%"
      // lo que se le da al favorito ≈ lo que gana (un solo parámetro para los
      // 3 niveles de azar: algo corto con poco azar, algo largo con mucho)
      expect(Math.abs(s.meanFavP - s.favWinRate)).toBeLessThan(0.1)
      expect(s.logLoss).toBeLessThan(r.logLoss - 0.1)
      expect(s.logLoss).toBeGreaterThan(o.logLoss) // no sabe más que los niveles reales
      // con alguno calibrando, el pronóstico queda más cerca de 50%
      expect(s.earlyMeanAbsDev).toBeLessThan(s.meanAbsDev)
    }
    const app = of('app')
    expect(app.reduce((acc, s) => acc + s.logLoss, 0) / app.length).toBeLessThan(Math.log(2)) // mejor que 50% fijo
  }, 60_000)

  it('calibrado en un grupo nuevo (20 jueves, como el real hoy): lo que se le da al favorito ≈ lo que gana (±10 puntos)', () => {
    const groups: SimMatch[][] = []
    for (const noise of ['low', 'medium', 'high'] as NoiseRegime[])
      for (let seed = 100; seed < 130; seed++) groups.push(simulateGroup({ seed, noise, nights: 20 }))
    const pooled = (fn: typeof winProbability) => forecastMetrics(groups.flatMap((ms) => evaluateForecast(ms, fn).rows))
    const app = pooled(winProbability)
    const raw = pooled(rawWinProbability)
    // bins de 10 puntos sobre la prob. del favorito (50-60%, 60-70%, …), los que tienen 100+ partidos
    const worstBin = (m: typeof app) =>
      Math.max(...m.favCalibration.filter((b) => b.n >= 100).map((b) => Math.abs(b.meanP - b.observed)))

    expect(app.n).toBe(3 * 30 * 20)
    expect(worstBin(app)).toBeLessThan(0.1)
    expect(worstBin(raw)).toBeGreaterThan(0.2) // la escala cruda: 85-95% que ganan ~55%
    expect(app.maxP).toBeLessThan(0.9)
    expect(app.logLoss).toBeLessThan(Math.log(2))
    expect(app.logLoss).toBeLessThan(raw.logLoss - 0.05)
  }, 30_000)
})
