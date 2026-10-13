import { describe, expect, it } from 'vitest'
import { addDays } from './dates'
import { computeLineup, dropAction, membersFor } from './priority'
import type { PadelEvent, Signup } from './types'

// Simulaciones de varias semanas: se arma la fila, juegan los del cupo, la
// espera queda "anotado" (afuera) y esa noche pasa a la historia.

let seq = 0
const nid = () => `s-${seq++}`

type Night = { event: PadelEvent; signups: Signup[] }

function playNight(history: Night[], date: string, signers: string[], members: string[]): { night: Night; cupo: string[] } {
  const event: PadelEvent = {
    id: nid(),
    date,
    kind: 'abono',
    cupos: 4,
    status: 'abierta',
    preassigned: [],
    pairs: [],
    createdAt: date + 'T00:00:00Z',
  }
  // todos se anotan el lunes a la misma hora (desempata el resto)
  const monday = addDays(date, -3)
  const signups: Signup[] = signers.map((p) => ({
    id: nid(),
    eventId: event.id,
    playerId: p,
    status: 'anotado',
    createdAt: monday + 'T13:00:00Z',
  }))
  const { lineup } = computeLineup({
    target: event,
    candidateIds: signers,
    targetSignups: signups,
    history,
    abonoMemberIds: members,
    rankingPoints: {},
    monthPairs: [],
  })
  const played = new Set(lineup.cupo)
  return {
    cupo: lineup.cupo,
    night: {
      event: { ...event, status: 'jugada' },
      signups: signups.map((s) => ({ ...s, status: played.has(s.playerId) ? 'jugo' : 'anotado' })),
    },
  }
}

function thursdays(from: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => addDays(from, 7 * i))
}

describe('rotación con la disponibilidad', () => {
  it('5 habituales durante 10 fechas: cada uno queda afuera 2 veces y nunca dos seguidas', () => {
    const R = ['r1', 'r2', 'r3', 'r4', 'r5']
    const history: Night[] = []
    const outs: string[] = []
    for (const date of thursdays('2026-10-01', 10)) {
      const { night, cupo } = playNight(history, date, R, R)
      history.push(night)
      outs.push(R.find((r) => !cupo.includes(r))!)
    }
    for (const r of R) expect(outs.filter((o) => o === r)).toHaveLength(2)
    for (let i = 1; i < outs.length; i++) expect(outs[i]).not.toBe(outs[i - 1])
  })

  it('el Colo, que aparece cada tanto, no le gana a los habituales', () => {
    const R = ['r1', 'r2', 'r3', 'r4', 'r5']
    const members = [...R, 'colo']
    const history: Night[] = []
    let coloPlayed = 0
    let coloShowed = 0
    thursdays('2026-09-03', 16).forEach((date, i) => {
      const colo = i % 4 === 3 // aparece una de cada 4
      const signers = colo ? [...R, 'colo'] : R
      const { night, cupo } = playNight(history, date, signers, members)
      history.push(night)
      if (colo) {
        coloShowed++
        if (cupo.includes('colo')) coloPlayed++
      }
    })
    // antes entraba SIEMPRE que aparecía (jugó 0 en el mes); ahora casi nunca
    expect(coloShowed).toBe(4)
    expect(coloPlayed).toBeLessThan(coloShowed)
  })

  it('alguien que vuelve y se anota todas las semanas recupera la prioridad en pocas fechas', () => {
    const R = ['r1', 'r2', 'r3', 'r4', 'r5']
    const members = [...R, 'nuevo']
    const history: Night[] = []
    for (const date of thursdays('2026-09-03', 8)) history.push(playNight(history, date, R, members).night)
    let firstIn = -1
    thursdays('2026-10-29', 8).forEach((date, i) => {
      const { night, cupo } = playNight(history, date, [...R, 'nuevo'], members)
      history.push(night)
      if (firstIn < 0 && cupo.includes('nuevo')) firstIn = i
    })
    expect(firstIn).toBeGreaterThanOrEqual(0)
    expect(firstIn).toBeLessThanOrEqual(5)
  })
})

describe('bajarse: opciones según dónde estás', () => {
  const lineup = { cupo: ['a', 'b', 'c', 'd'], espera: ['e'], pairsIn: [] }

  it('en espera: salir sin costo', () => {
    expect(dropAction(lineup, 'e', '2026-10-15', '2026-10-13')).toEqual({ kind: 'salir-espera' })
  })
  it('adentro con alguien esperando: ceder o bajarse (antes del día no resta)', () => {
    expect(dropAction(lineup, 'a', '2026-10-15', '2026-10-13')).toEqual({
      kind: 'baja-o-ceder',
      firstWaiting: 'e',
      sameDay: false,
    })
    expect(dropAction(lineup, 'a', '2026-10-15', '2026-10-15')).toMatchObject({ sameDay: true })
  })
  it('adentro sin nadie esperando: baja', () => {
    expect(dropAction({ ...lineup, espera: [] }, 'a', '2026-10-15', '2026-10-14')).toEqual({ kind: 'baja', sameDay: false })
  })
})

describe('membersFor', () => {
  const m = (month: string, memberIds: string[]) => ({ id: month, month, cost: 1, memberIds, pairs: [] })
  it('usa los abonados del mes si está configurado', () => {
    expect(membersFor('2026-11', [m('2026-10', ['a', 'b']), m('2026-11', ['c'])])).toEqual(['c'])
  })
  it('sin configurar: hereda los del último mes configurado', () => {
    expect(membersFor('2026-12', [m('2026-10', ['a']), m('2026-11', ['b', 'c'])])).toEqual(['b', 'c'])
  })
  it('mes configurado sin abonados: también hereda', () => {
    expect(membersFor('2026-11', [m('2026-10', ['a']), m('2026-11', [])])).toEqual(['a'])
  })
  it('nunca hereda de un mes posterior', () => {
    expect(membersFor('2026-10', [m('2026-11', ['a'])])).toEqual([])
  })
})
