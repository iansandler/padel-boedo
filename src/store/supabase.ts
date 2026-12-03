import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  AbonoMonth,
  LedgerEntry,
  Match,
  PadelEvent,
  Player,
  SetScore,
  Signup,
} from '../lib/types'
import {
  applyPlayerChanges,
  playerChanges,
  type EventPatch,
  type GroupData,
  type GroupInfo,
  type PlayerField,
  type Store,
} from './store'

// Filas tal como viven en Postgres (ver supabase/schema-v2..v4.sql)
type PlayerRow = {
  id: string
  group_id: string
  name: string
  active: boolean
  created_at: string
  claimed_by: string | null
  claimed_users: string[] | null
  email: string | null
  photo_url?: string | null // schema v10
}
type MatchRow = {
  id: string
  group_id: string
  date: string
  team_a1: string
  team_a2: string
  team_b1: string
  team_b2: string
  sets: SetScore[]
  notes: string | null
  created_at: string
  event_id?: string | null // v9
}
type GroupRow = { id: string; name: string; abono_weekday: number | null; abono_cupos: number }
type EventRow = {
  id: string
  group_id: string
  date: string
  kind: 'abono' | 'adhoc'
  cupos: number
  status: PadelEvent['status']
  night_cost_override: number | null
  preassigned: string[]
  pairs: [string, string][]
  notes: string | null
  created_at: string
  // v9
  turno?: 'a_favor' | 'perdido' | null
  venue?: string | null
  play_date?: string | null
  recovers?: string | null
}
type SignupRow = {
  id: string
  event_id: string
  player_id: string
  status: Signup['status']
  created_at: string
  cancelled_at: string | null
}
type AbonoMonthRow = { id: string; month: string; cost: number; member_ids: string[]; pairs: [string, string][] }
type LedgerRow = {
  id: string
  player_id: string
  date: string
  amount: number
  type: LedgerEntry['type']
  event_id: string | null
  month: string
  notes: string | null
  created_at: string
}
// Fila de events para guardar. Sin v9 no se mandan las columnas nuevas (el
// upsert fallaría y rompería TODO: auto-creación, parejas, cerrar la noche);
// si la fecha usa algo de v9, se avisa con un error claro.
export function eventRow(e: PadelEvent, groupId: string, hasV9: boolean): Record<string, unknown> {
  const base = {
    id: e.id,
    group_id: groupId,
    date: e.date,
    kind: e.kind,
    cupos: e.cupos,
    status: e.status,
    night_cost_override: e.nightCostOverride ?? null,
    preassigned: e.preassigned,
    pairs: e.pairs,
    notes: e.notes ?? null,
    created_at: e.createdAt,
  }
  if (hasV9) {
    return {
      ...base,
      turno: e.turno ?? null,
      venue: e.venue ?? null,
      play_date: e.playDate ?? null,
      recovers: e.recovers ?? null,
    }
  }
  // turno perdido + cancelada = lo mismo que una cancelada vieja: no necesita v9
  const legacyLost = e.status === 'cancelada' && e.turno === 'perdido'
  if ((e.turno && !legacyLost) || e.venue || e.playDate || e.recovers) throw new Error('falta_sql_v9')
  return base
}

// PostgREST devuelve hasta 1000 filas por pedido: se pagina para no perder
// inscripciones o pagos viejos cuando la historia crezca.
const PAGE = 1000
type Page<T> = { data: T[] | null; error: { message: string } | null }
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<Page<T>>): Promise<Page<T>> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) return { data: null, error }
    out.push(...(data ?? []))
    if (!data || data.length < PAGE) return { data: out, error: null }
  }
}

function toGroupInfo(g: GroupRow, role: 'admin' | 'member'): GroupInfo {
  return {
    id: g.id,
    name: g.name,
    role,
    abonoWeekday: g.abono_weekday,
    abonoCupos: g.abono_cupos ?? 4,
  }
}

export class SupabaseStore implements Store {
  readonly mode = 'supabase' as const
  private client: SupabaseClient
  // schema-v9 aplicado (columnas nuevas en events). Se detecta al cargar:
  // sin v9 nunca se mandan columnas nuevas y 'cedio' se guarda como una baja
  // sin hora (que no penaliza) y se lee de vuelta como 'cedio'.
  private hasV9 = false
  // schema-v10 aplicado (foto de perfil): se detecta igual, por la columna
  private hasV10 = false
  // los jugadores como vinieron en la última lectura (más lo que este
  // dispositivo guardó después): contra esto savePlayer decide qué cambió
  private known = new Map<string, Player>()

  constructor(client: SupabaseClient) {
    this.client = client
  }

  async listGroups(): Promise<GroupInfo[]> {
    const uid = (await this.client.auth.getUser()).data.user?.id
    if (!uid) return []
    const { data, error } = await this.client
      .from('memberships')
      .select('role, groups (id, name, abono_weekday, abono_cupos)')
      .eq('user_id', uid)
      .order('joined_at')
    if (error) throw new Error(error.message)
    return (data ?? [])
      .filter((r) => r.groups)
      .map((r) => toGroupInfo(r.groups as unknown as GroupRow, r.role as 'admin' | 'member'))
  }

  async listClaimable(): Promise<{ id: string; name: string; hasEmail: boolean }[]> {
    const { data, error } = await this.client.rpc('list_claimable')
    if (error) throw new Error(error.message)
    return ((data ?? []) as { id: string; name: string; has_email: boolean }[]).map((r) => ({
      id: r.id,
      name: r.name,
      hasEmail: r.has_email,
    }))
  }

  async registerMember(
    name: string | null,
    claimPlayerId: string | null,
    email: string,
  ): Promise<{ playerId: string }> {
    const { data, error } = await this.client.rpc('register_member', {
      display_name: name,
      claim_player: claimPlayerId,
      member_email: email,
    })
    if (error) {
      const m = error.message
      if (m.includes('email_incorrecto')) throw new Error('email_incorrecto')
      if (m.includes('email_invalido')) throw new Error('email_invalido')
      throw new Error(m)
    }
    return { playerId: (data as { player_id: string }).player_id }
  }

  async setAbonoConfig(groupId: string, weekday: number | null, cupos: number): Promise<void> {
    const { data, error } = await this.client
      .from('groups')
      .update({ abono_weekday: weekday, abono_cupos: cupos })
      .eq('id', groupId)
      .select('id')
    if (error) throw new Error(error.message)
    // sin filas = la política no lo dejó (pre-v9 solo el admin puede): avisar en vez de "guardar" en falso
    if (!data || data.length === 0) throw new Error('falta_sql_v9')
  }

  async load(groupId: string): Promise<GroupData> {
    const all = <T,>(table: string, ...order: string[]) =>
      fetchAll<T>((from, to) => {
        let q = this.client.from(table).select('*').eq('group_id', groupId)
        for (const col of [...order, 'id']) q = q.order(col)
        return q.range(from, to) as unknown as PromiseLike<Page<T>>
      })
    const [players, matches, events, signups, months, ledger, votes] = await Promise.all([
      all<PlayerRow>('players', 'created_at'),
      all<MatchRow>('matches', 'date', 'created_at'),
      all<EventRow>('events', 'date'),
      all<SignupRow>('signups', 'created_at'),
      all<AbonoMonthRow>('abono_months', 'month'),
      all<LedgerRow>('ledger', 'date', 'created_at'),
      this.client.rpc('night_votes_summary'),
    ])
    for (const r of [players, matches, events, signups, months, ledger]) {
      if (r.error) throw new Error(r.error.message)
    }
    this.hasV9 = ((events.data ?? []) as Record<string, unknown>[]).some((r) => 'turno' in r)
    this.hasV10 = ((players.data ?? []) as Record<string, unknown>[]).some((r) => 'photo_url' in r)
    // los votos son opcionales: si el RPC aún no existe, la app sigue andando
    const voteRows = votes.error
      ? []
      : ((votes.data ?? []) as { event_id: string; player_id: string; avg: number; votes: number }[])
    const loadedPlayers: Player[] = (players.data as PlayerRow[]).map((r) => ({
      id: r.id,
      name: r.name,
      active: r.active,
      createdAt: r.created_at,
      claimedBy: r.claimed_by ?? undefined,
      claimedUsers: r.claimed_users ?? undefined,
      email: r.email ?? undefined,
      photoUrl: r.photo_url ?? undefined,
    }))
    // Lo que este dispositivo ya conocía y no vino se conserva: una lectura
    // que salió justo antes de crear a un jugador no lo trae, y sin él el
    // próximo cambio (renombrarlo, su foto) intentaba crearlo de nuevo y
    // fallaba. Si de verdad lo borraron, el update avisa "ya no existe".
    const known = new Map(loadedPlayers.map((p) => [p.id, p]))
    for (const [id, p] of this.known) if (!known.has(id)) known.set(id, p)
    this.known = known
    return {
      players: loadedPlayers,
      matches: (matches.data as MatchRow[]).map((r) => ({
        id: r.id,
        date: r.date,
        teamA: [r.team_a1, r.team_a2] as [string, string],
        teamB: [r.team_b1, r.team_b2] as [string, string],
        sets: r.sets,
        notes: r.notes ?? undefined,
        createdAt: r.created_at,
        eventId: r.event_id ?? undefined,
      })),
      events: (events.data as EventRow[]).map((r) => ({
        id: r.id,
        date: r.date,
        kind: r.kind,
        cupos: r.cupos,
        status: r.status,
        nightCostOverride: r.night_cost_override == null ? undefined : Number(r.night_cost_override),
        preassigned: r.preassigned ?? [],
        pairs: r.pairs ?? [],
        notes: r.notes ?? undefined,
        createdAt: r.created_at,
        turno: r.turno ?? undefined,
        venue: r.venue ?? undefined,
        playDate: r.play_date ?? undefined,
        recovers: r.recovers ?? undefined,
      })),
      signups: (signups.data as SignupRow[]).map((r) => ({
        id: r.id,
        eventId: r.event_id,
        playerId: r.player_id,
        // pre-v9: 'cedio' viaja como baja sin hora (una baja real siempre tiene hora)
        status: r.status === 'baja' && !r.cancelled_at ? 'cedio' : r.status,
        createdAt: r.created_at,
        cancelledAt: r.cancelled_at ?? undefined,
      })),
      abonoMonths: (months.data as AbonoMonthRow[]).map((r) => ({
        id: r.id,
        month: r.month,
        cost: Number(r.cost),
        memberIds: r.member_ids ?? [],
        pairs: r.pairs ?? [],
      })),
      ledger: (ledger.data as LedgerRow[]).map((r) => ({
        id: r.id,
        playerId: r.player_id,
        date: r.date,
        amount: Number(r.amount),
        type: r.type,
        eventId: r.event_id ?? undefined,
        month: r.month,
        notes: r.notes ?? undefined,
        createdAt: r.created_at,
      })),
      voteSummary: voteRows.map((v) => ({
        eventId: v.event_id,
        playerId: v.player_id,
        avg: Number(v.avg),
        votes: v.votes,
      })),
    }
  }

  async castNightVote(eventId: string, targetPlayerId: string, score: number) {
    const { error } = await this.client.rpc('cast_night_vote', {
      p_event: eventId,
      p_target: targetPlayerId,
      p_score: score,
    })
    if (error) throw new Error(error.message)
  }

  async myNightVotes(eventId: string) {
    const { data, error } = await this.client.rpc('my_night_votes', { p_event: eventId })
    if (error) throw new Error(error.message)
    return ((data ?? []) as { player_id: string; score: number }[]).map((r) => ({
      playerId: r.player_id,
      score: r.score,
    }))
  }

  // Nunca un upsert de la fila entera: la copia de este celular puede ser vieja
  // y pisaría el email y el vínculo (claimed_by) de alguien que se registró
  // recién desde otro. Jugador nuevo = insert; uno que ya existe = update de
  // las columnas que cambian, y de ninguna otra (ver playerChanges).
  async savePlayer(p: Player, groupId: string, changed?: readonly PlayerField[]) {
    const prev = this.known.get(p.id)
    if (!prev) {
      // no vino en la última lectura: lo está creando este dispositivo (su id
      // es nuevo). Si el id ya existiera, el insert falla en vez de pisarlo.
      const { error } = await this.client.from('players').insert({
        id: p.id,
        group_id: groupId,
        name: p.name,
        active: p.active,
        created_at: p.createdAt,
        ...(p.email ? { email: p.email } : {}),
        ...(this.hasV10 && p.photoUrl ? { photo_url: p.photoUrl } : {}),
      })
      if (error) throw new Error(error.message)
      this.known.set(p.id, {
        id: p.id,
        name: p.name,
        active: p.active,
        createdAt: p.createdAt,
        email: p.email || undefined,
        photoUrl: this.hasV10 ? p.photoUrl : undefined,
      })
      return
    }
    // sin v10 la columna de la foto no existe (igual que antes: no se manda)
    const fields = playerChanges(prev, p, changed).filter((f) => f !== 'photoUrl' || this.hasV10)
    if (fields.length === 0) return
    const row: Record<string, unknown> = {}
    for (const f of fields) {
      if (f === 'name') row.name = p.name
      else if (f === 'active') row.active = p.active
      else if (f === 'photoUrl') row.photo_url = p.photoUrl ?? null
      else row.email = p.email || null
    }
    const { data, error } = await this.client.from('players').update(row).eq('id', p.id).select('id')
    if (error) throw new Error(error.message)
    // sin filas = lo borraron desde otro dispositivo: antes el upsert lo "revivía" sin cuenta
    if (!data || data.length === 0) throw new Error('el jugador ya no existe')
    this.known.set(p.id, applyPlayerChanges(prev, p, fields))
  }

  async uploadPlayerPhoto(playerId: string, photo: Blob) {
    if (!this.hasV10) throw new Error('falta_sql_v10')
    // un archivo nuevo por foto: la URL cambia y nadie ve la vieja en caché
    const path = `${playerId}/${Date.now()}.jpg`
    const bucket = this.client.storage.from('avatars')
    const { error } = await bucket.upload(path, photo, { contentType: 'image/jpeg', cacheControl: '31536000' })
    if (error) throw new Error(error.message)
    return bucket.getPublicUrl(path).data.publicUrl
  }

  async deletePlayerPhoto(url: string) {
    const path = url.split('/storage/v1/object/public/avatars/')[1]?.split('?')[0]
    if (path) await this.client.storage.from('avatars').remove([decodeURIComponent(path)])
  }

  async saveMatch(m: Match, groupId: string) {
    const { error } = await this.client.from('matches').upsert({
      id: m.id,
      group_id: groupId,
      date: m.date,
      team_a1: m.teamA[0],
      team_a2: m.teamA[1],
      team_b1: m.teamB[0],
      team_b2: m.teamB[1],
      sets: m.sets,
      notes: m.notes ?? null,
      created_at: m.createdAt,
      // sin v9 el partido se vincula a su fecha por el día
      ...(this.hasV9 ? { event_id: m.eventId ?? null } : {}),
    })
    if (error) throw new Error(error.message)
  }

  async deleteMatch(id: string) {
    const { error } = await this.client.from('matches').delete().eq('id', id)
    if (error) throw new Error(error.message)
  }

  async saveEvent(e: PadelEvent, groupId: string) {
    const { error } = await this.client.from('events').upsert(eventRow(e, groupId, this.hasV9))
    if (error) throw new Error(error.message)
  }

  async saveSignup(s: Signup, groupId: string) {
    const legacyCedio = s.status === 'cedio' && !this.hasV9
    const { error } = await this.client.from('signups').upsert({
      id: s.id,
      event_id: s.eventId,
      group_id: groupId,
      player_id: s.playerId,
      status: legacyCedio ? 'baja' : s.status,
      created_at: s.createdAt,
      cancelled_at: legacyCedio ? null : (s.cancelledAt ?? null),
    })
    if (error) throw new Error(error.message)
  }

  async patchEvent(id: string, patch: EventPatch) {
    const row: Record<string, unknown> = {}
    if (patch.status !== undefined) row.status = patch.status
    if (patch.cupos !== undefined) row.cupos = patch.cupos
    if (patch.pairs !== undefined) row.pairs = patch.pairs
    if (patch.notes !== undefined) row.notes = patch.notes
    const v9: Record<string, unknown> = {}
    if (patch.turno !== undefined) v9.turno = patch.turno
    if (patch.venue !== undefined) v9.venue = patch.venue
    if (patch.playDate !== undefined) v9.play_date = patch.playDate
    if (this.hasV9) Object.assign(row, v9)
    else {
      // pre-v9: limpiar es no-op; un turno perdido de una cancelada se guarda como cancelada vieja
      const legacyLost = patch.status === 'cancelada' && patch.turno === 'perdido'
      const sets = Object.entries(v9).some(([k, v]) => v !== null && !(legacyLost && k === 'turno'))
      if (sets) throw new Error('falta_sql_v9')
    }
    if (Object.keys(row).length === 0) return
    const { data, error } = await this.client.from('events').update(row).eq('id', id).select('id')
    if (error) throw new Error(error.message)
    if (!data || data.length === 0) throw new Error('la fecha ya no existe')
  }

  async closeEventIfOpen(id: string, notes: string) {
    const { data, error } = await this.client
      .from('events')
      .update({ status: 'jugada', notes })
      .eq('id', id)
      .in('status', ['abierta', 'confirmada'])
      .select('id')
    if (error) throw new Error(error.message)
    return (data?.length ?? 0) > 0
  }

  async deleteEvent(id: string) {
    const { error } = await this.client.from('events').delete().eq('id', id)
    if (error) throw new Error(error.message)
  }

  async deleteSignup(id: string) {
    const { error } = await this.client.from('signups').delete().eq('id', id)
    if (error) throw new Error(error.message)
  }

  async saveAbonoMonth(m: AbonoMonth, groupId: string) {
    const { error } = await this.client.from('abono_months').upsert(
      {
        id: m.id,
        group_id: groupId,
        month: m.month,
        cost: m.cost,
        member_ids: m.memberIds,
        pairs: m.pairs,
      },
      { onConflict: 'group_id,month' },
    )
    if (error) throw new Error(error.message)
  }

  async deleteAbonoMonth(id: string) {
    const { error } = await this.client.from('abono_months').delete().eq('id', id)
    if (error) throw new Error(error.message)
  }

  async addLedger(entries: LedgerEntry[], groupId: string) {
    if (entries.length === 0) return
    const { error } = await this.client.from('ledger').insert(
      entries.map((e) => ({
        id: e.id,
        group_id: groupId,
        player_id: e.playerId,
        date: e.date,
        amount: e.amount,
        type: e.type,
        event_id: e.eventId ?? null,
        month: e.month,
        notes: e.notes ?? null,
        created_at: e.createdAt,
      })),
    )
    if (error) throw new Error(error.message)
  }

  async deleteLedger(id: string) {
    const { error } = await this.client.from('ledger').delete().eq('id', id)
    if (error) throw new Error(error.message)
  }

  async deleteLedgerByEvent(eventId: string) {
    const { error } = await this.client.from('ledger').delete().eq('event_id', eventId).eq('type', 'consumo')
    if (error) throw new Error(error.message)
  }
}
