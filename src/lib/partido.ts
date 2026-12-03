import { isThursdayEvent } from './night'
import { effectiveDate, type Match, type PadelEvent } from './types'

// Reglas de "Cargar / editar partido" desde Ranking (PartidoPage), para que
// un partido cargado a mano no contradiga lo que ya sabe el Registro.

/**
 * El partido que ya está cargado para ese día con esos mismos 4 jugadores
 * (sin importar parejas ni lados). Pasa cuando dos cargan el mismo resultado,
 * cada uno desde su celular: el segundo duplicaría los puntos de los cuatro.
 */
export function duplicateMatch(
  matches: Match[],
  date: string,
  playerIds: readonly string[],
  /** al editar: el propio partido no es su duplicado */
  exceptId?: string,
): Match | undefined {
  const four = new Set(playerIds)
  if (four.size !== 4) return undefined
  return matches.find(
    (m) => m.id !== exceptId && m.date === date && [...m.teamA, ...m.teamB].every((id) => four.has(id)),
  )
}

/**
 * ¿Las mismas dos parejas (sin importar el lado ni el orden)? Con los mismos
 * 4 y las mismas parejas es el mismo partido cargado dos veces; con otras
 * parejas puede ser un segundo partido de verdad (un sábado rotando
 * compañeros): ese se avisa, pero se deja guardar.
 */
export function samePairs(m: Match, teamA: readonly string[], teamB: readonly string[]): boolean {
  const key = (a: readonly string[], b: readonly string[]) =>
    [[...a].sort().join('|'), [...b].sort().join('|')].sort().join('/')
  return key(m.teamA, m.teamB) === key(teamA, teamB)
}

/**
 * La noche del Registro que manda sobre quiénes jugaron este partido: la que
 * tiene vinculada (eventId) o, en los partidos viejos sin vínculo, la fecha
 * jugada de ese mismo día (la misma regla que matchesOfNight). En esa noche
 * cada inscripción ya dice quién jugó, quién quedó afuera y a quién se le
 * cobra: cambiar jugadores o fecha solo en el partido los dejaría en
 * desacuerdo. Una fecha suspendida no manda sobre nada.
 */
export function nightOfMatch(match: Match, events: PadelEvent[]): PadelEvent | undefined {
  if (match.eventId) {
    const linked = events.find((e) => e.id === match.eventId)
    return linked && linked.status !== 'cancelada' ? linked : undefined
  }
  const sameDay = events.filter(
    (e) => isThursdayEvent(e) && e.status === 'jugada' && effectiveDate(e) === match.date,
  )
  return sameDay.length === 1 ? sameDay[0] : undefined
}
