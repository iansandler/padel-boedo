import { byWinRate, MIN_TOGETHER, pairRecords } from './analysis'
import { matchesOfNight } from './night'
import {
  effectiveDate,
  matchWinner,
  type Match,
  type PadelEvent,
  type Player,
  type PlayerStats,
  type Signup,
} from './types'

// Insignias: pocas y con criterio fijo, de lo que ya sabemos de los partidos.
// Las tiene quien está arriba HOY (rachas actuales, no récords históricos) y
// empatados la comparten. Solo jugadores activos que ya jugaron.

export type BadgeKey = 'racha' | 'presente' | 'dupla'

export type Badge = {
  key: BadgeKey
  title: string
  detail: string
  /** el número de la insignia: partidos ganados seguidos · fechas del abono seguidas · ganados con la dupla */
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

/** de la tanda más nueva para atrás: cuántas seguidas jugó cada uno (se corta en la primera que faltó) */
function runsFrom(newestFirst: Set<string>[]): Record<string, number> {
  const runs: Record<string, number> = {}
  for (const id of new Set(newestFirst.flatMap((s) => [...s]))) {
    const n = newestFirst.findIndex((s) => !s.has(id))
    runs[id] = n === -1 ? newestFirst.length : n
  }
  return runs
}

/** las fechas del abono y sus inscripciones: de ahí sale "Presente" */
export type NightsData = { events: PadelEvent[]; signups: Signup[] }

/**
 * Fechas del ABONO seguidas que jugó cada uno, desde la última jugada para
 * atrás. Cuenta noches (fechas del abono cerradas como jugadas), no días con
 * partidos: un partido extra del sábado no es una fecha, y antes le cortaba la
 * racha a quien venía jugando todos los jueves pero no fue ese sábado.
 * - jugada en otra cancha: cuenta igual (se jugó)
 * - suspendida: no cuenta ni corta
 * - quién jugó: las inscripciones marcadas "jugó"; si la noche quedó cerrada
 *   sin ninguna, los del partido de esa noche; si tampoco hay, no se sabe
 *   quién fue y no le corta la racha a nadie
 */
export function presentRuns(events: PadelEvent[], signups: Signup[], matches: Match[] = []): Record<string, number> {
  const nights = events
    .filter((e) => e.kind === 'abono' && e.status === 'jugada')
    .sort((a, b) => effectiveDate(b).localeCompare(effectiveDate(a)) || b.date.localeCompare(a.date))
  const played: Set<string>[] = []
  for (const e of nights) {
    const ids = new Set(signups.filter((s) => s.eventId === e.id && s.status === 'jugo').map((s) => s.playerId))
    if (ids.size === 0) for (const m of matchesOfNight(e, matches)) for (const id of [...m.teamA, ...m.teamB]) ids.add(id)
    if (ids.size > 0) played.push(ids)
  }
  return runsFrom(played)
}

/**
 * Como se contaba antes: días con partidos, de cualquier tipo. Queda solo para
 * quien todavía llama a computeBadges sin las fechas del abono.
 */
export function matchDayRuns(matches: Match[]): Record<string, number> {
  const byDate = new Map<string, Set<string>>()
  for (const m of matches) {
    const set = byDate.get(m.date) ?? new Set<string>()
    for (const id of [...m.teamA, ...m.teamB]) set.add(id)
    byDate.set(m.date, set)
  }
  return runsFrom([...byDate.entries()].sort((x, y) => y[0].localeCompare(x[0])).map(([, ids]) => ids))
}

export function computeBadges(
  players: Player[],
  matches: Match[],
  stats: Record<string, PlayerStats>,
  /** las fechas del abono (para "Presente"); sin esto se cuenta por días con partidos, como antes */
  nights?: NightsData,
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

  const runs = nights ? presentRuns(nights.events, nights.signups, matches) : matchDayRuns(matches)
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
