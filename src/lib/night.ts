import { addDays } from './dates'
import { argDate, AVAILABILITY, computeLineup, dayTierOf, membersFor, mondayOf } from './priority'
import {
  effectiveDate,
  monthOf,
  newId,
  type AbonoMonth,
  type Match,
  type PadelEvent,
  type Signup,
  type SignupStatus,
} from './types'

// ============================================================
// La noche del jueves: quién jugó, quién quedó afuera, quién cedió o faltó.
//
// Regla de oro (bug real corregido el 13/10/2026): cerrar o CORREGIR una
// noche parte de lo que cada uno marcó explícitamente, nunca del cupo
// recalculado. Recalcular el cupo sobre una noche ya jugada devolvía la
// lista de espera y la marcaba como "faltó".
// ============================================================

/** cómo terminó cada uno esa noche (lo que se marca al cerrar/corregir).
 *  nada = "No estaba": la inscripción se borra (neutro, como salir de la espera)
 *  aviso_antes / aviso_dia = avisó por WhatsApp que no iba (y nunca tocó la
 *  app): se guarda como la baja que hubiera hecho, con esa hora, y el motor de
 *  prioridad aplica la regla de siempre (antes con reemplazo 0, el mismo día −2) */
export type NightMark = 'jugo' | 'afuera' | 'cedio' | 'no_show' | 'baja' | 'aviso_antes' | 'aviso_dia' | 'nada'

export const MARK_LABEL: Record<NightMark, string> = {
  jugo: 'Jugó',
  afuera: 'Afuera',
  cedio: 'Cedió',
  no_show: 'Faltó sin avisar',
  baja: 'Se bajó',
  aviso_antes: 'Avisó antes',
  aviso_dia: 'Avisó el mismo día',
  nada: 'No estaba',
}

/** la hora de una baja avisada por WhatsApp: mediodía (AR) del día anterior o del mismo día */
function avisoAt(day: string, mark: 'aviso_antes' | 'aviso_dia'): string {
  return `${mark === 'aviso_antes' ? addDays(day, -1) : day}T15:00:00Z`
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
  /** el día de la noche (para fechar los "Avisó") */
  day: string = nowIso.slice(0, 10),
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
        // un anotado ya está "afuera": no se toca (ni su marca de haber vuelto, ver resignedSignup)
        next = s.status === 'anotado' ? s : { ...s, status: 'anotado', cancelledAt: undefined }
        break
      case 'cedio':
        next = { ...s, status: 'cedio' }
        break
      case 'no_show':
        next = { ...s, status: 'no_show' }
        break
      case 'baja':
        // solo se conserva una baja real (con su hora); no se inventan bajas.
        // En un "anotado" la hora vieja es la marca de que volvió después de
        // bajarse (ver resignedSignup), no la de esta baja.
        // Un "cedió" que en realidad no podía ir (3/12/2026: tocó "que juegue
        // otro" y era "no puedo ir") pasa a baja con la hora en que dejó el
        // lugar: con reemplazo y antes del día, ni suma ni resta. Un cedió
        // viejo sin hora (antes de v9) se toma como avisado el día anterior.
        if (s.status === 'baja') next = s
        else if (s.status === 'cedio') next = { ...s, status: 'baja', cancelledAt: s.cancelledAt ?? avisoAt(day, 'aviso_antes') }
        else next = { ...s, status: 'baja', cancelledAt: (s.status === 'anotado' ? undefined : s.cancelledAt) ?? nowIso }
        break
      case 'aviso_antes':
      case 'aviso_dia':
        // elección explícita de quien cierra: la baja que hubiera hecho en la app
        next = { ...s, status: 'baja', cancelledAt: avisoAt(day, mark) }
        break
    }
    if (next.status !== s.status || next.cancelledAt !== s.cancelledAt) out.push(next)
  }
  // sin inscripción previa: "jugó" (invitado o reemplazo) o "afuera" (estaba
  // disponible y la inscripción se perdió, p. ej. salió de la espera antes de
  // que existiera la regla del lunes). Lo demás no tiene sentido sin inscripción.
  for (const [playerId, mark] of Object.entries(marks)) {
    if (seen.has(playerId)) continue
    if (mark === 'jugo') out.push({ id: newId(), eventId, playerId, status: 'jugo', createdAt: nowIso })
    else if (mark === 'afuera') out.push({ id: newId(), eventId, playerId, status: 'anotado', createdAt: nowIso })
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

/** quiénes ocupan los lugares de la noche: en una cerrada, los que jugaron;
 *  si no, los de adentro de la lista. Las parejas se arman con ellos, en cualquier fase. */
export function nightRoster(event: PadelEvent, eventSignups: Signup[], cupo: string[]): string[] {
  return event.status === 'jugada' ? eventSignups.filter((s) => s.status === 'jugo').map((s) => s.playerId) : cupo
}

/** las 3 formas de armar parejas con los mismos 4: cada toque rota los
 *  compañeros ([a1,a2,b1,b2] → [a1,b1,b2,a2]) y al tercero vuelve a la primera */
export function rotatePairs<T>([a1, a2, b1, b2]: readonly [T, T, T, T]): [T, T, T, T] {
  return [a1, b1, b2, a2]
}

/** ventana para deshacer gratis: una baja se revierte y un "Me anoto" por error se borra */
export const UNDO_WINDOW_MS = 15 * 60_000

/** recién anotado: bajarse es deshacer un toque por error (la inscripción se
 *  borra, como salir de la espera) y no una baja tardía. No vale para quien
 *  volvió a anotarse después de una baja (lleva la marca: ver resignedSignup):
 *  borrar esa inscripción borraría también la baja que ya había hecho. */
export function isFreshSignup(s: Signup, nowMs: number): boolean {
  const age = nowMs - Date.parse(s.createdAt)
  return s.status === 'anotado' && !s.cancelledAt && age >= 0 && age < UNDO_WINDOW_MS
}

/**
 * Volver a anotarse sobre una inscripción que ya no estaba vigente (una baja,
 * una cesión). Dentro de los 15 minutos es "deshacer": recupera su lugar y no
 * queda rastro. Después va al final de la fila (hora nueva) y conserva la hora
 * de la baja como marca: si se baja otra vez es una baja de verdad, no un
 * "Me anoto" por error. Sin la marca, bajarse el jueves (−2), volver a
 * anotarse y bajarse de nuevo a los 5 minutos borraba la inscripción y la
 * penalización. Nada más lee esa hora en un "anotado".
 */
export function resignedSignup(s: Signup, nowIso: string, nightDay?: string): Signup {
  const recent = s.cancelledAt !== undefined && Date.parse(nowIso) - Date.parse(s.cancelledAt) < UNDO_WINDOW_MS
  if (recent) return { ...s, status: 'anotado', cancelledAt: undefined }
  // La marca es solo una hora: no dice si fue una baja o una cesión, y
  // leaveWaitlist decide por la fecha (el mismo día = baja, −2). Una cesión
  // se marca a más tardar el día anterior (mediodía): así salir de la espera
  // la devuelve como cedió aunque haya cedido el jueves (sin esto, ceder el
  // jueves, volver y salir terminaba en −2).
  const cancelledAt =
    s.status === 'cedio' && nightDay
      ? [s.cancelledAt, avisoAt(nightDay, 'aviso_antes')].filter((x): x is string => Boolean(x)).sort()[0]
      : s.cancelledAt
  return { ...s, status: 'anotado', createdAt: nowIso, cancelledAt }
}

/**
 * Salir de la espera (regla del grupo, 3/12/2026). Devuelve la fila que queda,
 * o null si la inscripción se borra (neutro, como si nunca se hubiera anotado).
 *
 * - Volvió a anotarse después de dejar su lugar (lleva la marca de
 *   resignedSignup): salir no borra lo que ya había pasado. Si lo había dejado
 *   el mismo día de la noche, vuelve a ser esa baja (con su hora: la
 *   penalización sigue); si fue antes, queda como cedió (+2): tenía lugar, se
 *   lo dejó a otro y estuvo disponible en la espera. Sin esto, ceder, volver a
 *   anotarse "por si alguien se baja" y salir borraba el cedió (caso Ian), y
 *   bajarse el jueves, volver y salir borraba el −2.
 * - Recién anotado (un toque por error, ver isFreshSignup): se borra.
 * - Se anotó el lunes (o antes): ya quedó afuera — la lista se armó sin él —
 *   así que salir cuenta como afuera (+2): queda como cedió (caso Guido).
 * - Se anotó del martes en adelante: se borra. Anotarse tarde con la lista
 *   llena y salir no suma.
 */
export function leaveWaitlist(s: Signup, event: PadelEvent, nowIso: string): Signup | null {
  if (s.status !== 'anotado') return null
  if (s.cancelledAt) {
    const sameDay = argDate(s.cancelledAt) >= effectiveDate(event)
    return { ...s, status: sameDay ? 'baja' : 'cedio' }
  }
  if (isFreshSignup(s, Date.parse(nowIso))) return null
  if (dayTierOf(s.createdAt, event.date) === 0) return { ...s, status: 'cedio', cancelledAt: nowIso }
  return null
}

/** lo que le cambia salir de la espera, en palabras: a mí ("te") o a otro ("le") */
export function leaveNote(s: Signup | undefined, event: PadelEvent, who: 'te' | 'le', nowIso = new Date().toISOString()): string {
  const kept = s ? leaveWaitlist(s, event, nowIso) : null
  const subject = who === 'te' ? 'Te' : 'Le'
  if (kept?.status === 'cedio') return `${subject} suma ${AVAILABILITY.afuera} de prioridad, como quedar afuera`
  if (kept?.status === 'baja') return `Sigue contando ${who === 'te' ? 'tu' : 'su'} baja de hoy`
  return who === 'te' ? 'No te afecta' : 'No le cambia nada'
}

/**
 * Reabrir una noche cerrada: los que "jugaron" o "faltaron" vuelven a estar
 * anotados, con su hora de inscripción original (conservan su lugar en la
 * fila). Las bajas y cesiones quedan: pasaron de verdad. Devuelve solo las
 * filas que cambian.
 */
export function reopenSignups(eventSignups: Signup[]): Signup[] {
  return eventSignups
    .filter((s) => s.status === 'jugo' || s.status === 'no_show')
    .map((s) => ({ ...s, status: 'anotado' as const, cancelledAt: undefined }))
}

/** qué pasó con una fecha que no se jugó como siempre */
export type NightOutcome =
  | { kind: 'suspendida'; aFavor: boolean } // no se jugó: el turno queda a favor o se pierde
  | { kind: 'otro_dia'; playDate: string } // se pasa a otro día (mismas inscripciones)
  // deshacer: vuelve a estar abierta, con su lista. undo = se deshace un cierre
  // recién hecho: queda exactamente como estaba (se sigue cerrando sola)
  | { kind: 'reactivar'; undo?: boolean }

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

/**
 * El partido que ya está cargado para esta noche (de una cancha), para
 * corregirlo en vez de sumar otro: el de la noche o, si no tiene, uno suelto
 * con los mismos 4 fechado al día siguiente. Ese es el que se carga desde
 * Ranking pasada la medianoche: queda con fecha del viernes y sin vínculo, la
 * noche sigue diciendo "Falta el resultado" y el que lo carga ahí lo contaba
 * dos veces en el ranking.
 */
export function matchToCorrect(event: PadelEvent, matches: Match[], playerIds: readonly string[]): Match | undefined {
  const own = matchesOfNight(event, matches)[0]
  if (own) return own
  const four = new Set(playerIds)
  if (four.size !== 4) return undefined
  const nextDay = addDays(effectiveDate(event), 1)
  return matches.find((m) => !m.eventId && m.date === nextDay && [...m.teamA, ...m.teamB].every((id) => four.has(id)))
}

/**
 * Las marcas con las que se cierra una noche de una cancha al guardar su
 * resultado: jugaron los 4 del partido y nadie más. Si otro teléfono la cerró
 * antes con otra gente (un invitado en lugar de uno que faltó), el panel de
 * este no sabe de esa fila y no trae marca para ella: sin esto quedaban 5 en
 * "jugó" y la cancha se dividía entre 5. Quien figura como "jugó", no está en
 * el partido y no tiene marca queda "afuera" (no jugó y no se le cobra).
 */
export function marksForMatch(
  eventSignups: Signup[],
  marks: Record<string, NightMark>,
  matchPlayerIds: readonly string[],
): Record<string, NightMark> {
  const out = { ...marks }
  for (const s of eventSignups) {
    if (s.status === 'jugo' && !matchPlayerIds.includes(s.playerId) && !out[s.playerId]) out[s.playerId] = 'afuera'
  }
  return out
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
export function pendingNights(events: PadelEvent[], _signups: Signup[], matches: Match[], today: string): PadelEvent[] {
  return events
    .filter(
      // también un partido extra sin anotados: si desaparece de las listas,
      // nadie puede decir "no se jugó" y el turno queda usado para siempre
      (e) => isThursdayEvent(e) && effectiveDate(e) < today && nightPhase(e, matches, today) === 'por_cargar',
    )
    .sort((a, b) => effectiveDate(a).localeCompare(effectiveDate(b)))
}

// ============================================================
// Cierre automático. Una noche que nadie cerró no cuenta para la prioridad
// ni se cobra: la lista del lunes siguiente saldría como si no se hubiera
// jugado. Por eso se cierra sola (y se GUARDA, para que quede congelada):
//  - si hay un partido de esa noche y todos los de la lista jugaron, apenas
//    pasa el día (los del partido jugaron, la espera quedó afuera);
//  - si no hay partido, el lunes siguiente, con la lista completa: jugó la
//    lista, la espera quedó afuera (lo mismo que "Cerrar" sin tocar nada).
// Si algo no cierra (alguien de la lista no está en el partido, lista
// incompleta), no se adivina: queda para que lo cierre una persona.
//
// Una noche pasada que una persona REABRIÓ (REOPENED_NOTE) no se vuelve a
// cerrar sola: alguien dijo que ese cierre estaba mal.
//
// El cierre escribe primero las inscripciones y al final la fecha (ver
// DataContext). Si se corta en el medio queda una noche abierta con algunos
// ya en "jugó": cuentan como parte de la lista, así el próximo intento llega
// al mismo cupo y la termina de cerrar.
//
// Noches VIEJAS (antes de AUTO_CLOSE_FROM) con el resultado ya cargado (p. ej.
// desde Ranking, que no cerraba la fecha): el partido manda. Jugaron los del
// partido y los demás anotados quedaron afuera. La lista de esa noche no se
// puede recalcular con fidelidad semanas después, así que no se la usa.
// ============================================================

/** desde esta fecha las noches se cierran solas (las viejas, a mano) */
export const AUTO_CLOSE_FROM = '2026-10-15'

/** marca que deja el cierre automático en events.notes */
export const AUTO_CLOSE_NOTE = 'auto'

/** marca (events.notes) de una noche pasada que una persona reabrió: ya no se cierra sola */
export const REOPENED_NOTE = 'reabierta'

/** el lunes en que una noche sin partido se cierra sola */
export function autoCloseDay(event: PadelEvent): string {
  return addDays(mondayOf(effectiveDate(event)), 7)
}

/** ¿esta noche se va a cerrar sola si nadie hace nada? */
export function closesByItself(event: PadelEvent, cupoSize: number): boolean {
  return (
    isThursdayEvent(event) &&
    event.notes !== REOPENED_NOTE &&
    effectiveDate(event) >= AUTO_CLOSE_FROM &&
    cupoSize >= event.cupos
  )
}

export type AutoClose = { event: PadelEvent; marks: Record<string, NightMark>; reason: 'partido' | 'lunes' }

export function autoClosePlan(input: {
  events: PadelEvent[]
  signups: Signup[]
  matches: Match[]
  abonoMonths: AbonoMonth[]
  rankingPoints: Record<string, number>
  today: string
}): AutoClose[] {
  const { matches, abonoMonths, rankingPoints, today } = input
  const due = input.events
    .filter(
      (e) =>
        isThursdayEvent(e) &&
        (e.status === 'abierta' || e.status === 'confirmada') &&
        e.notes !== REOPENED_NOTE &&
        effectiveDate(e) < today,
    )
    .sort((a, b) => effectiveDate(a).localeCompare(effectiveDate(b)))

  // se cierran en orden: la lista de una noche depende de las anteriores
  let events = input.events
  let signups = input.signups
  const plan: AutoClose[] = []
  for (const e of due) {
    const eventSignups = signups.filter((s) => s.eventId === e.id)
    const month = monthOf(e.date)
    const { lineup } = computeLineup({
      target: e,
      history: events
        .filter((x) => x.id !== e.id)
        .map((x) => ({ event: x, signups: signups.filter((s) => s.eventId === x.id) })),
      abonoMemberIds: membersFor(month, abonoMonths),
      rankingPoints,
      monthPairs: abonoMonths.find((m) => m.month === month)?.pairs ?? [],
      // "jugó" en una noche abierta = un cierre automático que se cortó: sigue en la lista
      candidateIds: eventSignups.filter((s) => s.status === 'anotado' || s.status === 'jugo').map((s) => s.playerId),
      targetSignups: eventSignups,
    })
    const played = new Set(matchesOfNight(e, matches).flatMap((m) => [...m.teamA, ...m.teamB]))
    let marks: Record<string, NightMark>
    let reason: AutoClose['reason']
    if (effectiveDate(e) < AUTO_CLOSE_FROM) {
      // vieja: solo con un partido completo, y el partido manda
      if (played.size < 4) continue
      marks = defaultMarks(e, eventSignups, [...played])
      for (const pid of played) marks[pid] = 'jugo'
      reason = 'partido'
    } else if (played.size > 0) {
      if (!lineup.cupo.every((pid) => played.has(pid))) continue
      marks = defaultMarks(e, eventSignups, lineup.cupo)
      for (const pid of played) marks[pid] = 'jugo' // invitados o reemplazos
      reason = 'partido'
    } else {
      if (today < autoCloseDay(e) || lineup.cupo.length < e.cupos) continue
      marks = defaultMarks(e, eventSignups, lineup.cupo)
      reason = 'lunes'
    }
    plan.push({ event: e, marks, reason })
    // para las noches siguientes, esta ya cuenta como jugada
    const day = effectiveDate(e)
    const changes = resolveNightStatuses(e.id, eventSignups, marks, `${day}T23:00:00Z`, day)
    signups = [
      ...signups.map((s) => changes.find((c) => c.id === s.id) ?? s),
      ...changes.filter((c) => !signups.some((s) => s.id === c.id)),
    ]
    events = events.map((x) => (x.id === e.id ? { ...x, status: 'jugada' as const } : x))
  }
  return plan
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
