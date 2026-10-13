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
import type { GroupData, GroupInfo, Store } from './store'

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
    const { error } = await this.client
      .from('groups')
      .update({ abono_weekday: weekday, abono_cupos: cupos })
      .eq('id', groupId)
    if (error) throw new Error(error.message)
  }

  async load(groupId: string): Promise<GroupData> {
    const [players, matches, events, signups, months, ledger, votes] = await Promise.all([
      this.client.from('players').select('*').eq('group_id', groupId).order('created_at'),
      this.client.from('matches').select('*').eq('group_id', groupId).order('date').order('created_at'),
      this.client.from('events').select('*').eq('group_id', groupId).order('date'),
      this.client.from('signups').select('*').eq('group_id', groupId).order('created_at'),
      this.client.from('abono_months').select('*').eq('group_id', groupId).order('month'),
      this.client.from('ledger').select('*').eq('group_id', groupId).order('date').order('created_at'),
      this.client.rpc('night_votes_summary'),
    ])
    for (const r of [players, matches, events, signups, months, ledger]) {
      if (r.error) throw new Error(r.error.message)
    }
    this.hasV9 = ((events.data ?? []) as Record<string, unknown>[]).some((r) => 'turno' in r)
    // los votos son opcionales: si el RPC aún no existe, la app sigue andando
    const voteRows = votes.error
      ? []
      : ((votes.data ?? []) as { event_id: string; player_id: string; avg: number; votes: number }[])
    return {
      players: (players.data as PlayerRow[]).map((r) => ({
        id: r.id,
        name: r.name,
        active: r.active,
        createdAt: r.created_at,
        claimedBy: r.claimed_by ?? undefined,
        claimedUsers: r.claimed_users ?? undefined,
        email: r.email ?? undefined,
      })),
      matches: (matches.data as MatchRow[]).map((r) => ({
        id: r.id,
        date: r.date,
        teamA: [r.team_a1, r.team_a2] as [string, string],
        teamB: [r.team_b1, r.team_b2] as [string, string],
        sets: r.sets,
        notes: r.notes ?? undefined,
        createdAt: r.created_at,
      })),
      events: (events.data as EventRow[]).map((r) => ({
        id: r.id,
        date: r.date,
        kind: r.kind,
        cupos: r.cupos,
        status: r.status,
        nightCostOverride: r.night_cost_override ?? undefined,
        preassigned: r.preassigned ?? [],
        pairs: r.pairs ?? [],
        notes: r.notes ?? undefined,
        createdAt: r.created_at,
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

  async savePlayer(p: Player, groupId: string) {
    const { error } = await this.client.from('players').upsert({
      id: p.id,
      group_id: groupId,
      name: p.name,
      active: p.active,
      created_at: p.createdAt,
      claimed_by: p.claimedBy ?? null,
      email: p.email ?? null,
    })
    if (error) throw new Error(error.message)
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
    })
    if (error) throw new Error(error.message)
  }

  async deleteMatch(id: string) {
    const { error } = await this.client.from('matches').delete().eq('id', id)
    if (error) throw new Error(error.message)
  }

  async saveEvent(e: PadelEvent, groupId: string) {
    const { error } = await this.client.from('events').upsert({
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
    })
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
