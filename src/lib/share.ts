import { fmtDayShort, joinNames, money } from './format'

// Compartir al grupo de WhatsApp: el texto armado + link a la fecha.
// navigator.share abre el selector nativo (WhatsApp incluido); si no hay,
// se copia al portapapeles.
//
// El grupo vive en WhatsApp y no hay notificaciones: estos mensajes SON el
// aviso. Cortos, en el orden en que se leen en el chat, a lo sumo un 🎾 al
// principio. Funciones puras (testeadas en share.test.ts).

const PROD_URL = 'https://padel-boedo.vercel.app'

/** el sitio desde el que se comparte (producción, una preview o la demo) */
export const APP_URL =
  typeof location !== 'undefined' && /^https?:\/\//.test(location.origin) ? location.origin : PROD_URL

export async function shareText(text: string): Promise<'shared' | 'copied' | 'cancelled'> {
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({ text })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
    }
  }
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'cancelled'
  }
}

/** link a una fecha (por su día de abono, que nunca cambia) */
export function nightLink(slotDate: string, base: string = APP_URL): string {
  return `${base}/fecha/${slotDate}`
}

const lines = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join('\n')

// ---------- la fecha del jueves ----------

export type NightShare = {
  /** el día en que se juega (playDate o el slot) */
  day: string
  /** el día del abono (para el link) */
  slotDate: string
  phase: 'proxima' | 'abierta' | 'hoy' | 'por_cargar' | 'jugada' | 'suspendida'
  /** hoy es el lunes en que abrió la lista (el lunes tiene prioridad) */
  openingMonday: boolean
  /** el lunes en que abre la lista */
  opensOn: string
  cupos: number
  /** nombres, en orden */
  cupo: string[]
  espera: string[]
  /** parejas del jueves ya armadas: [[a, b], [c, d]] */
  pairs?: [[string, string], [string, string]] | null
  /** jugaron (noche cerrada sin resultado) */
  played?: string[]
  venue?: string
  /** noche jugada con resultado */
  result?: ResultShare
  /** suspendida */
  suspension?: SuspendShare
  base?: string
}

/** el mensaje de la fecha según el momento: abre la lista / lista / hoy / ¿cómo salió? */
export function nightMessage(n: NightShare): string {
  const link = nightLink(n.slotDate, n.base)
  const day = fmtDayShort(n.day)
  const free = n.cupos - n.cupo.length
  const espera = n.espera.length > 0 && `Espera: ${n.espera.map((x, i) => `${i + 1}º ${x}`).join(' · ')}`
  switch (n.phase) {
    case 'proxima':
      return lines(`🎾 ${day} · la lista abre el lunes ${fmtDayShort(n.opensOn).split(' ')[1]}`, 'El lunes tiene prioridad.', link)
    case 'abierta':
      if (n.openingMonday)
        return lines(
          `🎾 ${day} · abrió la lista`,
          'Anotate hoy: el lunes tiene prioridad.',
          n.cupo.length > 0 && `Anotados: ${joinNames(n.cupo)} (${n.cupo.length} de ${n.cupos})`,
          link,
        )
      return lines(
        `🎾 ${day}`,
        n.cupo.length > 0 && `Juegan: ${joinNames(n.cupo)}`,
        free > 0 && `Falta${free === 1 ? '' : 'n'} ${free}: anotate acá`,
        espera,
        link,
      )
    case 'hoy':
      return lines(
        `🎾 Hoy · ${day}`,
        n.pairs
          ? `${joinNames(n.pairs[0])} vs ${joinNames(n.pairs[1])}`
          : n.cupo.length > 0 && `Juegan: ${joinNames(n.cupo)}`,
        free > 0 && `Falta${free === 1 ? '' : 'n'} ${free}: anotate acá`,
        espera,
        link,
      )
    case 'por_cargar':
      return lines(
        `🎾 ${day} · ¿cómo salió?`,
        n.cupo.length > 0 && `Jugaron ${joinNames(n.cupo)}.`,
        `Cargá el resultado: ${link}`,
      )
    case 'jugada':
      if (n.result) return resultMessage(n.result)
      return lines(
        `🎾 ${day}`,
        n.played && n.played.length > 0 && `Jugaron ${joinNames(n.played)}.`,
        n.venue && `En ${n.venue} · pagaron aparte.`,
        link,
      )
    case 'suspendida':
      return n.suspension ? suspendMessage(n.suspension) : lines(`${day}: no se juega.`, link)
  }
}

// ---------- el resultado ----------

export type ResultShare = {
  day: string
  slotDate: string
  teamA: [string, string]
  teamB: [string, string]
  sets: { a: number; b: number }[]
  venue?: string
  base?: string
}

/** "Ganaron Ian y Fran 6-3 4-6 6-2 / contra Tomi y Lucas" (marcador desde el ganador) */
export function resultMessage(r: ResultShare): string {
  let a = 0
  let b = 0
  for (const s of r.sets) {
    if (s.a > s.b) a++
    else if (s.b > s.a) b++
  }
  const link = nightLink(r.slotDate, r.base)
  const head = `🎾 ${fmtDayShort(r.day)}`
  const venue = r.venue && `En ${r.venue} · pagaron aparte.`
  if (a === b) {
    const score = r.sets.map((s) => `${s.a}-${s.b}`).join(' ')
    return lines(head, `Empataron ${joinNames(r.teamA)} con ${joinNames(r.teamB)}: ${score}`, venue, `Votá la figura: ${link}`)
  }
  const aWon = a > b
  const winners = aWon ? r.teamA : r.teamB
  const losers = aWon ? r.teamB : r.teamA
  const score = r.sets.map((s) => (aWon ? `${s.a}-${s.b}` : `${s.b}-${s.a}`)).join(' ')
  return lines(head, `Ganaron ${joinNames(winners)} ${score}`, `contra ${joinNames(losers)}`, venue, `Votá la figura: ${link}`)
}

// ---------- me bajo ----------

export type DropShare = {
  day: string
  slotDate: string
  /** me bajé el mismo día del partido */
  sameDay: boolean
  /** cedí mi lugar (en vez de bajarme) */
  ceded: boolean
  /** el que entra en mi lugar, si hay */
  entra?: string
  /** el lunes que abre la lista nada es firme hasta las 24 */
  provisional?: boolean
  /** lugares libres que quedan (si no entra nadie); 1 por defecto */
  free?: number
  /** cómo queda la lista */
  juegan: string[]
  base?: string
}

export function dropMessage(d: DropShare): string {
  const link = nightLink(d.slotDate, d.base)
  const day = fmtDayShort(d.day)
  if (d.entra) {
    const entra = `${d.provisional ? 'Por ahora entra' : 'Entra'} ${d.entra}.`
    const head = d.ceded
      ? `Le dejo mi lugar del ${day.toLowerCase()} a ${d.entra}${d.provisional ? ' (por ahora)' : ''}.`
      : d.sameDay
        ? `Hoy no llego. ${entra}`
        : `Me bajo del ${day.toLowerCase()}. ${entra}`
    return lines(
      head,
      d.juegan.length > 0 && `Juegan: ${joinNames(d.juegan)}`,
      d.provisional && 'Hasta la medianoche la lista puede cambiar.',
      link,
    )
  }
  const free = Math.max(1, d.free ?? 1)
  const quedan = free === 1 ? 'queda 1 lugar' : `quedan ${free} lugares`
  return lines(
    d.sameDay ? `Hoy no llego: ${quedan}.` : `Me bajo del ${day.toLowerCase()}: ${quedan}.`,
    `¿Alguien? Anotate acá: ${link}`,
  )
}

// ---------- no se juega / otro día / partido extra ----------

export type SuspendShare = {
  day: string
  aFavor: boolean
  /** el precio del turno que queda a favor (0 = no se dice) */
  amount: number
  /** "noviembre" */
  nextMonth: string
}

export function suspendMessage(s: SuspendShare): string {
  const head = `${fmtDayShort(s.day)}: no se juega.`
  if (!s.aFavor) return lines(head, 'El turno se pierde.')
  return lines(
    head,
    s.amount > 0 ? `El turno queda a favor: ${money(s.amount)} menos en ${s.nextMonth}.` : 'El turno queda a favor.',
  )
}

export function movedMessage(m: { from: string; to: string; slotDate: string; names: string[]; base?: string }): string {
  return lines(
    `El ${fmtDayShort(m.from).toLowerCase()} pasa al ${fmtDayShort(m.to).toLowerCase()}.`,
    m.names.length > 0 && `Siguen los mismos anotados: ${joinNames(m.names)}`,
    nightLink(m.slotDate, m.base),
  )
}

export function recoveryMessage(r: { date: string; sourceDay: string; base?: string }): string {
  return lines(
    `🎾 Partido extra el ${fmtDayShort(r.date).toLowerCase()}, con el turno a favor del ${fmtDayShort(r.sourceDay).split(' ')[1]} (ya está pago).`,
    `Anotate: ${nightLink(r.date, r.base)}`,
  )
}
