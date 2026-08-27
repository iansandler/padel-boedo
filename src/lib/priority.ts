import { monthOf, type PadelEvent, type Pair, type Signup } from './types'

// ============================================================
// Prioridad de cupos del jueves — reglas definidas por el grupo (26/08/2026):
//
// La fila se ordena LEXICOGRÁFICAMENTE (cada criterio solo desempata al anterior):
//   0. Abonados del mes antes que invitados.
//   1. Día de confirmación (escalón duro): quien confirmó el lunes va antes
//      que quien confirmó el martes, etc. Confirmar antes del lunes = lunes.
//   2. Menos partidos jugados en el mes calendario.
//   3. Menor penalización activa por bajarse tras confirmar (decae en semanas;
//      mismo día del partido pesa más; no-show lo máximo, decae más lento).
//   4. Mejor ranking (puntos del ranking deportivo).
//   5. Quien confirmó antes (timestamp).
//
// Modo PAREJAS FIJAS (si el mes define parejas): el cupo se asigna por pareja
// completa (ambos confirmaron); entran las 2 parejas que menos jugaron juntas
// en el mes; los lugares que sobren se llenan con sueltos por prioridad
// individual. Las reglas deciden: no existe reordenamiento manual.
// ============================================================

export const PENALTY = {
  bajaTrasConfirmar: 30, // se bajó después de confirmar
  bajaMismoDia: 60, // se bajó el mismo día del partido
  noShow: 100, // no se presentó
  bajaDecaySemanas: 4,
  noShowDecaySemanas: 8,
} as const

export type BreakdownItem = { label: string; detail: string }

export type PriorityScore = {
  playerId: string
  tierAbonado: 0 | 1 // 0 = abonado del mes
  dayTier: number // 0 = lunes (o antes), 1 = martes, ...
  playedThisMonth: number
  cancelPenalty: number // magnitud (mayor = peor), con decaimiento
  rankingPoints: number
  confirmedAt: string
  breakdown: BreakdownItem[]
}

const DAY_MS = 24 * 60 * 60 * 1000
const DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']

// El grupo vive en Argentina (UTC-3): los timestamps se guardan en UTC, pero
// "qué día confirmaste/te bajaste" se decide SIEMPRE en hora argentina.
// (Sin esto, confirmar un miércoles a las 21:01 figura como "jueves".)
const TZ = 'America/Argentina/Buenos_Aires'

export function argDate(isoTimestamp: string): string {
  // en-CA formatea YYYY-MM-DD
  return new Date(isoTimestamp).toLocaleDateString('en-CA', { timeZone: TZ })
}

function atNoon(date: string): Date {
  return new Date(date + 'T12:00:00')
}

// Lunes de la semana a la que pertenece la fecha (semana lunes-domingo)
export function mondayOf(date: string): string {
  const d = atNoon(date)
  const dow = (d.getDay() + 6) % 7 // 0 = lunes
  d.setDate(d.getDate() - dow)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function dayDiff(later: string, earlier: string): number {
  return Math.round((atNoon(later).getTime() - atNoon(earlier).getTime()) / DAY_MS)
}

export function dayTierOf(signupCreatedAt: string, eventDate: string): number {
  const confirmDate = argDate(signupCreatedAt)
  return Math.max(0, dayDiff(confirmDate, mondayOf(eventDate)))
}

export function dayTierLabel(tier: number): string {
  return DAY_NAMES[Math.min(tier, 6)]
}

export type PriorityInput = {
  target: PadelEvent
  candidateIds: string[]
  targetSignups: Signup[]
  /** historia completa de eventos (con signups) — se filtra internamente */
  history: { event: PadelEvent; signups: Signup[] }[]
  abonoMemberIds: string[]
  /** puntos del ranking deportivo por jugador (desempate final) */
  rankingPoints: Record<string, number>
}

export function computePriorities(input: PriorityInput): Record<string, PriorityScore> {
  const { target, candidateIds, targetSignups, history, abonoMemberIds, rankingPoints } = input
  const month = monthOf(target.date)
  const result: Record<string, PriorityScore> = {}

  const pastPlayed = history.filter(
    (h) => h.event.kind === 'abono' && h.event.status === 'jugada' && h.event.date < target.date,
  )

  for (const pid of candidateIds) {
    const breakdown: BreakdownItem[] = []
    const signup = targetSignups.find((s) => s.playerId === pid)
    const confirmedAt = signup?.createdAt ?? '9999'

    const dayTier = signup ? dayTierOf(signup.createdAt, target.date) : 9
    breakdown.push({ label: `Confirmó el ${dayTierLabel(dayTier)}`, detail: 'el día de confirmación es lo primero' })

    // 2. partidos jugados en el mes del evento
    const playedThisMonth = pastPlayed.filter(
      (h) => monthOf(h.event.date) === month && h.signups.some((s) => s.playerId === pid && s.status === 'jugo'),
    ).length
    breakdown.push({
      label: `Jugó ${playedThisMonth} este mes`,
      detail: 'el que menos jugó tiene prioridad',
    })

    // 3. penalización por bajarse tras confirmar / no presentarse (decae)
    let cancelPenalty = 0
    for (const h of history) {
      if (h.event.date >= target.date) continue
      const s = h.signups.find((x) => x.playerId === pid)
      if (!s) continue
      const weeksAgo = dayDiff(target.date, h.event.date) / 7
      if (s.status === 'baja' && s.cancelledAt) {
        const sameDay = argDate(s.cancelledAt) === h.event.date
        const base = sameDay ? PENALTY.bajaMismoDia : PENALTY.bajaTrasConfirmar
        cancelPenalty += base * Math.max(0, 1 - weeksAgo / PENALTY.bajaDecaySemanas)
      }
      if (s.status === 'no_show') {
        cancelPenalty += PENALTY.noShow * Math.max(0, 1 - weeksAgo / PENALTY.noShowDecaySemanas)
      }
    }
    cancelPenalty = Math.round(cancelPenalty)
    if (cancelPenalty > 0) {
      breakdown.push({
        label: `Penalización activa: ${cancelPenalty}`,
        detail: 'por bajarse tras confirmar o no presentarse (se va borrando con las semanas)',
      })
    }

    const rp = Math.round(rankingPoints[pid] ?? 1000)
    breakdown.push({ label: `Ranking: ${rp}`, detail: 'desempate final: mejor ranking' })

    result[pid] = {
      playerId: pid,
      tierAbonado: abonoMemberIds.includes(pid) ? 0 : 1,
      dayTier,
      playedThisMonth,
      cancelPenalty,
      rankingPoints: rp,
      confirmedAt,
      breakdown,
    }
  }

  return result
}

// Comparación lexicográfica individual
export function comparePriority(a: PriorityScore, b: PriorityScore): number {
  if (a.tierAbonado !== b.tierAbonado) return a.tierAbonado - b.tierAbonado
  if (a.dayTier !== b.dayTier) return a.dayTier - b.dayTier
  if (a.playedThisMonth !== b.playedThisMonth) return a.playedThisMonth - b.playedThisMonth
  if (a.cancelPenalty !== b.cancelPenalty) return a.cancelPenalty - b.cancelPenalty
  if (a.rankingPoints !== b.rankingPoints) return b.rankingPoints - a.rankingPoints
  return a.confirmedAt.localeCompare(b.confirmedAt)
}

export type Lineup = {
  cupo: string[]
  espera: string[]
  /** parejas completas que entraron (solo modo parejas fijas) */
  pairsIn: Pair[]
}

export type LineupInput = PriorityInput & {
  /** parejas fijas del mes ([] = modo libre) */
  monthPairs: Pair[]
}

export function computeLineup(input: LineupInput): { scores: Record<string, PriorityScore>; lineup: Lineup } {
  const scores = computePriorities(input)
  const { target, candidateIds, monthPairs, history } = input
  const month = monthOf(target.date)

  const byPriority = [...candidateIds].sort((a, b) => comparePriority(scores[a], scores[b]))

  // bootstrap: calendario pre-armado manda
  if (target.preassigned.length > 0) {
    const pre = target.preassigned.slice(0, target.cupos)
    return {
      scores,
      lineup: { cupo: pre, espera: byPriority.filter((id) => !pre.includes(id)), pairsIn: [] },
    }
  }

  // ---- modo libre ----
  if (monthPairs.length === 0) {
    return {
      scores,
      lineup: { cupo: byPriority.slice(0, target.cupos), espera: byPriority.slice(target.cupos), pairsIn: [] },
    }
  }

  // ---- modo parejas fijas ----
  const confirmed = new Set(candidateIds)
  const completePairs = monthPairs.filter(([a, b]) => confirmed.has(a) && confirmed.has(b))

  // partidos jugados JUNTOS en el mes (ambos jugaron esa noche)
  const pairPlayed = (p: Pair) =>
    history.filter(
      (h) =>
        h.event.kind === 'abono' &&
        h.event.status === 'jugada' &&
        h.event.date < target.date &&
        monthOf(h.event.date) === month &&
        p.every((pid) => h.signups.some((s) => s.playerId === pid && s.status === 'jugo')),
    ).length

  const pairKeyOf = (p: Pair) => ({
    dayTier: Math.max(scores[p[0]].dayTier, scores[p[1]].dayTier),
    played: pairPlayed(p),
    penalty: scores[p[0]].cancelPenalty + scores[p[1]].cancelPenalty,
    ranking: (scores[p[0]].rankingPoints + scores[p[1]].rankingPoints) / 2,
  })

  const orderedPairs = [...completePairs].sort((pa, pb) => {
    const ka = pairKeyOf(pa)
    const kb = pairKeyOf(pb)
    if (ka.dayTier !== kb.dayTier) return ka.dayTier - kb.dayTier
    if (ka.played !== kb.played) return ka.played - kb.played
    if (ka.penalty !== kb.penalty) return ka.penalty - kb.penalty
    return kb.ranking - ka.ranking
  })

  const maxPairs = Math.floor(target.cupos / 2)
  const pairsIn = orderedPairs.slice(0, maxPairs)
  const cupo: string[] = pairsIn.flat()

  // lugares restantes: sueltos por prioridad individual
  const rest = byPriority.filter((id) => !cupo.includes(id))
  while (cupo.length < target.cupos && rest.length > 0) {
    cupo.push(rest.shift()!)
  }

  return { scores, lineup: { cupo, espera: rest, pairsIn } }
}
