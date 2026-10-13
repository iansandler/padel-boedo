import { useMemo } from 'react'
import { useData } from '../../context/DataContext'
import { todayAR } from '../../lib/dates'
import { suggestFor4 } from '../../lib/matchmaker'
import { matchesOfNight, nightPhase, type NightPhase } from '../../lib/night'
import { computeLineup, type Lineup, type PriorityScore } from '../../lib/priority'
import { winProbability } from '../../lib/ratings'
import { effectiveDate, monthOf, type AbonoMonth, type Match, type PadelEvent, type Pair, type Signup } from '../../lib/types'

// Todo lo que una tarjeta del jueves necesita saber de su fecha, calculado
// una vez: fila de prioridad, dónde estoy yo, parejas, partidos, fase.

export type MyStatus =
  | { kind: 'fuera' } // no me anoté
  | { kind: 'adentro'; position: number }
  | { kind: 'espera'; position: number } // 1 = primero en espera
  | { kind: 'cerrada'; status: Signup['status'] } // noche cerrada: cómo terminé

export type NightInfo = {
  event: PadelEvent
  day: string // fecha real (playDate o slot)
  today: string
  phase: NightPhase
  eventSignups: Signup[]
  candidates: string[] // anotados
  lineup: Lineup
  scores: Record<string, PriorityScore>
  me: MyStatus
  /** cómo quedaría yo si me anoto ahora */
  ifIJoin: { inCupo: boolean; position: number } | null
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

export function useNight(event: PadelEvent): NightInfo {
  const { events, signups, players, matches, abonoMonths, computed, myPlayerId } = useData()
  const today = todayAR()

  return useMemo(() => {
    const names = Object.fromEntries(players.map((p) => [p.id, p.name]))
    const eventSignups = signups.filter((s) => s.eventId === event.id)
    const candidates = eventSignups.filter((s) => s.status === 'anotado').map((s) => s.playerId)
    const abonoMonth = abonoMonths.find((m) => m.month === monthOf(event.date))
    const monthPairs = abonoMonth?.pairs ?? []
    const rankingPoints = Object.fromEntries(players.map((p) => [p.id, computed.stats[p.id]?.points ?? 1000]))
    const history = events
      .filter((e) => e.id !== event.id)
      .map((e) => ({ event: e, signups: signups.filter((s) => s.eventId === e.id) }))
    const base = {
      target: event,
      history,
      abonoMemberIds: abonoMonth?.memberIds ?? [],
      rankingPoints,
      monthPairs,
    }
    const { scores, lineup } = computeLineup({ ...base, candidateIds: candidates, targetSignups: eventSignups })

    const phase = nightPhase(event, matches, today)
    const mine = myPlayerId ? eventSignups.find((s) => s.playerId === myPlayerId) : undefined
    let me: MyStatus = { kind: 'fuera' }
    if (event.status === 'jugada' && mine) me = { kind: 'cerrada', status: mine.status }
    else if (myPlayerId && candidates.includes(myPlayerId)) {
      const ci = lineup.cupo.indexOf(myPlayerId)
      me = ci >= 0 ? { kind: 'adentro', position: ci + 1 } : { kind: 'espera', position: lineup.espera.indexOf(myPlayerId) + 1 }
    }

    // simulación: ¿dónde quedaría si me anoto ahora?
    let ifIJoin: NightInfo['ifIJoin'] = null
    if (myPlayerId && me.kind === 'fuera' && event.status !== 'jugada' && event.status !== 'cancelada') {
      const fake: Signup = {
        id: 'sim',
        eventId: event.id,
        playerId: myPlayerId,
        status: 'anotado',
        createdAt: new Date().toISOString(),
      }
      const sim = computeLineup({
        ...base,
        candidateIds: [...candidates, myPlayerId],
        targetSignups: [...eventSignups.filter((s) => s.playerId !== myPlayerId), fake],
      }).lineup
      const ci = sim.cupo.indexOf(myPlayerId)
      ifIJoin = ci >= 0 ? { inCupo: true, position: ci + 1 } : { inCupo: false, position: sim.espera.indexOf(myPlayerId) + 1 }
    }

    const played = eventSignups.filter((s) => s.status === 'jugo').map((s) => s.playerId)
    const roster = event.status === 'jugada' ? played : lineup.cupo
    const saved = event.pairs.length === 2 ? (event.pairs as [Pair, Pair]) : null
    const pairs =
      saved && roster.length === 4 && saved.flat().every((id) => roster.includes(id)) ? saved : null
    const get = (id: string) => computed.ratings[id] ?? { mu: 25, sigma: 25 / 3 }
    const pWinA = pairs ? winProbability(pairs[0].map(get), pairs[1].map(get)) : null

    return {
      event,
      day: effectiveDate(event),
      today,
      phase,
      eventSignups,
      candidates,
      lineup,
      scores,
      me,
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
  }, [event, events, signups, players, matches, abonoMonths, computed, myPlayerId, today])
}

/** las 3 formas de armar parejas con 4 jugadores, la más pareja primero */
export function pairOptions(ids: string[], computed: ReturnType<typeof useData>['computed']) {
  return ids.length === 4 ? suggestFor4(ids, computed.ratings, computed.pairCounts) : []
}

export function teamName(pair: readonly string[], names: Record<string, string>): string {
  return pair.map((id) => names[id] ?? '?').join(' y ')
}
