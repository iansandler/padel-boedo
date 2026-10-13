// Tipos centrales de la app.
// Los partidos son la fuente de verdad: ratings y stats se derivan siempre
// recomputando la historia completa (event sourcing).

export type Player = {
  id: string
  name: string
  active: boolean
  createdAt: string // ISO
  claimedBy?: string // (legacy) última sesión que reclamó este jugador
  claimedUsers?: string[] // todas las sesiones de esta persona (celular, PC, app instalada)
  email?: string // dueño de la cuenta: reclamar este jugador exige conocerlo
  photoUrl?: string // foto de perfil (schema v10); sin foto, iniciales
}

export type SetScore = {
  a: number // games de la pareja A
  b: number // games de la pareja B
}

export type Match = {
  id: string
  date: string // YYYY-MM-DD
  teamA: [string, string] // ids de jugadores
  teamB: [string, string]
  sets: SetScore[]
  notes?: string
  createdAt: string // ISO, desempata partidos del mismo día
  eventId?: string // la fecha del abono a la que pertenece (schema v9)
}

export type Rating = {
  mu: number
  sigma: number
}

// Snapshot del rating de un jugador después de un partido (para el gráfico).
export type RatingPoint = {
  matchId: string
  date: string
  mu: number
  sigma: number
  points: number
}

export type PairKey = string // "idMenor|idMayor"

export type PlayerStats = {
  playerId: string
  rating: Rating
  points: number
  calibrating: boolean
  matches: number
  wins: number
  losses: number
  draws: number // partidos 1-1 en sets sin desempate
  setsWon: number
  setsLost: number
  gamesWon: number
  gamesLost: number
  streak: number // >0 racha ganadora, <0 perdedora (en partidos, ignora empates)
  lastMatchDate?: string
  history: RatingPoint[]
  trend: number // puntos ganados/perdidos en el último partido jugado
  partners: Record<string, { matches: number; wins: number; losses: number; draws: number }>
  opponents: Record<string, { matches: number; wins: number; losses: number; draws: number }>
}

export type ComputedState = {
  ratings: Record<string, Rating>
  stats: Record<string, PlayerStats>
  pairCounts: Record<PairKey, number> // veces que una pareja jugó junta
  matchupCounts: Record<string, number> // veces que se jugó el mismo partido (pareja vs pareja), por matchupKey
}

export function pairKey(p1: string, p2: string): PairKey {
  return p1 < p2 ? `${p1}|${p2}` : `${p2}|${p1}`
}

/** el mismo partido = las mismas dos parejas, sin importar de qué lado */
export function matchupKey(a: [string, string], b: [string, string]): string {
  const ka = pairKey(a[0], a[1])
  const kb = pairKey(b[0], b[1])
  return ka < kb ? `${ka}~${kb}` : `${kb}~${ka}`
}

// Ganador de un partido a nivel sets: 'A' | 'B' | 'draw'
export function matchWinner(sets: SetScore[]): 'A' | 'B' | 'draw' {
  let a = 0
  let b = 0
  for (const s of sets) {
    if (s.a > s.b) a++
    else if (s.b > s.a) b++
  }
  if (a > b) return 'A'
  if (b > a) return 'B'
  return 'draw'
}

export function newId(): string {
  return crypto.randomUUID()
}

// ---------- Módulo Abono: convocatorias, cupos y cuenta corriente ----------

export type EventKind = 'abono' | 'adhoc'
export type EventStatus = 'abierta' | 'confirmada' | 'jugada' | 'cancelada'

export type Pair = [string, string]

// Qué pasó con el turno del club cuando la fecha no se jugó en el abono:
// a_favor = queda a favor del mes siguiente (o de un partido extra)
// perdido = se pagó y se perdió (lo absorben las otras noches del mes)
export type TurnoOutcome = 'a_favor' | 'perdido'

export type PadelEvent = {
  id: string
  date: string // YYYY-MM-DD — el "slot" del jueves: NUNCA cambia (ver playDate)
  kind: EventKind
  cupos: number
  status: EventStatus
  nightCostOverride?: number
  preassigned: string[] // calendario pre-armado (bootstrap): ids de players
  pairs: Pair[] // las parejas del jueves: [[a1,a2],[b1,b2]]
  notes?: string
  createdAt: string
  turno?: TurnoOutcome
  venue?: string // se jugó en otra cancha (pagaron aparte)
  playDate?: string // se pasó a otro día
  recovers?: string // partido extra que usa el turno a favor de esta fecha (id)
}

/** el día en que realmente se juega */
export function effectiveDate(e: PadelEvent): string {
  return e.playDate ?? e.date
}

// cedio = estaba adentro y le dejó el lugar al primero en espera (cuenta como
// quedar afuera, sin penalización)
export type SignupStatus = 'anotado' | 'baja' | 'no_show' | 'jugo' | 'cedio'

export type Signup = {
  id: string
  eventId: string
  playerId: string
  status: SignupStatus
  createdAt: string // orden de confirmación
  cancelledAt?: string
}

export type AbonoMonth = {
  id: string
  month: string // YYYY-MM
  cost: number
  memberIds: string[] // abonados de ese mes (varía mes a mes)
  pairs: Pair[] // parejas fijas del mes ([] = mes libre)
}

export type LedgerType = 'consumo' | 'pago' | 'ajuste'

export type LedgerEntry = {
  id: string
  playerId: string
  date: string // YYYY-MM-DD
  amount: number // positivo = pago/crédito, negativo = consumo/cargo
  type: LedgerType
  eventId?: string
  month: string // YYYY-MM al que imputa
  notes?: string
  createdAt: string
}

export function monthOf(date: string): string {
  return date.slice(0, 7)
}
