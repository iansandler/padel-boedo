import { addDays } from './dates'
import { mondayOf } from './priority'
import { effectiveDate, newId, type Match, type PadelEvent, type Signup, type SignupStatus } from './types'

// ============================================================
// La noche del jueves: quién jugó, quién quedó afuera, quién cedió o faltó.
//
// Regla de oro (bug real corregido el 13/10/2026): cerrar o CORREGIR una
// noche parte de lo que cada uno marcó explícitamente, nunca del cupo
// recalculado. Recalcular el cupo sobre una noche ya jugada devolvía la
// lista de espera y la marcaba como "faltó".
// ============================================================

/** cómo terminó cada uno esa noche (lo que se marca al cerrar/corregir).
 *  nada = "No estaba": la inscripción se borra (neutro, como salir de la espera) */
export type NightMark = 'jugo' | 'afuera' | 'cedio' | 'no_show' | 'baja' | 'nada'

export const MARK_LABEL: Record<NightMark, string> = {
  jugo: 'Jugó',
  afuera: 'Afuera',
  cedio: 'Cedió',
  no_show: 'Faltó',
  baja: 'Se bajó',
  nada: 'No estaba',
}

function markFromStatus(status: SignupStatus): NightMark {
  switch (status) {
    case 'jugo':
      return 'jugo'
    case 'cedio':
      return 'cedio'
    case 'no_show':
      return 'no_show'
    case 'baja':
      return 'baja'
    default:
      return 'afuera'
  }
}

/**
 * Marcas iniciales del panel de cierre.
 * - Noche ya jugada (corrección): exactamente lo guardado.
 * - Primer cierre: los del cupo jugaron, la espera quedó afuera.
 */
export function defaultMarks(event: PadelEvent, eventSignups: Signup[], cupo: string[]): Record<string, NightMark> {
  const marks: Record<string, NightMark> = {}
  for (const s of eventSignups) {
    if (event.status === 'jugada') {
      marks[s.playerId] = markFromStatus(s.status)
    } else if (s.status === 'anotado') {
      marks[s.playerId] = cupo.includes(s.playerId) ? 'jugo' : 'afuera'
    } else {
      marks[s.playerId] = markFromStatus(s.status)
    }
  }
  return marks
}

/**
 * Traduce las marcas a filas de signups: las que cambian y las nuevas
 * (alguien que jugó sin haberse anotado, p. ej. un invitado).
 * Las filas sin marca quedan como están.
 */
export function resolveNightStatuses(
  eventId: string,
  eventSignups: Signup[],
  marks: Record<string, NightMark>,
  nowIso: string,
): Signup[] {
  const out: Signup[] = []
  const seen = new Set<string>()
  for (const s of eventSignups) {
    seen.add(s.playerId)
    const mark = marks[s.playerId]
    if (!mark || mark === 'nada') continue
    let next: Signup
    switch (mark) {
      case 'jugo':
        next = { ...s, status: 'jugo' }
        break
      case 'afuera':
        next = { ...s, status: 'anotado', cancelledAt: undefined }
        break
      case 'cedio':
        next = { ...s, status: 'cedio' }
        break
      case 'no_show':
        next = { ...s, status: 'no_show' }
        break
      case 'baja':
        // solo se conserva una baja real (con su hora); no se inventan bajas
        next = s.status === 'baja' ? s : { ...s, status: 'baja', cancelledAt: s.cancelledAt ?? nowIso }
        break
    }
    if (next.status !== s.status || next.cancelledAt !== s.cancelledAt) out.push(next)
  }
  // sin inscripción previa solo tiene sentido "jugó" (invitado o reemplazo)
  for (const [playerId, mark] of Object.entries(marks)) {
    if (seen.has(playerId) || mark !== 'jugo') continue
    out.push({ id: newId(), eventId, playerId, status: 'jugo', createdAt: nowIso })
  }
  return out
}

/** inscripciones a borrar: los marcados "No estaba" */
export function removalsFromMarks(eventSignups: Signup[], marks: Record<string, NightMark>): string[] {
  return eventSignups.filter((s) => marks[s.playerId] === 'nada').map((s) => s.id)
}

/** ids que jugaron según las marcas */
export function playedFromMarks(marks: Record<string, NightMark>): string[] {
  return Object.entries(marks)
    .filter(([, m]) => m === 'jugo')
    .map(([id]) => id)
}

/** qué pasó con una fecha que no se jugó como siempre */
export type NightOutcome =
  | { kind: 'suspendida'; aFavor: boolean } // no se jugó: el turno queda a favor o se pierde
  | { kind: 'otro_dia'; playDate: string } // se pasa a otro día (mismas inscripciones)
  | { kind: 'reactivar' } // deshacer: vuelve a estar abierta

// ============================================================
// Estado de una fecha para la pantalla del jueves.
// ============================================================

export type NightPhase =
  | 'proxima' // la inscripción todavía no abrió
  | 'abierta' // inscripción abierta
  | 'hoy' // se juega hoy
  | 'por_cargar' // ya se jugó (o debió jugarse) y falta el resultado
  | 'jugada' // con resultado
  | 'suspendida'

/** partidos de una fecha: los vinculados, o (sin v9) los del mismo día */
export function matchesOfNight(event: PadelEvent, matches: Match[]): Match[] {
  const day = effectiveDate(event)
  return matches
    .filter((m) => m.eventId === event.id || (!m.eventId && m.date === day))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export function nightPhase(event: PadelEvent, _matches: Match[], today: string): NightPhase {
  if (event.status === 'cancelada') return 'suspendida'
  const day = effectiveDate(event)
  // cerrada sin resultado (p. ej. "solo marcar quiénes jugaron") = jugada:
  // no se insiste; la tarjeta ofrece cargarlo igual
  if (event.status === 'jugada') return 'jugada'
  if (day < today) return 'por_cargar'
  if (day === today) return 'hoy'
  if (event.kind !== 'abono' || today >= mondayOf(event.date)) return 'abierta'
  return 'proxima'
}

/** las fechas que se muestran en la pantalla del jueves (abono + partidos extra) */
export function isThursdayEvent(e: PadelEvent): boolean {
  return e.kind === 'abono' || Boolean(e.recovers)
}

/**
 * Fechas pasadas sin cerrar: quedan a la vista hasta resolverse (cargar el
 * resultado, otra cancha o "no se jugó"). Si no, el turno queda como
 * "pendiente" y la plata se vuelve un crédito que el club nunca dio.
 */
export function pendingNights(events: PadelEvent[], signups: Signup[], matches: Match[], today: string): PadelEvent[] {
  return events
    .filter(
      (e) =>
        isThursdayEvent(e) &&
        effectiveDate(e) < today &&
        nightPhase(e, matches, today) === 'por_cargar' &&
        (e.kind === 'abono' || signups.some((s) => s.eventId === e.id && s.status !== 'baja')),
    )
    .sort((a, b) => effectiveDate(a).localeCompare(effectiveDate(b)))
}

/** la próxima fecha a jugar (hoy o después) */
export function nextNight(events: PadelEvent[], today: string): PadelEvent | undefined {
  return events
    .filter((e) => isThursdayEvent(e) && e.status !== 'cancelada' && e.status !== 'jugada' && effectiveDate(e) >= today)
    .sort((a, b) => effectiveDate(a).localeCompare(effectiveDate(b)))[0]
}

/** la última fecha jugada o suspendida de los últimos días (se ve hasta el lunes) */
export function lastNight(events: PadelEvent[], today: string): PadelEvent | undefined {
  const monday = mondayOf(today)
  return events
    .filter(
      (e) =>
        isThursdayEvent(e) &&
        (e.status === 'jugada' || e.status === 'cancelada') &&
        effectiveDate(e) <= today &&
        effectiveDate(e) >= addDays(monday, -4),
    )
    .sort((a, b) => effectiveDate(b).localeCompare(effectiveDate(a)))[0]
}
