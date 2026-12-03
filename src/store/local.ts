import { demoBlob, DEMO_ME_EMAIL } from './demo'
import {
  newId,
  type AbonoMonth,
  type LedgerEntry,
  type Match,
  type PadelEvent,
  type Player,
  type Signup,
} from '../lib/types'
import {
  applyEventPatch,
  applyPlayerChanges,
  playerChanges,
  type EventPatch,
  type GroupData,
  type GroupInfo,
  type PlayerField,
  type Store,
} from './store'

const KEY = 'padel-parejo-data-v3'
export const IS_DEMO = import.meta.env.VITE_DEMO === '1' || import.meta.env.MODE === 'demo'
const LOCAL_USER_ID = 'local-user'

type RawVote = { eventId: string; playerId: string; voter: string; score: number }
type Blob = { group: GroupInfo | null; data: GroupData; rawVotes?: RawVote[] }

function emptyData(): GroupData {
  return { players: [], matches: [], events: [], signups: [], abonoMonths: [], ledger: [], voteSummary: [] }
}

function read(): Blob {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const blob = JSON.parse(raw) as Blob
      if (blob.group && !blob.group.role) blob.group.role = 'admin'
      blob.data = { ...emptyData(), ...blob.data }
      // normalizar campos nuevos
      blob.data.events = blob.data.events.map((e) => ({ ...e, pairs: e.pairs ?? [], preassigned: e.preassigned ?? [] }))
      blob.data.abonoMonths = blob.data.abonoMonths.map((m) => ({ ...m, pairs: m.pairs ?? [] }))
      return blob
    }
  } catch {
    // datos corruptos: se arranca vacío antes que romper la app
  }
  // versión DEMO: arranca con datos de prueba (solo en este navegador)
  if (IS_DEMO) {
    const blob = demoBlob()
    try {
      localStorage.setItem(KEY, JSON.stringify(blob))
      localStorage.setItem('padel-boedo-me', JSON.stringify({ playerId: blob.data.players[0].id, email: DEMO_ME_EMAIL }))
      localStorage.setItem('pp-guia-vista', '1')
    } catch {
      // sin storage: la demo se ve igual, sin guardar cambios
    }
    return blob
  }
  return { group: null, data: emptyData() }
}

/** borra la demo y la vuelve a armar con fechas de hoy */
export function resetDemo() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // nada que borrar
  }
}

function write(blob: Blob) {
  localStorage.setItem(KEY, JSON.stringify(blob))
}

export class LocalStore implements Store {
  readonly mode = 'local' as const

  async listGroups() {
    const { group } = read()
    return group ? [group] : []
  }

  async listClaimable() {
    return read()
      .data.players.filter((p) => p.active)
      .map((p) => ({ id: p.id, name: p.name, hasEmail: Boolean(p.email) }))
  }

  async registerMember(name: string | null, claimPlayerId: string | null, email: string) {
    const blob = read()
    const clean = email.trim().toLowerCase()
    if (!clean.includes('@')) throw new Error('email_invalido')
    if (!blob.group) {
      blob.group = { id: 'local-group', name: 'Pádel Boedo', role: 'admin', abonoWeekday: 4, abonoCupos: 4 }
    }
    let playerId = ''
    if (claimPlayerId) {
      const p = blob.data.players.find((x) => x.id === claimPlayerId)
      if (!p) throw new Error('jugador_invalido')
      if (p.email && p.email.toLowerCase() !== clean) throw new Error('email_incorrecto')
      p.claimedBy = LOCAL_USER_ID
      p.email = clean
      playerId = p.id
    } else {
      const existing = blob.data.players.find((p) => p.claimedBy === LOCAL_USER_ID)
      if (existing) {
        playerId = existing.id
      } else {
        const p: Player = {
          id: newId(),
          name: (name ?? 'Yo').trim(),
          active: true,
          createdAt: new Date().toISOString(),
          claimedBy: LOCAL_USER_ID,
          email: clean,
        }
        blob.data.players.push(p)
        playerId = p.id
      }
    }
    write(blob)
    return { playerId }
  }

  async setAbonoConfig(_groupId: string, weekday: number | null, cupos: number) {
    const blob = read()
    if (blob.group) {
      blob.group.abonoWeekday = weekday
      blob.group.abonoCupos = cupos
    }
    write(blob)
  }

  async load(_groupId: string) {
    const blob = read()
    // resumen de votos (promedios), como hace el servidor
    const groups = new Map<string, number[]>()
    for (const v of blob.rawVotes ?? []) {
      const key = `${v.eventId}|${v.playerId}`
      groups.set(key, [...(groups.get(key) ?? []), v.score])
    }
    blob.data.voteSummary = [...groups.entries()].map(([key, scores]) => {
      const [eventId, playerId] = key.split('|')
      return {
        eventId,
        playerId,
        avg: Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10,
        votes: scores.length,
      }
    })
    return blob.data
  }

  async castNightVote(eventId: string, targetPlayerId: string, score: number) {
    const blob = read()
    const me = blob.data.players.find((p) => p.claimedBy === LOCAL_USER_ID)
    if (me?.id === targetPlayerId) throw new Error('auto_voto')
    blob.rawVotes = (blob.rawVotes ?? []).filter(
      (v) => !(v.eventId === eventId && v.playerId === targetPlayerId && v.voter === LOCAL_USER_ID),
    )
    blob.rawVotes.push({ eventId, playerId: targetPlayerId, voter: LOCAL_USER_ID, score })
    write(blob)
  }

  async myNightVotes(eventId: string) {
    return (read().rawVotes ?? [])
      .filter((v) => v.eventId === eventId && v.voter === LOCAL_USER_ID)
      .map((v) => ({ playerId: v.playerId, score: v.score }))
  }

  private mutate(fn: (d: GroupData) => void) {
    const blob = read()
    fn(blob.data)
    write(blob)
  }

  private upsert<T extends { id: string }>(list: T[], item: T) {
    const i = list.findIndex((x) => x.id === item.id)
    if (i >= 0) list[i] = item
    else list.push(item)
  }

  // misma regla que en Supabase: lo guardado manda sobre el vínculo con la
  // cuenta (claimedBy) y el email; de `p` solo se toma lo que cambia
  async savePlayer(p: Player, _groupId?: string, changed?: readonly PlayerField[]) {
    this.mutate((d) => {
      const i = d.players.findIndex((x) => x.id === p.id)
      if (i < 0) {
        d.players.push({ id: p.id, name: p.name, active: p.active, createdAt: p.createdAt, email: p.email, photoUrl: p.photoUrl })
        return
      }
      const stored = d.players[i]
      d.players[i] = applyPlayerChanges(stored, p, playerChanges(stored, p, changed))
    })
  }

  async uploadPlayerPhoto(_playerId: string, photo: globalThis.Blob) {
    // local / demo: la foto (ya chica) va como data URL en el jugador
    return await new Promise<string>((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result))
      r.onerror = () => reject(new Error('No se pudo leer la foto'))
      r.readAsDataURL(photo)
    })
  }

  async deletePlayerPhoto() {
    // local / demo: la foto vive en el jugador, no hay archivo que borrar
  }

  async saveMatch(m: Match) {
    this.mutate((d) => this.upsert(d.matches, m))
  }

  async deleteMatch(id: string) {
    this.mutate((d) => {
      d.matches = d.matches.filter((x) => x.id !== id)
    })
  }

  async saveEvent(e: PadelEvent) {
    this.mutate((d) => {
      // misma unicidad que la DB: un evento por (kind, date)
      const clash = d.events.find((x) => x.id !== e.id && x.kind === e.kind && x.date === e.date)
      if (clash) throw new Error('duplicate key: events (group_id, date, kind)')
      this.upsert(d.events, e)
    })
  }

  async patchEvent(id: string, patch: EventPatch) {
    this.mutate((d) => {
      const i = d.events.findIndex((x) => x.id === id)
      if (i < 0) throw new Error('la fecha ya no existe')
      d.events[i] = applyEventPatch(d.events[i], patch)
    })
  }

  async closeEventIfOpen(id: string, notes: string) {
    let closed = false
    this.mutate((d) => {
      const i = d.events.findIndex((x) => x.id === id)
      if (i < 0 || (d.events[i].status !== 'abierta' && d.events[i].status !== 'confirmada')) return
      d.events[i] = { ...d.events[i], status: 'jugada', notes }
      closed = true
    })
    return closed
  }

  async deleteEvent(id: string) {
    this.mutate((d) => {
      d.events = d.events.filter((x) => x.id !== id)
    })
  }

  async saveSignup(s: Signup) {
    this.mutate((d) => this.upsert(d.signups, s))
  }

  async deleteSignup(id: string) {
    this.mutate((d) => {
      d.signups = d.signups.filter((x) => x.id !== id)
    })
  }

  async saveAbonoMonth(m: AbonoMonth) {
    this.mutate((d) => {
      const i = d.abonoMonths.findIndex((x) => x.month === m.month)
      if (i >= 0) d.abonoMonths[i] = m
      else d.abonoMonths.push(m)
    })
  }

  async deleteAbonoMonth(id: string) {
    this.mutate((d) => {
      d.abonoMonths = d.abonoMonths.filter((m) => m.id !== id)
    })
  }

  async addLedger(entries: LedgerEntry[]) {
    this.mutate((d) => d.ledger.push(...entries))
  }

  async deleteLedger(id: string) {
    this.mutate((d) => {
      d.ledger = d.ledger.filter((x) => x.id !== id)
    })
  }

  async deleteLedgerByEvent(eventId: string) {
    this.mutate((d) => {
      d.ledger = d.ledger.filter((x) => x.eventId !== eventId || x.type !== 'consumo')
    })
  }
}
