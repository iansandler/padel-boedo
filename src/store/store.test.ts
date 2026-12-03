import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Player } from '../lib/types'
import { LocalStore } from './local'
import { applyPlayerChanges, playerChanges } from './store'
import { SupabaseStore } from './supabase'

const GROUP = 'g1'

const registered: Player = {
  id: 'p1',
  name: 'Eze',
  active: true,
  createdAt: '2026-11-05T23:58:28Z',
  claimedBy: 'user-1',
  claimedUsers: ['user-1'],
  email: 'eze@mail.com',
  photoUrl: 'https://fotos/eze.jpg',
}
/** el mismo jugador como lo tiene un celular que cargó ANTES de que se registrara */
const stale: Player = { id: 'p1', name: 'Eze', active: true, createdAt: registered.createdAt }

describe('playerChanges', () => {
  it('solo lo que difiere de lo último leído', () => {
    expect(playerChanges(registered, { ...registered, name: 'Eze J' })).toEqual(['name'])
    expect(playerChanges(registered, { ...registered, active: false })).toEqual(['active'])
    expect(playerChanges(registered, { ...registered, photoUrl: undefined })).toEqual(['photoUrl'])
    expect(playerChanges(registered, { ...registered })).toEqual([])
  })

  it('una copia vieja sin email no lo borra (ni menciona el vínculo con la cuenta)', () => {
    // renombra desde el celular viejo: a su copia le faltan email, vínculo y foto
    const fields = playerChanges(stale, { ...stale, name: 'Eze J' })
    expect(fields).toEqual(['name'])
    // aunque el dispositivo SÍ supiera del email, una copia sin email no lo saca
    expect(playerChanges(registered, { ...registered, email: undefined })).toEqual([])
  })

  it('el email se guarda cuando se pone uno distinto, o se saca a propósito', () => {
    expect(playerChanges(stale, { ...stale, email: 'eze@mail.com' })).toEqual(['email'])
    // '' = sacarlo (lo manda setPlayerEmail con el campo vacío; una lectura nunca trae '')
    expect(playerChanges(registered, { ...registered, email: '' })).toEqual(['email'])
    expect(playerChanges(stale, { ...stale, email: '' })).toEqual([]) // no tenía: nada que sacar
    expect(playerChanges(registered, { ...registered, email: undefined }, ['email'])).toEqual(['email'])
  })

  it('con campos explícitos se guarda exactamente eso', () => {
    expect(playerChanges(registered, { ...stale, name: 'Eze J' }, ['name'])).toEqual(['name'])
    expect(playerChanges(registered, registered, ['active', 'active'])).toEqual(['active'])
  })
})

describe('applyPlayerChanges', () => {
  it('toma solo esos campos; el vínculo y el email quedan como estaban', () => {
    const out = applyPlayerChanges(registered, { ...stale, name: 'Eze J', active: false }, ['name'])
    expect(out).toEqual({ ...registered, name: 'Eze J' })
  })
})

// ---------- SupabaseStore.savePlayer contra un cliente de mentira ----------

type Write = { op: 'insert' | 'update' | 'upsert'; table: string; row: Record<string, unknown>; id?: string }

function fakeClient(tables: Record<string, Record<string, unknown>[]>, updateHits = 1) {
  const writes: Write[] = []
  const client = {
    rpc: async () => ({ data: [], error: null }),
    from(table: string) {
      const read = {
        eq: () => read,
        order: () => read,
        range: async () => ({ data: tables[table] ?? [], error: null }),
      }
      return {
        select: () => read,
        insert: async (row: Record<string, unknown>) => {
          writes.push({ op: 'insert', table, row })
          return { error: null }
        },
        upsert: async (row: Record<string, unknown>) => {
          writes.push({ op: 'upsert', table, row })
          return { error: null }
        },
        update: (row: Record<string, unknown>) => ({
          eq: (_col: string, id: string) => ({
            select: async () => {
              writes.push({ op: 'update', table, row, id })
              return { data: Array.from({ length: updateHits }, () => ({ id })), error: null }
            },
          }),
        }),
      }
    },
  }
  return { client: client as unknown as SupabaseClient, writes }
}

/** la fila de Postgres del jugador ya registrado */
const registeredRow = {
  id: 'p1',
  group_id: GROUP,
  name: 'Eze',
  active: true,
  created_at: registered.createdAt,
  claimed_by: 'user-1',
  claimed_users: ['user-1'],
  email: 'eze@mail.com',
  photo_url: 'https://fotos/eze.jpg',
}
/** la misma fila antes de registrarse (lo que cargó el celular viejo) */
const staleRow = { ...registeredRow, claimed_by: null, claimed_users: [], email: null, photo_url: null }

describe('SupabaseStore.savePlayer', () => {
  it('renombrar desde un celular con datos viejos escribe SOLO el nombre', async () => {
    const { client, writes } = fakeClient({ players: [staleRow] })
    const store = new SupabaseStore(client)
    const { players } = await store.load(GROUP)
    // …mientras tanto Eze se registró desde su celular (este no se enteró)
    await store.savePlayer({ ...players[0], name: 'Eze J' }, GROUP)
    expect(writes).toEqual([{ op: 'update', table: 'players', row: { name: 'Eze J' }, id: 'p1' }])
  })

  it('activar, desactivar o cambiar la foto tampoco tocan email ni vínculo', async () => {
    const { client, writes } = fakeClient({ players: [registeredRow] })
    const store = new SupabaseStore(client)
    const { players } = await store.load(GROUP)
    await store.savePlayer({ ...players[0], active: false }, GROUP)
    await store.savePlayer({ ...players[0], active: false, photoUrl: undefined }, GROUP)
    expect(writes.map((w) => w.row)).toEqual([{ active: false }, { photo_url: null }])
    for (const w of writes) {
      expect(w.op).toBe('update')
      expect(w.row).not.toHaveProperty('email')
      expect(w.row).not.toHaveProperty('claimed_by')
    }
  })

  it('una copia a la que le falta el email no lo borra; cambiarlo o sacarlo a propósito sí', async () => {
    const { client, writes } = fakeClient({ players: [registeredRow] })
    const store = new SupabaseStore(client)
    await store.load(GROUP)
    await store.savePlayer({ ...stale, photoUrl: registered.photoUrl }, GROUP)
    expect(writes).toEqual([]) // nada cambió: ni siquiera va al servidor
    await store.savePlayer({ ...registered, email: 'otro@mail.com' }, GROUP)
    await store.savePlayer({ ...registered, email: '' }, GROUP)
    await store.savePlayer({ ...registered, email: 'eze@mail.com' }, GROUP)
    await store.savePlayer({ ...registered, email: undefined }, GROUP, ['email'])
    expect(writes.map((w) => w.row)).toEqual([
      { email: 'otro@mail.com' },
      { email: null },
      { email: 'eze@mail.com' },
      { email: null },
    ])
  })

  it('jugador nuevo: insert (nunca upsert), sin columnas de la cuenta', async () => {
    const { client, writes } = fakeClient({ players: [registeredRow] })
    const store = new SupabaseStore(client)
    await store.load(GROUP)
    const nuevo: Player = { id: 'p2', name: 'Axel', active: true, createdAt: '2026-10-29T22:59:00Z' }
    await store.savePlayer(nuevo, GROUP)
    expect(writes).toEqual([
      {
        op: 'insert',
        table: 'players',
        row: { id: 'p2', group_id: GROUP, name: 'Axel', active: true, created_at: nuevo.createdAt },
      },
    ])
    // ya lo conoce: el siguiente cambio es un update de una sola columna
    await store.savePlayer({ ...nuevo, active: false }, GROUP)
    expect(writes[1]).toEqual({ op: 'update', table: 'players', row: { active: false }, id: 'p2' })
  })

  it('una lectura que salió antes de crear al jugador no lo hace "nuevo" otra vez', async () => {
    const { client, writes } = fakeClient({ players: [registeredRow] })
    const store = new SupabaseStore(client)
    await store.load(GROUP)
    const nuevo: Player = { id: 'p2', name: 'Axel', active: true, createdAt: '2026-10-29T22:59:00Z' }
    await store.savePlayer(nuevo, GROUP)
    // llega una lectura que arrancó antes del alta: no trae a Axel
    await store.load(GROUP)
    await store.savePlayer({ ...nuevo, name: 'Axel R' }, GROUP)
    // update (antes: un segundo insert, que la base rechaza por id repetido)
    expect(writes[1]).toEqual({ op: 'update', table: 'players', row: { name: 'Axel R' }, id: 'p2' })
  })

  it('si el jugador ya no existe avisa, en vez de volver a crearlo sin cuenta', async () => {
    const { client } = fakeClient({ players: [registeredRow] }, 0)
    const store = new SupabaseStore(client)
    const { players } = await store.load(GROUP)
    await expect(store.savePlayer({ ...players[0], name: 'Eze J' }, GROUP)).rejects.toThrow('el jugador ya no existe')
  })

  it('sin schema v10 la foto no se manda (la columna no existe)', async () => {
    const { photo_url: _sinFoto, ...rowV9 } = registeredRow
    const { client, writes } = fakeClient({ players: [rowV9] })
    const store = new SupabaseStore(client)
    const { players } = await store.load(GROUP)
    await store.savePlayer({ ...players[0], photoUrl: 'https://fotos/nueva.jpg' }, GROUP)
    expect(writes).toEqual([])
  })
})

// ---------- LocalStore: la misma regla ----------

describe('LocalStore.savePlayer', () => {
  beforeEach(() => {
    const mem = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    })
  })

  it('guardar una copia vieja no pisa el email ni el vínculo de lo guardado', async () => {
    const store = new LocalStore()
    await store.savePlayer(stale, GROUP)
    // se registra (reclama su jugador con su email)
    await store.registerMember(null, 'p1', 'Eze@Mail.com')
    // otra pestaña, con la copia de antes, lo renombra y lo desactiva
    await store.savePlayer({ ...stale, name: 'Eze J', active: false }, GROUP)
    const [p] = (await store.load(GROUP)).players
    expect(p).toMatchObject({ name: 'Eze J', active: false, email: 'eze@mail.com', claimedBy: 'local-user' })
  })

  it('un jugador nuevo se agrega tal cual', async () => {
    const store = new LocalStore()
    await store.savePlayer(stale, GROUP)
    expect((await store.load(GROUP)).players).toEqual([
      { id: 'p1', name: 'Eze', active: true, createdAt: stale.createdAt },
    ])
  })
})
