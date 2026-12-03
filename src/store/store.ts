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

/** campos de una fecha que se pueden cambiar sueltos; null = borrar el valor */
export type EventPatch = {
  status?: PadelEvent['status']
  cupos?: number
  pairs?: PadelEvent['pairs']
  turno?: PadelEvent['turno'] | null
  venue?: string | null
  playDate?: string | null
  /** nota interna de la fecha ('auto' = se cerró sola) */
  notes?: string | null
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
  /**
   * Crea al jugador (si es nuevo) o guarda SOLO lo que cambió: nombre, activo,
   * foto. Nunca toca el vínculo con la cuenta (claimedBy / claimedUsers), y el
   * email solo si quien llama lo está cambiando (ver playerChanges).
   * `changed`: opcional, para decir explícitamente qué campos se cambian.
   */
  savePlayer(p: Player, groupId: string, changed?: readonly PlayerField[]): Promise<void>
  /** sube la foto de un jugador (ya achicada) y devuelve su URL pública */
  uploadPlayerPhoto(playerId: string, photo: Blob): Promise<string>
  /** borra una foto vieja (si no se puede, queda: no rompe nada) */
  deletePlayerPhoto(url: string): Promise<void>
  saveMatch(m: Match, groupId: string): Promise<void>
  deleteMatch(id: string): Promise<void>
  saveEvent(e: PadelEvent, groupId: string): Promise<void>
  /** cambiar SOLO algunos campos de una fecha (nunca pisa lo que cambió otro dispositivo) */
  patchEvent(id: string, patch: EventPatch): Promise<void>
  /** cerrar una fecha SOLO si sigue abierta (cierre automático: si otro
   *  dispositivo ya la cerró, no hace nada y devuelve false) */
  closeEventIfOpen(id: string, notes: string): Promise<boolean>
  /** borrar una fecha del abono creada por error (solo si no tiene inscripciones) */
  deleteEvent(id: string): Promise<void>
  saveSignup(s: Signup, groupId: string): Promise<void>
  /** salir de la lista de espera: la inscripción se borra (no penaliza ni suma) */
  deleteSignup(id: string): Promise<void>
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

/** lo único de un jugador que savePlayer puede escribir (el vínculo con la cuenta, nunca) */
export type PlayerField = 'name' | 'active' | 'photoUrl' | 'email'

/**
 * Qué campos de un jugador que YA existe hay que guardar. Antes se guardaba la
 * fila entera desde la copia del celular: uno con datos viejos que renombraba,
 * activaba o le ponía foto a alguien recién registrado le borraba el email y
 * el vínculo con su cuenta (quedaba afuera de la app).
 *
 * - `explicit`: quien llama dice qué cambia → exactamente eso.
 * - sin `explicit`: lo que difiere de `prev` (lo último que este dispositivo
 *   leyó o guardó). El email es el caso delicado: a una copia vieja le FALTA
 *   (undefined), y eso no es "sacárselo". Sin email = no se toca; un email
 *   distinto = se cambia; '' (vacío a propósito, nunca viene de una lectura)
 *   = se saca.
 */
export function playerChanges(prev: Player, next: Player, explicit?: readonly PlayerField[]): PlayerField[] {
  if (explicit) return [...new Set(explicit)]
  const out: PlayerField[] = []
  if (next.name !== prev.name) out.push('name')
  if (next.active !== prev.active) out.push('active')
  if ((next.photoUrl ?? null) !== (prev.photoUrl ?? null)) out.push('photoUrl')
  if (next.email !== undefined && (next.email || undefined) !== prev.email) out.push('email')
  return out
}

/** `prev` con esos campos tomados de `next`; todo lo demás (el vínculo con la cuenta) queda como estaba */
export function applyPlayerChanges(prev: Player, next: Player, fields: readonly PlayerField[]): Player {
  const out: Player = { ...prev }
  for (const f of fields) {
    if (f === 'name') out.name = next.name
    else if (f === 'active') out.active = next.active
    else if (f === 'photoUrl') out.photoUrl = next.photoUrl
    else out.email = next.email || undefined
  }
  return out
}

/** aplica un parche a una fecha en memoria (null = quitar el valor) */
export function applyEventPatch(e: PadelEvent, patch: EventPatch): PadelEvent {
  const out: PadelEvent = { ...e }
  if (patch.status !== undefined) out.status = patch.status
  if (patch.cupos !== undefined) out.cupos = patch.cupos
  if (patch.pairs !== undefined) out.pairs = patch.pairs
  if (patch.turno !== undefined) out.turno = patch.turno ?? undefined
  if (patch.venue !== undefined) out.venue = patch.venue ?? undefined
  if (patch.playDate !== undefined) out.playDate = patch.playDate ?? undefined
  if (patch.notes !== undefined) out.notes = patch.notes ?? undefined
  return out
}
