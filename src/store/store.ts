import type {
  AbonoMonth,
  LedgerEntry,
  Match,
  PadelEvent,
  Player,
  Signup,
} from '../lib/types'

export type GroupInfo = {
  id: string
  name: string
  role: 'admin' | 'member' // admin = el primer registrado (Ian)
  abonoWeekday: number | null // 0=domingo … 6=sábado; null = sin configurar
  abonoCupos: number
}

export type VoteSummary = { eventId: string; playerId: string; avg: number; votes: number }

export type GroupData = {
  players: Player[]
  matches: Match[]
  events: PadelEvent[]
  signups: Signup[]
  abonoMonths: AbonoMonth[]
  ledger: LedgerEntry[]
  voteSummary: VoteSummary[]
}

// Persistencia de DATOS. App interna de grupo único:
//  - LocalStore: localStorage (modo dev, sin login)
//  - SupabaseStore: base compartida con RLS
export interface Store {
  readonly mode: 'local' | 'supabase'
  /** grupo del usuario logueado ([] si aún no se registró) */
  listGroups(): Promise<GroupInfo[]>
  /** jugadores reclamables para "¿Quién sos?" (antes de registrarse) */
  listClaimable(): Promise<{ id: string; name: string; hasEmail: boolean }[]>
  /** registro: crear jugador nuevo (name) O reclamar uno existente (claimPlayerId); el email es el dueño */
  registerMember(name: string | null, claimPlayerId: string | null, email: string): Promise<{ playerId: string }>
  setAbonoConfig(groupId: string, weekday: number | null, cupos: number): Promise<void>
  load(groupId: string): Promise<GroupData>
  savePlayer(p: Player, groupId: string): Promise<void>
  saveMatch(m: Match, groupId: string): Promise<void>
  deleteMatch(id: string): Promise<void>
  saveEvent(e: PadelEvent, groupId: string): Promise<void>
  saveSignup(s: Signup, groupId: string): Promise<void>
  saveAbonoMonth(m: AbonoMonth, groupId: string): Promise<void>
  /** borrar la config de un mes (solo tiene sentido si no tuvo movimientos) */
  deleteAbonoMonth(id: string): Promise<void>
  addLedger(entries: LedgerEntry[], groupId: string): Promise<void>
  deleteLedger(id: string): Promise<void>
  deleteLedgerByEvent(eventId: string): Promise<void>
  /** nota de la noche (anónima, estadística pura): votar y ver mis votos */
  castNightVote(eventId: string, targetPlayerId: string, score: number): Promise<void>
  myNightVotes(eventId: string): Promise<{ playerId: string; score: number }[]>
}
