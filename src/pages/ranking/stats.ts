import { joinNames } from '../../lib/format'
import { monthOf, type Match, type Player, type PlayerStats } from '../../lib/types'

// Cálculos de presentación del área Ranking (sin React).

const byName = (a: Player, b: Player) => a.name.localeCompare(b.name, 'es')

/** jugadores activos con partidos, de más a menos puntos (la tabla visible) */
export function rankedPlayers(players: Player[], stats: Record<string, PlayerStats>): Player[] {
  return players
    .filter((p) => p.active && (stats[p.id]?.matches ?? 0) > 0)
    .sort((a, b) => stats[b.id].points - stats[a.id].points || byName(a, b))
}

/**
 * posición de cada uno en la tabla (ya ordenada): empatados en puntos comparten
 * el puesto ("1, 1, 3"). Pasa seguido con parejas fijas que siempre juegan juntas.
 */
export function positions(ranked: Player[], stats: Record<string, PlayerStats>): Record<string, number> {
  const out: Record<string, number> = {}
  ranked.forEach((p, i) => {
    const prev = ranked[i - 1]
    out[p.id] = prev && stats[prev.id].points === stats[p.id].points ? out[prev.id] : i + 1
  })
  return out
}

/** activos que todavía no jugaron, por nombre */
export function playersWithoutMatches(players: Player[], stats: Record<string, PlayerStats>): Player[] {
  return players.filter((p) => p.active && (stats[p.id]?.matches ?? 0) === 0).sort(byName)
}

export function activeByName(players: Player[]): Player[] {
  return players.filter((p) => p.active).sort(byName)
}

/** % de partidos ganados, redondeado */
export function winPct(st: Pick<PlayerStats, 'wins' | 'matches'>): number {
  return st.matches > 0 ? Math.round((st.wins / st.matches) * 100) : 0
}

export function nameMap(players: Player[]): Record<string, string> {
  return Object.fromEntries(players.map((p) => [p.id, p.name]))
}

/** "Ian y Lucas" */
export function pairName(team: readonly string[], names: Record<string, string>): string {
  return joinNames(team.map((id) => names[id] ?? '?'))
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/** más nuevo primero (mismo día: el último cargado arriba) */
export function newestFirst(a: Match, b: Match): number {
  return a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt.localeCompare(a.createdAt)
}

/** partidos (ya ordenados) agrupados por mes, en el mismo orden */
export function byMonth(matches: Match[]): { month: string; matches: Match[] }[] {
  const groups: { month: string; matches: Match[] }[] = []
  for (const m of matches) {
    const month = monthOf(m.date)
    const last = groups[groups.length - 1]
    if (last && last.month === month) last.matches.push(m)
    else groups.push({ month, matches: [m] })
  }
  return groups
}

export type Record3 = { matches: number; wins: number; losses: number; draws: number }

/** "5-1" (o "5-1-1" con empates) */
export function recordText(r: Record3): string {
  return r.draws > 0 ? `${r.wins}-${r.losses}-${r.draws}` : `${r.wins}-${r.losses}`
}

/** partidos compartidos mínimos para que la química signifique algo */
const MIN_SHARED = 2

type Pick3 = { id: string; rec: Record3 } | null

/**
 * Química de un jugador:
 * - mejor compañero: el de más % ganado juntos (con al menos un triunfo)
 * - rival favorito: al que más le gana (más de la mitad)
 * - rival más difícil: contra el que más pierde (menos de la mitad)
 */
export function chemistry(st: PlayerStats): { partner: Pick3; favorite: Pick3; hardest: Pick3 } {
  // un empate vale medio: 0-0-2 contra alguien no lo vuelve "rival más difícil"
  const rate = (r: Record3) => (r.wins + r.draws / 2) / r.matches
  const eligible = (rec: Record<string, Record3>) =>
    Object.entries(rec)
      .filter(([, r]) => r.matches >= MIN_SHARED)
      .map(([id, rec]) => ({ id, rec }))
  const top = (list: { id: string; rec: Record3 }[]) =>
    [...list].sort((x, y) => rate(y.rec) - rate(x.rec) || y.rec.matches - x.rec.matches)[0] ?? null
  const bottom = (list: { id: string; rec: Record3 }[]) =>
    [...list].sort((x, y) => rate(x.rec) - rate(y.rec) || y.rec.matches - x.rec.matches)[0] ?? null

  const partner = top(eligible(st.partners).filter((p) => p.rec.wins > 0))
  const rivals = eligible(st.opponents)
  const favorite = top(rivals.filter((r) => rate(r.rec) > 0.5))
  const hardest = bottom(rivals.filter((r) => rate(r.rec) < 0.5))
  return { partner, favorite, hardest }
}

/** nota del grupo: promedio de todas las noches, ponderado por cantidad de votos */
export function groupScore(
  summary: { playerId: string; avg: number; votes: number }[],
  playerId: string,
): number | null {
  const mine = summary.filter((v) => v.playerId === playerId)
  const votes = mine.reduce((a, v) => a + v.votes, 0)
  if (votes === 0) return null
  return mine.reduce((a, v) => a + v.avg * v.votes, 0) / votes
}
