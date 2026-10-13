import { addDays, atNoon, todayAR } from '../lib/dates'
import type { AbonoMonth, LedgerEntry, Match, PadelEvent, Player, Signup } from '../lib/types'
import type { GroupData, GroupInfo } from './store'

// Datos de prueba para la versión DEMO (VITE_DEMO=1): se guardan solo en el
// navegador, nunca tocan la base real. Las fechas se arman alrededor de hoy
// para que se vean todos los estados: una noche sin cargar, la de esta
// semana con lista de espera, las próximas y resultados viejos.

const NAMES = ['Ian', 'Lucas', 'Fran', 'Colo', 'Guido', 'Sebi', 'Gabi', 'Nico']
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

/** el jueves de la semana de `date` (semana lunes-domingo) */
function thursdayOf(date: string): string {
  const dow = (atNoon(date).getDay() + 6) % 7 // 0 = lunes
  return addDays(date, 3 - dow)
}

export const DEMO_ME_EMAIL = 'demo@padel.local'

export function demoBlob(today: string = todayAR()): { group: GroupInfo; data: GroupData } {
  const players: Player[] = NAMES.map((name, i) => ({
    id: id(i + 1),
    name,
    active: true,
    createdAt: '2026-08-20T10:00:00Z',
    ...(i === 0 ? { claimedBy: 'local-user', email: DEMO_ME_EMAIL } : {}),
  }))
  const pid = Object.fromEntries(players.map((p) => [p.name, p.id]))

  // esta semana (si hoy ya pasó el jueves, la que viene)
  const thisThu = today > thursdayOf(today) ? addDays(thursdayOf(today), 7) : thursdayOf(today)
  const thu = (k: number) => addDays(thisThu, 7 * k)

  let n = 100
  const ev = (date: string, status: PadelEvent['status'] = 'abierta'): PadelEvent => ({
    id: id(n++),
    date,
    kind: 'abono',
    cupos: 4,
    status,
    preassigned: [],
    pairs: [],
    createdAt: addDays(date, -30) + 'T10:00:00Z',
  })
  const events = [ev(thu(-3), 'jugada'), ev(thu(-2), 'jugada'), ev(thu(-1)), ev(thu(0)), ev(thu(1)), ev(thu(2)), ev(thu(3))]
  const [e3, e2, e1, e0] = events

  const signups: Signup[] = []
  const su = (e: PadelEvent, name: string, status: Signup['status'], hoursAfterMonday = 2) =>
    signups.push({
      id: id(n++),
      eventId: e.id,
      playerId: pid[name],
      status,
      createdAt: `${addDays(e.date, -3)}T${String(10 + hoursAfterMonday).padStart(2, '0')}:00:00Z`,
    })
  ;['Ian', 'Lucas', 'Fran', 'Sebi'].forEach((x) => su(e3, x, 'jugo'))
  su(e3, 'Gabi', 'anotado', 4)
  ;['Ian', 'Lucas', 'Gabi', 'Nico'].forEach((x) => su(e2, x, 'jugo'))
  su(e2, 'Fran', 'anotado', 4)
  su(e2, 'Sebi', 'anotado', 5)
  ;['Lucas', 'Fran', 'Sebi', 'Gabi'].forEach((x) => su(e1, x, 'anotado'))
  ;['Ian', 'Lucas', 'Fran', 'Gabi'].forEach((x) => su(e0, x, 'anotado'))
  su(e0, 'Colo', 'anotado', 0) // se anotó primero, pero casi nunca viene

  // historia más vieja (sin fecha del abono): para que Ranking, insignias y
  // el análisis de Partidos tengan algo que mostrar
  const older: [number, string[], string[], [number, number][]][] = [
    [-10, ['Ian', 'Gabi'], ['Fran', 'Colo'], [[6, 3], [6, 4]]],
    [-9, ['Lucas', 'Sebi'], ['Guido', 'Nico'], [[6, 4], [6, 2]]],
    [-8, ['Ian', 'Lucas'], ['Gabi', 'Nico'], [[4, 6], [6, 3], [6, 4]]],
    [-7, ['Fran', 'Guido'], ['Colo', 'Sebi'], [[6, 2], [6, 3]]],
    [-6, ['Ian', 'Gabi'], ['Lucas', 'Nico'], [[6, 4], [4, 6], [6, 2]]],
    [-5, ['Colo', 'Nico'], ['Ian', 'Fran'], [[6, 4], [7, 5]]],
    [-4, ['Gabi', 'Lucas'], ['Sebi', 'Guido'], [[6, 1], [6, 2]]],
  ]
  const matches: Match[] = [
    ...older.map(([k, a, b, sets], i) => ({
      id: id(880 + i),
      date: thu(k),
      teamA: [pid[a[0]], pid[a[1]]] as [string, string],
      teamB: [pid[b[0]], pid[b[1]]] as [string, string],
      sets: sets.map(([x, y]) => ({ a: x, b: y })),
      createdAt: thu(k) + 'T23:30:00Z',
    })),
    {
      id: id(900),
      date: e3.date,
      teamA: [pid.Ian, pid.Lucas],
      teamB: [pid.Fran, pid.Sebi],
      sets: [
        { a: 6, b: 4 },
        { a: 3, b: 6 },
        { a: 6, b: 3 },
      ],
      createdAt: e3.date + 'T23:30:00Z',
    },
    {
      id: id(901),
      date: e2.date,
      teamA: [pid.Ian, pid.Gabi],
      teamB: [pid.Lucas, pid.Nico],
      sets: [
        { a: 6, b: 2 },
        { a: 6, b: 4 },
      ],
      createdAt: e2.date + 'T23:30:00Z',
    },
  ]

  const months = [...new Set(events.map((e) => e.date.slice(0, 7)))]
  const abonoMonths: AbonoMonth[] = months.slice(0, -1).map((month, i) => ({
    id: id(800 + i),
    month,
    cost: 200000,
    memberIds: players.map((p) => p.id),
    pairs: [],
  }))
  const firstMonth = months[0]
  const ledger: LedgerEntry[] = players.map((p, i) => ({
    id: id(700 + i),
    playerId: p.id,
    date: `${firstMonth}-01`,
    amount: 25000,
    type: 'pago',
    month: firstMonth,
    createdAt: `${firstMonth}-01T10:00:00Z`,
  }))

  return {
    group: { id: 'local-group', name: 'Pádel Boedo (demo)', role: 'admin', abonoWeekday: 4, abonoCupos: 4 },
    data: { players, matches, events, signups, abonoMonths, ledger, voteSummary: [] },
  }
}
