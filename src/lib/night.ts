import { newId, type PadelEvent, type Signup, type SignupStatus } from './types'

// ============================================================
// La noche del jueves: quién jugó, quién quedó afuera, quién cedió o faltó.
//
// Regla de oro (bug real corregido el 13/10/2026): cerrar o CORREGIR una
// noche parte de lo que cada uno marcó explícitamente, nunca del cupo
// recalculado. Recalcular el cupo sobre una noche ya jugada devolvía la
// lista de espera y la marcaba como "faltó".
// ============================================================

/** cómo terminó cada uno esa noche (lo que se marca al cerrar/corregir) */
export type NightMark = 'jugo' | 'afuera' | 'cedio' | 'no_show' | 'baja'

export const MARK_LABEL: Record<NightMark, string> = {
  jugo: 'Jugó',
  afuera: 'Afuera',
  cedio: 'Cedió',
  no_show: 'Faltó',
  baja: 'Se bajó',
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
    if (!mark) continue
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

/** ids que jugaron según las marcas */
export function playedFromMarks(marks: Record<string, NightMark>): string[] {
  return Object.entries(marks)
    .filter(([, m]) => m === 'jugo')
    .map(([id]) => id)
}
