import { addDays, atNoon, dayDiff, isoDateAR, isoOf } from './dates'
import { effectiveDate, monthOf, type AbonoMonth, type PadelEvent, type Pair, type Signup } from './types'

// ============================================================
// Prioridad de los lugares del jueves.
//
// Regla del grupo (13/10/2026): LA DISPONIBILIDAD SUMA.
//   "Cada jueves que te anotás suma: 1 si jugaste, 2 si quedaste afuera o
//    cediste. Cuentan las últimas 8 fechas."
// Así, quien está siempre disponible (aunque juegue mucho) le gana al que
// casi nunca se anota, pero pierde contra el disponible que se quedó afuera.
// Lo viejo deja de contar (ventana de 8 fechas jugadas).
//
// La fila se ordena LEXICOGRÁFICAMENTE (cada criterio desempata al anterior):
//   0. Abonados del mes antes que invitados.
//   1. Día en que te anotaste (escalón duro): lunes antes que martes, etc.
//      Anotarse antes del lunes = lunes.
//   2. Puntaje de disponibilidad (mayor primero).
//   3. Quedó afuera más recientemente (quien nunca quedó afuera, último):
//      asegura la rotación exacta entre los habituales.
//   4. Mejor ranking.  5. Quien se anotó antes.  6. id (orden idéntico en
//      todos los dispositivos).
//
// Penalizaciones (restan al puntaje, dentro de la misma ventana):
//   - bajarse el mismo día, o sin que nadie te reemplace: −2
//   - no presentarse: −4
//   - bajarse antes del día con reemplazo: 0
//   - salir de la espera (regla del 3/12/2026, ver leaveWaitlist en night.ts):
//     anotado el lunes = quedó afuera (+2, se guarda como cedió); anotado
//     después, 0. Quien vuelve a anotarse después de dejar su lugar y sale,
//     recupera lo que había hecho (cedió, o la baja del mismo día).
//   - en fechas que cambiaron (otra cancha / otro día) no hay penalización
//
// Parejas fijas (si el mes las define): el lugar es por pareja completa
// (ambos anotados). Orden: peor día de los dos → suma de puntajes → menos
// veces juntos en el mes → afuera más reciente → ranking promedio.
// Los lugares que sobren se llenan con sueltos por prioridad individual.
// ============================================================

export const AVAILABILITY = {
  ventana: 8, // fechas jugadas que cuentan
  jugo: 1,
  afuera: 2, // quedó afuera o cedió
  bajaTarde: -2, // mismo día o sin reemplazo
  noShow: -4,
} as const

export type BreakdownItem = { label: string; detail: string }

export type PriorityScore = {
  playerId: string
  tierAbonado: 0 | 1 // 0 = abonado del mes
  dayTier: number // 0 = lunes (o antes), 1 = martes, ...
  score: number // puntaje de disponibilidad (ventana)
  played: number // veces que jugó en la ventana
  out: number // veces que quedó afuera o cedió en la ventana
  penalty: number // magnitud de lo que restó (bajas tarde, faltazos)
  lastOut: string // última fecha en que quedó afuera ('' = nunca)
  rankingPoints: number
  confirmedAt: string
  breakdown: BreakdownItem[]
}

const DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']

// "qué día confirmaste/te bajaste" se decide SIEMPRE en hora argentina.
export function argDate(isoTimestamp: string): string {
  return isoDateAR(isoTimestamp)
}

// Lunes de la semana a la que pertenece la fecha (semana lunes-domingo)
export function mondayOf(date: string): string {
  const d = atNoon(date)
  const dow = (d.getDay() + 6) % 7 // 0 = lunes
  return addDays(isoOf(d), -dow)
}

export function dayTierOf(signupCreatedAt: string, eventDate: string): number {
  return Math.max(0, dayDiff(argDate(signupCreatedAt), mondayOf(eventDate)))
}

export function dayTierLabel(tier: number): string {
  return DAY_NAMES[Math.min(tier, 6)]
}

/** fechas que cuentan para la rotación: jugadas del abono (o partidos extra) */
export function countsForRotation(e: PadelEvent): boolean {
  return e.status === 'jugada' && (e.kind === 'abono' || Boolean(e.recovers))
}

/** en fechas que cambiaron por fuerza mayor no se penaliza a nadie */
function generatesPenalties(e: PadelEvent): boolean {
  return !e.venue && !e.playDate
}

export type PriorityInput = {
  target: PadelEvent
  candidateIds: string[]
  targetSignups: Signup[]
  /** historia completa de eventos (con signups) — se filtra internamente */
  history: { event: PadelEvent; signups: Signup[] }[]
  abonoMemberIds: string[]
  /** puntos del ranking deportivo por jugador (desempate) */
  rankingPoints: Record<string, number>
}

type Availability = { score: number; played: number; out: number; penalty: number; lastOut: string }

/** las últimas N fechas jugadas antes de la fecha objetivo, más reciente primero */
export function windowNights(
  target: PadelEvent,
  history: { event: PadelEvent; signups: Signup[] }[],
): { event: PadelEvent; signups: Signup[] }[] {
  const t = effectiveDate(target)
  return history
    .filter((h) => h.event.id !== target.id && countsForRotation(h.event) && effectiveDate(h.event) < t)
    .sort(
      (a, b) =>
        effectiveDate(b.event).localeCompare(effectiveDate(a.event)) ||
        b.event.createdAt.localeCompare(a.event.createdAt),
    )
    .slice(0, AVAILABILITY.ventana)
}

/**
 * ¿Alguien tomó su lugar? Los lugares que quedaron vacíos esa noche se
 * atribuyen a las ausencias más tardías (faltazos, después las bajas más
 * nuevas): quien se bajó con tiempo fue reemplazado aunque la noche haya
 * terminado corta por otro.
 */
function wasReplaced(s: Signup, signups: Signup[], cupos: number): boolean {
  const holes = Math.max(0, cupos - signups.filter((x) => x.status === 'jugo').length)
  if (holes === 0) return true
  // el faltazo es lo más tardío de todo; después, la baja más nueva
  const lateness = (x: Signup) => (x.status === 'no_show' ? Infinity : Date.parse(x.cancelledAt ?? '') || 0)
  const causes = signups
    .filter((x) => x.status === 'no_show' || (x.status === 'baja' && x.cancelledAt))
    .sort((a, b) => lateness(b) - lateness(a))
  return !causes.slice(0, holes).some((x) => x.id === s.id)
}

export function availabilityOf(
  pid: string,
  nights: { event: PadelEvent; signups: Signup[] }[],
): Availability {
  const a: Availability = { score: 0, played: 0, out: 0, penalty: 0, lastOut: '' }
  for (const { event, signups } of nights) {
    const s = signups.find((x) => x.playerId === pid)
    if (!s) continue
    const date = effectiveDate(event)
    if (s.status === 'jugo') {
      a.score += AVAILABILITY.jugo
      a.played++
    } else if (s.status === 'anotado' || s.status === 'cedio') {
      a.score += AVAILABILITY.afuera
      a.out++
      if (date > a.lastOut) a.lastOut = date
    } else if (generatesPenalties(event)) {
      let p = 0
      if (s.status === 'no_show') p = AVAILABILITY.noShow
      else if (s.status === 'baja' && s.cancelledAt) {
        const sameDay = argDate(s.cancelledAt) >= date
        if (sameDay || !wasReplaced(s, signups, event.cupos)) p = AVAILABILITY.bajaTarde
      }
      a.score += p
      a.penalty += -p
    }
  }
  return a
}

/**
 * Abonados de un mes. Si el mes todavía no se configuró (o no tiene abonados),
 * valen los del último mes configurado: que el lunes los abonados queden
 * primero no puede depender de que alguien se acuerde de configurar el mes.
 * (Las parejas fijas NO se heredan.)
 */
export function membersFor(month: string, abonoMonths: AbonoMonth[]): string[] {
  const own = abonoMonths.find((m) => m.month === month)
  if (own && own.memberIds.length > 0) return own.memberIds
  const prev = abonoMonths
    .filter((m) => m.month < month && m.memberIds.length > 0)
    .sort((a, b) => b.month.localeCompare(a.month))[0]
  return prev?.memberIds ?? []
}

export function computePriorities(input: PriorityInput): Record<string, PriorityScore> {
  const { target, candidateIds, targetSignups, history, abonoMemberIds, rankingPoints } = input
  const nights = windowNights(target, history)
  const result: Record<string, PriorityScore> = {}

  for (const pid of candidateIds) {
    const signup = targetSignups.find((s) => s.playerId === pid)
    const confirmedAt = signup?.createdAt ?? '9999'
    const dayTier = signup ? dayTierOf(signup.createdAt, target.date) : 9
    const tierAbonado: 0 | 1 = abonoMemberIds.includes(pid) ? 0 : 1
    const av = availabilityOf(pid, nights)
    const rp = Math.round(rankingPoints[pid] ?? 1000)

    const breakdown: BreakdownItem[] = []
    if (tierAbonado === 1) breakdown.push({ label: 'Invitado', detail: 'entra después de los abonados' })
    breakdown.push({ label: `Se anotó el ${dayTierLabel(dayTier)}`, detail: 'antes gana' })
    breakdown.push({
      label: `Prioridad ${av.score}`,
      detail: `jugó ${av.played} · afuera ${av.out} (últimas ${AVAILABILITY.ventana} fechas)`,
    })
    if (av.penalty > 0) breakdown.push({ label: `Penalización −${av.penalty}`, detail: 'por bajarse tarde o faltar' })
    breakdown.push({ label: `Ranking ${rp}`, detail: 'desempate' })

    result[pid] = {
      playerId: pid,
      tierAbonado,
      dayTier,
      score: av.score,
      played: av.played,
      out: av.out,
      penalty: av.penalty,
      lastOut: av.lastOut,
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
  if (a.score !== b.score) return b.score - a.score
  if (a.lastOut !== b.lastOut) return b.lastOut.localeCompare(a.lastOut) // '' (nunca) queda último
  if (a.rankingPoints !== b.rankingPoints) return b.rankingPoints - a.rankingPoints
  if (a.confirmedAt !== b.confirmedAt) return a.confirmedAt.localeCompare(b.confirmedAt)
  return a.playerId.localeCompare(b.playerId)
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

  // bootstrap: calendario pre-armado manda (entre los que siguen anotados)
  if (target.preassigned.length > 0) {
    const pre = target.preassigned.filter((id) => candidateIds.includes(id)).slice(0, target.cupos)
    const rest = byPriority.filter((id) => !pre.includes(id))
    const cupo = [...pre, ...rest.slice(0, target.cupos - pre.length)]
    return {
      scores,
      lineup: { cupo, espera: byPriority.filter((id) => !cupo.includes(id)), pairsIn: [] },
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
        countsForRotation(h.event) &&
        h.event.id !== target.id &&
        effectiveDate(h.event) < effectiveDate(target) &&
        monthOf(h.event.date) === month &&
        p.every((pid) => h.signups.some((s) => s.playerId === pid && s.status === 'jugo')),
    ).length

  const pairKeyOf = (p: Pair) => ({
    dayTier: Math.max(scores[p[0]].dayTier, scores[p[1]].dayTier),
    score: scores[p[0]].score + scores[p[1]].score,
    played: pairPlayed(p),
    lastOut: scores[p[0]].lastOut > scores[p[1]].lastOut ? scores[p[0]].lastOut : scores[p[1]].lastOut,
    ranking: (scores[p[0]].rankingPoints + scores[p[1]].rankingPoints) / 2,
    key: [...p].sort().join('|'),
  })

  const orderedPairs = [...completePairs].sort((pa, pb) => {
    const ka = pairKeyOf(pa)
    const kb = pairKeyOf(pb)
    if (ka.dayTier !== kb.dayTier) return ka.dayTier - kb.dayTier
    if (ka.score !== kb.score) return kb.score - ka.score
    if (ka.played !== kb.played) return ka.played - kb.played
    if (ka.lastOut !== kb.lastOut) return kb.lastOut.localeCompare(ka.lastOut)
    if (ka.ranking !== kb.ranking) return kb.ranking - ka.ranking
    return ka.key.localeCompare(kb.key)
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

// ============================================================
// Bajarse: qué opciones tiene cada uno según dónde está.
// ============================================================

// sameDay: bajarse resta prioridad. Sin nadie esperando, resta solo si al
// final nadie toma el lugar (se decide al cerrar la noche).
export type DropAction =
  | { kind: 'salir-espera' } // estaba en espera: sale sin costo
  | { kind: 'baja-o-ceder'; firstWaiting: string; sameDay: boolean } // adentro, con alguien esperando
  | { kind: 'baja'; sameDay: boolean } // adentro, sin nadie esperando

export function dropAction(lineup: Lineup, pid: string, eventDate: string, today: string): DropAction {
  if (!lineup.cupo.includes(pid)) return { kind: 'salir-espera' }
  const firstWaiting = lineup.espera[0]
  const sameDay = today >= eventDate
  if (firstWaiting) return { kind: 'baja-o-ceder', firstWaiting, sameDay }
  return { kind: 'baja', sameDay }
}
