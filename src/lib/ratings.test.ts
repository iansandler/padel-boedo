import { describe, expect, it } from 'vitest'
import { simulateGroupDetailed } from './forecast.sim'
import { suggestFor4, suggestFor8 } from './matchmaker'
import { computeAll, displayPoints, DEFAULT_MU, DEFAULT_SIGMA, rawWinProbability, winProbability } from './ratings'
import { pairKey, type Match, type Player, type Rating, type SetScore } from './types'

// RNG determinístico para que las simulaciones sean reproducibles
function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** huella corta de un texto (FNV-1a, 32 bits), para comparar salidas enteras */
function fnv1a(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

function mkPlayers(n: number): Player[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: `Jugador ${i}`,
    active: true,
    createdAt: new Date(2025, 0, 1, 0, 0, i).toISOString(),
  }))
}

// Simula un set entre dos parejas dadas sus habilidades "reales".
// La pareja más fuerte gana con probabilidad logística sobre la diferencia.
function simulateSet(skillA: number, skillB: number, rnd: () => number): SetScore {
  const pA = 1 / (1 + Math.pow(10, -(skillA - skillB) / 30))
  const aWins = rnd() < pA
  // margen correlacionado con la diferencia de nivel
  const gap = Math.abs(skillA - skillB)
  const loserGames = Math.max(0, Math.min(5, Math.round(5 - gap / 12 + (rnd() - 0.5) * 3)))
  return aWins ? { a: 6, b: loserGames } : { a: loserGames, b: 6 }
}

function mkMatch(
  i: number,
  teamA: [string, string],
  teamB: [string, string],
  sets: SetScore[],
): Match {
  const day = new Date(2025, 10, 1 + Math.floor(i / 3))
  const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
  return { id: `m${i}`, date, teamA, teamB, sets, createdAt: new Date(2025, 10, 1, 10, 0, i).toISOString() }
}

// Temporada sintética: partidos aleatorios de 4 entre el pool, resultados
// muestreados desde las habilidades reales.
function simulateSeason(
  players: Player[],
  trueSkill: Record<string, number>,
  nMatches: number,
  rnd: () => number,
): Match[] {
  const matches: Match[] = []
  for (let i = 0; i < nMatches; i++) {
    const pool = [...players].sort(() => rnd() - 0.5).slice(0, 4)
    const [a1, a2, b1, b2] = pool.map((p) => p.id)
    const skillA = trueSkill[a1] + trueSkill[a2]
    const skillB = trueSkill[b1] + trueSkill[b2]
    const nSets = 2 + (rnd() < 0.5 ? 1 : 0)
    const sets = Array.from({ length: nSets }, () => simulateSet(skillA, skillB, rnd))
    matches.push(mkMatch(i, [a1, a2], [b1, b2], sets))
  }
  return matches
}

describe('motor de rating', () => {
  it('todos arrancan exactamente en 1000 puntos', () => {
    expect(displayPoints({ mu: DEFAULT_MU, sigma: DEFAULT_SIGMA })).toBe(1000)
  })

  it('recupera el orden real de habilidad tras una temporada simulada', () => {
    const rnd = mulberry32(42)
    const players = mkPlayers(8)
    // habilidades reales bien separadas
    const trueSkill: Record<string, number> = {}
    players.forEach((p, i) => (trueSkill[p.id] = 20 + i * 8))

    const matches = simulateSeason(players, trueSkill, 120, rnd)
    const { stats } = computeAll(players, matches)

    const byPoints = [...players].sort((a, b) => stats[b.id].points - stats[a.id].points)
    const byTruth = [...players].sort((a, b) => trueSkill[b.id] - trueSkill[a.id])

    // correlación de Spearman entre ranking estimado y real
    const n = players.length
    let sumD2 = 0
    for (const p of players) {
      const d = byPoints.indexOf(p) - byTruth.indexOf(p)
      sumD2 += d * d
    }
    const spearman = 1 - (6 * sumD2) / (n * (n * n - 1))
    expect(spearman).toBeGreaterThan(0.8)

    // el mejor real termina en el top 2, el peor real en el fondo
    expect(byPoints.slice(0, 2)).toContain(byTruth[0])
    expect(byPoints.slice(-2)).toContain(byTruth[n - 1])
  })

  it('caso carreo: el débil que solo gana con el crack no supera a los del medio', () => {
    const rnd = mulberry32(7)
    const players = mkPlayers(6)
    const [crack, w, m1, m2, m3, m4] = players.map((p) => p.id)
    // crack+débil (120) le gana a dos medios (~102): la pareja carreada gana,
    // como en el caso real que motiva este test
    const trueSkill: Record<string, number> = {
      [crack]: 90,
      [w]: 30,
      [m1]: 52,
      [m2]: 52,
      [m3]: 50,
      [m4]: 50,
    }

    // El débil juega seguido con el crack (y esa pareja suele ganar: carreo),
    // pero como en el grupo real las parejas rotan, también juega a veces con
    // un medio (y ahí suele perder): esa es la evidencia que desambigua.
    type Spec = { teamA: [string, string]; teamB: [string, string] }
    const specs: Spec[] = []
    for (let k = 0; k < 12; k++) {
      const opps = [m1, m2, m3, m4].sort(() => rnd() - 0.5).slice(0, 2) as [string, string]
      specs.push({ teamA: [crack, w], teamB: opps })
    }
    for (let k = 0; k < 6; k++) {
      const mids = [m1, m2, m3, m4].sort(() => rnd() - 0.5)
      specs.push({ teamA: [w, mids[0]], teamB: [mids[1], mids[2]] as [string, string] })
    }
    // Los del medio también juegan entre sí (evidencia independiente)
    for (let k = 0; k < 12; k++) {
      const four = [m1, m2, m3, m4].sort(() => rnd() - 0.5)
      specs.push({ teamA: [four[0], four[1]], teamB: [four[2], four[3]] })
    }
    specs.sort(() => rnd() - 0.5) // cronograma intercalado, como en la vida real
    const matches: Match[] = specs.map((s, i) => {
      const skillA = trueSkill[s.teamA[0]] + trueSkill[s.teamA[1]]
      const skillB = trueSkill[s.teamB[0]] + trueSkill[s.teamB[1]]
      const sets = Array.from({ length: 3 }, () => simulateSet(skillA, skillB, rnd))
      return mkMatch(i, s.teamA, s.teamB, sets)
    })

    const { stats } = computeAll(players, matches)

    // el crack queda arriba de todos
    for (const other of [w, m1, m2, m3, m4]) {
      expect(stats[crack].points).toBeGreaterThan(stats[other].points)
    }
    // el débil, a pesar de ganar casi siempre, NO queda 2do: su mu queda por
    // debajo del promedio de los del medio (el mérito se lo lleva el crack)
    const midAvgMu = (stats[m1].rating.mu + stats[m2].rating.mu + stats[m3].rating.mu + stats[m4].rating.mu) / 4
    expect(stats[w].rating.mu).toBeLessThan(midAvgMu)
  })

  it('editar/borrar: recomputar sin un partido equivale a no haberlo cargado', () => {
    const rnd = mulberry32(99)
    const players = mkPlayers(6)
    const trueSkill: Record<string, number> = {}
    players.forEach((p, i) => (trueSkill[p.id] = 30 + i * 10))
    const matches = simulateSeason(players, trueSkill, 30, rnd)

    const withoutLast = computeAll(players, matches.slice(0, -1))
    const addedThenRemoved = computeAll(
      players,
      [...matches].filter((m) => m.id !== matches[matches.length - 1].id),
    )
    for (const p of players) {
      expect(addedThenRemoved.stats[p.id].points).toBe(withoutLast.stats[p.id].points)
      expect(addedThenRemoved.stats[p.id].matches).toBe(withoutLast.stats[p.id].matches)
    }
  })

  it('sets empatados (sin terminar) no rompen y cuentan como empate', () => {
    const players = mkPlayers(4)
    const [a, b, c, d] = players.map((p) => p.id)
    const m = mkMatch(0, [a, b], [c, d], [{ a: 4, b: 4 }])
    const { stats } = computeAll(players, [m])
    expect(stats[a].draws).toBe(1)
    expect(stats[c].draws).toBe(1)
    expect(Number.isFinite(stats[a].points)).toBe(true)
  })

  it('el orden cronológico manda, no el orden de carga', () => {
    const players = mkPlayers(4)
    const [a, b, c, d] = players.map((p) => p.id)
    const m1 = { ...mkMatch(0, [a, b], [c, d], [{ a: 6, b: 2 }]), date: '2025-11-01' }
    const m2 = { ...mkMatch(1, [a, c], [b, d], [{ a: 6, b: 4 }]), date: '2025-11-08' }
    const r1 = computeAll(players, [m1, m2])
    const r2 = computeAll(players, [m2, m1])
    for (const p of players) expect(r1.stats[p.id].points).toBe(r2.stats[p.id].points)
  })

  it('calibrar el pronóstico no tocó el ranking: puntos, mu y sigma idénticos a antes del cambio', () => {
    // historia fija de 60 jueves con parejas al azar (no pasa por el armador ni
    // por el pronóstico). Si cambia el simulador, regenerar los valores de abajo.
    const { players, matches } = simulateGroupDetailed({ seed: 42, nights: 60, noise: 'medium', randomPairs: 1 })
    expect(fnv1a(JSON.stringify(matches))).toBe('e47df53c')
    const { stats } = computeAll(players, matches)
    // tomados con el código ANTERIOR (winProbability = predictWin crudo de openskill)
    const before: Record<string, [points: number, matches: number, mu: number, sigma: number]> = {
      p0: [1278, 33, 21.81684239986164, 3.565264557724678],
      p1: [1562, 29, 34.68081166464535, 4.072402162394329],
      p2: [1366, 39, 24.955372347459928, 3.444130187731981],
      p3: [1334, 35, 23.536495098190112, 3.398382740364396],
      p4: [1155, 23, 17.873745269651977, 3.896108682568674],
      p5: [1132, 25, 17.235115322075977, 3.990266047200787],
      p6: [1351, 32, 25.288470783749393, 3.755346244345997],
      p7: [1335, 24, 25.994509277977784, 4.195491088738427],
    }
    for (const [id, [points, played, mu, sigma]] of Object.entries(before)) {
      expect(stats[id].points).toBe(points)
      expect(stats[id].matches).toBe(played)
      expect(stats[id].rating.mu).toBe(mu)
      expect(stats[id].rating.sigma).toBe(sigma)
    }
    // y la evolución entera (mu, sigma y puntos después de cada partido), idéntica
    expect(fnv1a(JSON.stringify(Object.values(stats).map((s) => s.history)))).toBe('9fea0937')
  })
})

describe('pronóstico', () => {
  const r = (mu: number, sigma: number): Rating => ({ mu, sigma })

  it('50% entre iguales, simétrico, y sin los 95-99% de la escala cruda', () => {
    const fresh = r(DEFAULT_MU, DEFAULT_SIGMA)
    expect(winProbability([fresh, fresh], [fresh, fresh])).toBe(0.5)
    const strong = [r(32, 2.5), r(30, 2.5)]
    const weak = [r(20, 2.5), r(18, 2.5)]
    expect(rawWinProbability(strong, weak)).toBeGreaterThan(0.99)
    const p = winProbability(strong, weak)
    expect(p).toBeGreaterThan(0.6)
    expect(p).toBeLessThan(0.75)
    expect(p + winProbability(weak, strong)).toBeCloseTo(1, 12)
  })

  it('con jugadores calibrando (sigma alto), la misma diferencia queda más cerca de 50%', () => {
    const calibrated = winProbability([r(32, 2.5), r(30, 2.5)], [r(20, 2.5), r(18, 2.5)])
    const calibrating = winProbability([r(32, 7), r(30, 7)], [r(20, 7), r(18, 7)])
    expect(calibrating).toBeGreaterThan(0.5)
    expect(calibrating).toBeLessThan(calibrated)
  })
})

describe('matchmaker', () => {
  it('con 4 jugadores devuelve las 3 particiones y la mejor es la más equilibrada', () => {
    const players = mkPlayers(4)
    const ids = players.map((p) => p.id)
    // dos fuertes y dos débiles: lo más parejo es fuerte+débil vs fuerte+débil
    const ratings = {
      [ids[0]]: { mu: 35, sigma: 2 },
      [ids[1]]: { mu: 34, sigma: 2 },
      [ids[2]]: { mu: 16, sigma: 2 },
      [ids[3]]: { mu: 15, sigma: 2 },
    }
    const options = suggestFor4(ids, ratings, {})
    expect(options).toHaveLength(3)
    const best = options[0]
    const bestTeams = [best.teamA, best.teamB].map((t) => t.map((id) => ratings[id].mu).sort())
    // cada pareja debe mezclar un fuerte con un débil
    for (const t of bestTeams) {
      expect(Math.min(...t)).toBeLessThan(20)
      expect(Math.max(...t)).toBeGreaterThan(30)
    }
    expect(Math.abs(best.pWinA - 0.5)).toBeLessThan(0.15)
  })

  it('con 8 jugadores arma 2 canchas sin repetir jugadores', () => {
    const players = mkPlayers(8)
    const ids = players.map((p) => p.id)
    const ratings = Object.fromEntries(ids.map((id, i) => [id, { mu: 15 + i * 3, sigma: 3 }]))
    const options = suggestFor8(ids, ratings, {}, 'parejas')
    expect(options.length).toBeGreaterThan(0)
    for (const opt of options) {
      const used = [
        ...opt.courts[0].teamA,
        ...opt.courts[0].teamB,
        ...opt.courts[1].teamA,
        ...opt.courts[1].teamB,
      ]
      expect(new Set(used).size).toBe(8)
    }
  })

  it('penaliza parejas muy repetidas ante equilibrio similar', () => {
    const ids = ['x1', 'x2', 'x3', 'x4']
    // todos idénticos: sin historial, las 3 opciones empatan
    const ratings = Object.fromEntries(ids.map((id) => [id, { mu: 25, sigma: 3 }]))
    const repeated = { [`x1|x2`]: 5, [`x3|x4`]: 5 }
    const options = suggestFor4(ids, ratings, repeated)
    // la opción x1+x2 vs x3+x4 (muy repetida) no debe salir recomendada
    const best = options[0]
    const bestKey = [best.teamA, best.teamB]
      .map((t) => [...t].sort().join('|'))
      .sort()
      .join('~')
    expect(bestKey).not.toBe('x1|x2~x3|x4')
  })

  it('muestra el % calibrado pero elige con la escala del ranking (las mismas sugerencias que antes)', () => {
    const ids = ['a', 'b', 'c', 'd']
    const ratings = { a: { mu: 30, sigma: 3 }, b: { mu: 28, sigma: 3 }, c: { mu: 22, sigma: 3 }, d: { mu: 20, sigma: 3 } }
    // a+d vs b+c es 50-50 pero las dos parejas ya jugaron 3 veces; a+c vs b+d
    // es 68-32 en la escala cruda (~53-47 calibrado). Con la escala cruda la
    // repetición sigue siendo solo un desempate: gana el 50-50, como siempre.
    const options = suggestFor4(ids, ratings, { [pairKey('a', 'd')]: 3, [pairKey('b', 'c')]: 3 })
    const key = (o: (typeof options)[number]) => [pairKey(...o.teamA), pairKey(...o.teamB)].sort().join('~')
    expect(key(options[0])).toBe('a|d~b|c')
    const second = options.find((o) => key(o) === 'a|c~b|d')!
    const ra = second.teamA.map((id) => ratings[id as keyof typeof ratings])
    const rb = second.teamB.map((id) => ratings[id as keyof typeof ratings])
    expect(second.pWinA).toBe(winProbability(ra, rb))
    expect(Math.abs(second.pWinA - 0.5)).toBeLessThan(0.05)
    expect(second.balance).toBeCloseTo(1 - 2 * Math.abs(rawWinProbability(ra, rb) - 0.5), 12)
  })
})
