import { useMemo } from 'react'
import { useData } from '../../context/DataContext'
import { shiftMonth, todayAR } from '../../lib/dates'
import { monthName, joinNames } from '../../lib/format'
import { suggestFor4 } from '../../lib/matchmaker'
import { turnPrice } from '../../lib/money'
import { matchesOfNight, nightPhase, type NightPhase } from '../../lib/night'
import { computeLineup, membersFor, mondayOf, type Lineup, type PriorityScore } from '../../lib/priority'
import { winProbability } from '../../lib/ratings'
import { nightMessage, recoveryMessage, type NightShare } from '../../lib/share'
import { effectiveDate, monthOf, type AbonoMonth, type Match, type PadelEvent, type Pair, type Signup } from '../../lib/types'

// Todo lo que una tarjeta del jueves necesita saber de su fecha, calculado
// una vez: fila de prioridad, dónde estoy yo, parejas, partidos, fase.

export type MyStatus =
  | { kind: 'fuera' } // no me anoté
  | { kind: 'adentro'; position: number }
  | { kind: 'espera'; position: number } // 1 = primero en espera
  | { kind: 'cerrada'; status: Signup['status'] } // noche cerrada: cómo terminé

/** por qué mi lugar todavía no es firme: alguien que se anote hoy (dentro
 *  del día manda el puntaje) o, si soy invitado, un abonado (eso no vence) */
export type Risk = 'hoy' | 'abonado'

export type NightInfo = {
  event: PadelEvent
  day: string // fecha real (playDate o slot)
  today: string
  phase: NightPhase
  /** hoy es el lunes en que abre la lista (del abono) */
  openingMonday: boolean
  eventSignups: Signup[]
  candidates: string[] // anotados
  lineup: Lineup
  scores: Record<string, PriorityScore>
  me: MyStatus
  /** mi lugar ya no se mueve (= risk null) */
  firm: boolean
  /** quién me puede pasar todavía (null = nadie) */
  risk: Risk | null
  /** cómo quedaría yo si me anoto ahora (firm: ídem, para ese lugar) */
  ifIJoin: { inCupo: boolean; position: number; firm: boolean } | null
  abonoMonth: AbonoMonth | undefined
  monthPairs: Pair[]
  /** parejas guardadas, si siguen valiendo para los 4 de adentro */
  pairs: [Pair, Pair] | null
  pWinA: number | null
  matches: Match[]
  played: string[]
  outIds: string[] // quedaron afuera (anotados en una noche jugada)
  cededIds: string[]
  noShowIds: string[]
  names: Record<string, string>
}

type NightData = Pick<
  ReturnType<typeof useData>,
  'events' | 'signups' | 'players' | 'matches' | 'abonoMonths' | 'computed' | 'myPlayerId'
>

/** la fila de prioridad de una fecha (Registro la usa para saber quién jugó una noche sin cerrar) */
export function nightLineup(event: PadelEvent, d: NightData) {
  const { events, signups, players, abonoMonths, computed } = d
  const eventSignups = signups.filter((s) => s.eventId === event.id)
  const candidates = eventSignups.filter((s) => s.status === 'anotado').map((s) => s.playerId)
  const abonoMonth = abonoMonths.find((m) => m.month === monthOf(event.date))
  const monthPairs = abonoMonth?.pairs ?? []
  const rankingPoints = Object.fromEntries(players.map((p) => [p.id, computed.stats[p.id]?.points ?? 1000]))
  const history = events
    .filter((e) => e.id !== event.id)
    .map((e) => ({ event: e, signups: signups.filter((s) => s.eventId === e.id) }))
  const abonoMemberIds = membersFor(monthOf(event.date), abonoMonths)
  const base = { target: event, history, abonoMemberIds, rankingPoints, monthPairs }
  const { scores, lineup } = computeLineup({ ...base, candidateIds: candidates, targetSignups: eventSignups })

  /** la fila si ahora se anotan estos (inscripción nueva, con la hora de ahora) */
  const simulate = (joiners: string[]): Lineup => {
    const now = new Date().toISOString()
    const fakes: Signup[] = joiners.map((pid) => ({
      id: `sim:${pid}`,
      eventId: event.id,
      playerId: pid,
      status: 'anotado',
      createdAt: now,
    }))
    return computeLineup({
      ...base,
      candidateIds: [...candidates, ...joiners],
      targetSignups: [...eventSignups.filter((s) => !joiners.includes(s.playerId)), ...fakes],
    }).lineup
  }

  return { eventSignups, candidates, abonoMonth, abonoMemberIds, monthPairs, scores, lineup, simulate }
}

export function buildNight(event: PadelEvent, d: NightData, today: string): NightInfo {
  const { players, matches, computed, myPlayerId } = d
  const names = Object.fromEntries(players.map((p) => [p.id, p.name]))
  const { eventSignups, candidates, abonoMonth, abonoMemberIds, monthPairs, scores, lineup, simulate } = nightLineup(
    event,
    d,
  )

  const phase = nightPhase(event, matches, today)
  const openingMonday = event.kind === 'abono' && today === mondayOf(event.date)
  const mine = myPlayerId ? eventSignups.find((s) => s.playerId === myPlayerId) : undefined
  let me: MyStatus = { kind: 'fuera' }
  if (event.status === 'jugada' && mine) me = { kind: 'cerrada', status: mine.status }
  else if (myPlayerId && candidates.includes(myPlayerId)) {
    const ci = lineup.cupo.indexOf(myPlayerId)
    me = ci >= 0 ? { kind: 'adentro', position: ci + 1 } : { kind: 'espera', position: lineup.espera.indexOf(myPlayerId) + 1 }
  }

  // ¿firme? Alguien que se anote después me pasa solo si se anota el mismo
  // día que yo (dentro del día manda el puntaje: el lunes en que abre, hasta
  // medianoche) o si yo soy invitado y él abonado (los abonados van primero,
  // cualquier día). Peor caso: se anotan AHORA todos los activos que faltan.
  const open = event.status !== 'jugada' && event.status !== 'cancelada'
  const rest = players.filter((p) => p.active && p.id !== myPlayerId && !candidates.includes(p.id)).map((p) => p.id)
  const riskFor = (withMe: boolean): Risk | null => {
    if (!myPlayerId || rest.length === 0) return null
    const lands = (others: string[]) => simulate(withMe ? [myPlayerId, ...others] : others).cupo.includes(myPlayerId)
    if (lands(rest)) return null
    // invitado que queda afuera aunque se anoten solo los abonados: no vence a medianoche
    const members = rest.filter((id) => abonoMemberIds.includes(id))
    return !abonoMemberIds.includes(myPlayerId) && members.length > 0 && !lands(members) ? 'abonado' : 'hoy'
  }
  const risk = me.kind === 'adentro' && open ? riskFor(false) : null

  // simulación: ¿dónde quedaría si me anoto ahora?
  let ifIJoin: NightInfo['ifIJoin'] = null
  if (myPlayerId && me.kind === 'fuera' && open) {
    const sim = simulate([myPlayerId])
    const ci = sim.cupo.indexOf(myPlayerId)
    ifIJoin =
      ci >= 0
        ? { inCupo: true, position: ci + 1, firm: riskFor(true) === null }
        : { inCupo: false, position: sim.espera.indexOf(myPlayerId) + 1, firm: true }
  }

  const played = eventSignups.filter((s) => s.status === 'jugo').map((s) => s.playerId)
  const roster = event.status === 'jugada' ? played : lineup.cupo
  const saved = event.pairs.length === 2 ? (event.pairs as [Pair, Pair]) : null
  const pairs = saved && roster.length === 4 && saved.flat().every((id) => roster.includes(id)) ? saved : null
  const get = (id: string) => computed.ratings[id] ?? { mu: 25, sigma: 25 / 3 }
  const pWinA = pairs ? winProbability(pairs[0].map(get), pairs[1].map(get)) : null

  return {
    event,
    day: effectiveDate(event),
    today,
    phase,
    openingMonday,
    eventSignups,
    candidates,
    lineup,
    scores,
    me,
    firm: risk === null,
    risk,
    ifIJoin,
    abonoMonth,
    monthPairs,
    pairs,
    pWinA,
    matches: matchesOfNight(event, matches),
    played,
    outIds: event.status === 'jugada' ? candidates : [],
    cededIds: eventSignups.filter((s) => s.status === 'cedio').map((s) => s.playerId),
    noShowIds: eventSignups.filter((s) => s.status === 'no_show').map((s) => s.playerId),
    names,
  }
}

export function useNight(event: PadelEvent): NightInfo {
  const { events, signups, players, matches, abonoMonths, computed, myPlayerId } = useData()
  const today = todayAR()

  return useMemo(
    () => buildNight(event, { events, signups, players, matches, abonoMonths, computed, myPlayerId }, today),
    [event, events, signups, players, matches, abonoMonths, computed, myPlayerId, today],
  )
}

/** lo que se manda al grupo de esta fecha (ver nightMessage en lib/share.ts) */
export function nightShareOf(night: NightInfo, events: PadelEvent[], abonoMonths: AbonoMonth[]): NightShare {
  const { event, names, lineup, day } = night
  const nm = (ids: readonly string[]) => ids.map((id) => names[id] ?? '?')
  const duo = (p: readonly string[]) => nm(p) as [string, string]
  const m = night.matches[0]
  const month = monthOf(event.date)
  const aFavor = event.turno === 'a_favor'
  // plata a favor solo si es del abono y ningún partido extra usó el turno (lo mismo que cuenta Plata)
  const credit = aFavor && event.kind === 'abono' && !recoveryOf(event, events)
  return {
    day,
    slotDate: event.date,
    phase: night.phase,
    openingMonday: night.openingMonday,
    opensOn: mondayOf(event.date),
    cupos: event.cupos,
    cupo: nm(lineup.cupo),
    espera: nm(lineup.espera),
    pairs: night.pairs ? [duo(night.pairs[0]), duo(night.pairs[1])] : null,
    played: nm(night.played),
    venue: event.venue,
    result: m
      ? { day, slotDate: event.date, teamA: duo(m.teamA), teamB: duo(m.teamB), sets: m.sets, venue: event.venue }
      : undefined,
    suspension:
      night.phase === 'suspendida'
        ? {
            day,
            aFavor,
            amount: credit ? turnPrice(month, abonoMonths, events) : 0,
            nextMonth: monthName(shiftMonth(month, 1)),
          }
        : undefined,
  }
}

/** lo que se manda de esta fecha: si se suspendió y ya tiene partido extra, se avisa ese */
export function nightShareText(night: NightInfo, events: PadelEvent[], abonoMonths: AbonoMonth[]): string {
  const rec = night.phase === 'suspendida' ? recoveryOf(night.event, events) : undefined
  if (rec) return recoveryMessage({ date: rec.playDate ?? rec.date, sourceDay: night.day })
  return nightMessage(nightShareOf(night, events, abonoMonths))
}

/** el partido extra que usa el turno de esta fecha, si hay */
export function recoveryOf(event: PadelEvent, events: PadelEvent[]): PadelEvent | undefined {
  return events.find((e) => e.recovers === event.id && e.status !== 'cancelada')
}

type Computed = ReturnType<typeof useData>['computed']

/** las 3 formas de armar parejas con 4 jugadores, la más pareja primero
 *  (matchupCounts: para decir si se repite el partido entero o solo una pareja) */
export function pairOptions(ids: string[], computed: Computed) {
  return ids.length === 4 ? suggestFor4(ids, computed.ratings, computed.pairCounts, computed.matchupCounts) : []
}

/** el pronóstico es aproximado si alguno de estos todavía está calibrando
 *  (pocos partidos: sus puntos se acomodan); null si ninguno */
export function calibratingNote(ids: readonly string[], computed: Computed, names: Record<string, string>): string | null {
  // sin estadísticas = nunca jugó: calibrando
  const cal = ids.filter((id) => computed.stats[id]?.calibrating ?? true)
  if (cal.length === 0) return null
  if (cal.length === ids.length && ids.length > 2) return `Pronóstico aproximado: los ${ids.length} están calibrando`
  const who = joinNames(cal.map((id) => names[id] ?? '?'))
  return `Pronóstico aproximado: ${who} ${cal.length === 1 ? 'está' : 'están'} calibrando`
}

export function teamName(pair: readonly string[], names: Record<string, string>): string {
  return pair.map((id) => names[id] ?? '?').join(' y ')
}
