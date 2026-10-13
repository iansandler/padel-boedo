import { byWinRate, MIN_TOGETHER, pairRecords } from './analysis'
import { matchWinner, type Match, type Player, type PlayerStats } from './types'

// Insignias: pocas y con criterio fijo, de lo que ya sabemos de los partidos.
// Las tiene quien está arriba HOY (rachas actuales, no récords históricos) y
// empatados la comparten. Solo jugadores activos que ya jugaron.

export type BadgeKey = 'racha' | 'presente' | 'dupla'

export type Badge = {
  key: BadgeKey
  title: string
  detail: string
  /** el número de la insignia: partidos ganados seguidos · fechas seguidas · ganados con la dupla */
  value: number
}

export const BADGE_TITLE: Record<BadgeKey, string> = {
  racha: 'En racha',
  presente: 'Presente',
  dupla: 'Mejor dupla',
}

/** mínimos para que la insignia signifique algo (ganar uno no es racha) */
export const MIN_RACHA = 2
export const MIN_PRESENTE = 3

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** el más nuevo primero, en el mismo orden en que computeAll los juega (fecha y después carga) */
const byPlayedDesc = (a: Match, b: Match) =>
  a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt.localeCompare(a.createdAt)

/** empates desde su última derrota (los que stats.streak deja pasar sin cortar la racha) */
function drawsSinceLastLoss(id: string, newestFirst: Match[]): number {
  let draws = 0
  for (const m of newestFirst) {
    const inA = m.teamA.includes(id)
    if (!inA && !m.teamB.includes(id)) continue
    const w = matchWinner(m.sets)
    if (w === 'draw') draws++
    else if ((w === 'A') !== inA) break // perdió: ahí empezó la racha
  }
  return draws
}

/** fechas seguidas que jugó cada uno, contando desde la última fecha con partidos */
export function presentRuns(matches: Match[]): Record<string, number> {
  const byDate = new Map<string, Set<string>>()
  for (const m of matches) {
    const set = byDate.get(m.date) ?? new Set<string>()
    for (const id of [...m.teamA, ...m.teamB]) set.add(id)
    byDate.set(m.date, set)
  }
  // de la fecha más nueva para atrás
  const played = [...byDate.entries()].sort((x, y) => y[0].localeCompare(x[0])).map(([, ids]) => ids)
  const runs: Record<string, number> = {}
  for (const id of new Set(played.flatMap((s) => [...s]))) {
    // se corta en la primera fecha que no jugó
    const n = played.findIndex((s) => !s.has(id))
    runs[id] = n === -1 ? played.length : n
  }
  return runs
}

export function computeBadges(
  players: Player[],
  matches: Match[],
  stats: Record<string, PlayerStats>,
): Record<string, Badge[]> {
  const eligible = players.filter((p) => p.active && (stats[p.id]?.matches ?? 0) > 0)
  const ids = new Set(eligible.map((p) => p.id))
  const names = Object.fromEntries(players.map((p) => [p.id, p.name]))
  const out: Record<string, Badge[]> = {}
  const give = (id: string, b: Badge) => (out[id] ??= []).push(b)

  /** todos los que comparten el valor más alto (si llega al mínimo) */
  const leaders = (value: (id: string) => number, min: number): { id: string; n: number }[] => {
    const all = eligible.map((p) => ({ id: p.id, n: value(p.id) }))
    const top = Math.max(0, ...all.map((x) => x.n))
    return top >= min ? all.filter((x) => x.n === top) : []
  }

  // la racha ganadora ACTUAL (stats.streak: >0 ganando, los empates no la cortan).
  // Si en el medio hubo un empate, "ganó sus últimos N" sería mentira: se dice cómo es
  const newest = [...matches].sort(byPlayedDesc)
  for (const { id, n } of leaders((id) => Math.max(0, stats[id].streak), MIN_RACHA)) {
    const d = drawsSinceLastLoss(id, newest)
    give(id, {
      key: 'racha',
      title: BADGE_TITLE.racha,
      detail:
        d === 0
          ? `Ganó sus últimos ${n} partidos`
          : `Lleva ${plural(n, 'ganado', 'ganados')} y ${plural(d, 'empate', 'empates')} sin perder`,
      value: n,
    })
  }

  const runs = presentRuns(matches)
  for (const { id, n } of leaders((id) => runs[id] ?? 0, MIN_PRESENTE))
    give(id, {
      key: 'presente',
      title: BADGE_TITLE.presente,
      detail: `Jugó las últimas ${n} fechas seguidas`,
      value: n,
    })

  // la dupla: las dos personas activas, 2+ partidos juntos y récord ganador
  // (una "mejor dupla" que perdió más de lo que ganó no tendría sentido)
  const pairs = Object.values(pairRecords(matches))
    .filter((p) => ids.has(p.pair[0]) && ids.has(p.pair[1]))
    .filter((p) => p.matches >= MIN_TOGETHER && p.wins > p.losses)
    .sort(byWinRate)
  const best = pairs[0]
  if (best) {
    const tied = pairs.filter((p) => byWinRate(p, best) === 0)
    // alguien puede estar en dos duplas empatadas: una sola insignia, con los dos nombres
    const partnersOf = new Map<string, string[]>()
    for (const p of tied) {
      const [a, b] = p.pair
      partnersOf.set(a, [...(partnersOf.get(a) ?? []), names[b] ?? '?'])
      partnersOf.set(b, [...(partnersOf.get(b) ?? []), names[a] ?? '?'])
    }
    const record = `${plural(best.wins, 'ganado', 'ganados')} de ${best.matches}`
    for (const [id, partners] of partnersOf)
      give(id, {
        key: 'dupla',
        title: BADGE_TITLE.dupla,
        detail:
          partners.length === 1
            ? `Con ${partners[0]}: ${record}`
            : `Con ${partners.join(' y con ')}: ${record} con cada uno`,
        value: best.wins,
      })
  }

  return out
}
