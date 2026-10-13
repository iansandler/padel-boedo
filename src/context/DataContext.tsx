/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { addDays, atNoon, todayAR } from '../lib/dates'
import { buildConsumos, newPayment, nightCost } from '../lib/money'
import { playedFromMarks, resolveNightStatuses, type NightMark } from '../lib/night'
import { computeAll } from '../lib/ratings'
import {
  monthOf,
  newId,
  type AbonoMonth,
  type ComputedState,
  type LedgerEntry,
  type Match,
  type PadelEvent,
  type Player,
  type Signup,
} from '../lib/types'
import { createStore, type GroupInfo } from '../store'
import type { GroupData } from '../store/store'
import { useAuth } from './AuthContext'

const store = createStore()
const ME_KEY = 'padel-boedo-me'

function emptyData(): GroupData {
  return { players: [], matches: [], events: [], signups: [], abonoMonths: [], ledger: [], voteSummary: [] }
}

// Próximas N fechas del weekday configurado (incluye hoy si coincide).
// "Hoy" en hora argentina, no la del dispositivo.
export function upcomingDates(weekday: number, count: number, from: string = todayAR()): string[] {
  const out: string[] = []
  let date = from
  while (out.length < count) {
    if (atNoon(date).getDay() === weekday) out.push(date)
    date = addDays(date, 1)
  }
  return out
}

// Refresco silencioso: al volver a la app, al recuperar foco/conexión y cada
// minuto mientras está a la vista. Sin esto la PWA mostraba cupos de días atrás.
const REFRESH_MIN_GAP_MS = 20_000
const REFRESH_POLL_MS = 60_000

type DataContextValue = {
  group: GroupInfo | null
  groupsLoading: boolean
  needsRegistration: boolean
  /** es miembro pero su sesión perdió el vínculo con su jugador: hay que re-vincular */
  needsPlayerLink: boolean
  listClaimable: () => Promise<{ id: string; name: string; hasEmail: boolean }[]>
  registerMember: (name: string | null, claimPlayerId: string | null, email: string) => Promise<void>
  configureAbono: (weekday: number | null, cupos: number) => Promise<void>
  // datos
  players: Player[]
  matches: Match[]
  events: PadelEvent[]
  signups: Signup[]
  abonoMonths: AbonoMonth[]
  ledger: LedgerEntry[]
  computed: ComputedState
  loading: boolean
  error: string | null
  mode: 'local' | 'supabase'
  /** mi jugador (claimed por mi usuario) */
  myPlayerId: string | null
  // jugadores y partidos
  addPlayer: (name: string) => Promise<void>
  renamePlayer: (id: string, name: string) => Promise<void>
  setPlayerEmail: (id: string, email: string) => Promise<void>
  setPlayerActive: (id: string, active: boolean) => Promise<void>
  saveMatch: (m: Match) => Promise<void>
  deleteMatch: (id: string) => Promise<void>
  // convocatorias
  saveEvent: (e: PadelEvent) => Promise<void>
  signUp: (eventId: string, playerId: string) => Promise<void>
  signDown: (eventId: string, playerId: string) => Promise<void>
  /** cerrar o corregir la noche con lo que cada uno marcó (nunca recalcula el cupo) */
  finalizeNight: (event: PadelEvent, marks: Record<string, NightMark>) => Promise<void>
  /** relee todo del servidor sin pantalla de carga */
  refresh: () => Promise<void>
  // plata
  saveAbonoMonth: (m: AbonoMonth) => Promise<void>
  deleteAbonoMonth: (id: string) => Promise<void>
  registerPayment: (playerId: string, amount: number, month: string, notes?: string) => Promise<void>
  removeLedgerEntry: (id: string) => Promise<void>
  // nota de la noche (anónima; estadística pura, no toca ranking ni cupos)
  voteSummary: GroupData['voteSummary']
  castNightVote: (eventId: string, targetPlayerId: string, score: number) => Promise<void>
  myNightVotes: (eventId: string) => Promise<{ playerId: string; score: number }[]>
}

const DataContext = createContext<DataContextValue | null>(null)

export function DataProvider({ children }: { children: ReactNode }) {
  const { ready, hasSession, userId } = useAuth()
  const [group, setGroup] = useState<GroupInfo | null>(null)
  const [groupsLoading, setGroupsLoading] = useState(true)
  const [data, setData] = useState<GroupData>(emptyData())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const ensuredEventsFor = useRef<string | null>(null)

  const loadGroups = useCallback(async () => {
    setGroupsLoading(true)
    try {
      const gs = await store.listGroups()
      setGroup(gs[0] ?? null)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error cargando el grupo')
    } finally {
      setGroupsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!ready || !hasSession) {
      setGroupsLoading(false)
      return
    }
    void loadGroups()
  }, [ready, hasSession, loadGroups])

  useEffect(() => {
    if (!group) {
      setData(emptyData())
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    void (async () => {
      try {
        const d = await store.load(group.id)
        // Auto-crear las próximas fechas del abono CON los datos frescos en
        // mano (nunca contra estado viejo: evita duplicados). 5 por delante
        // cubre meses de 5 jueves para que el costo por noche salga completo.
        if (group.abonoWeekday != null) {
          const key = `${group.id}:${group.abonoWeekday}`
          const wanted = ensuredEventsFor.current === key ? [] : upcomingDates(group.abonoWeekday, 5)
          ensuredEventsFor.current = key
          const missing = wanted.filter((date) => !d.events.some((e) => e.kind === 'abono' && e.date === date))
          for (const date of missing) {
            const ev: PadelEvent = {
              id: newId(),
              date,
              kind: 'abono',
              cupos: group.abonoCupos,
              status: 'abierta',
              preassigned: [],
              pairs: [],
              createdAt: new Date().toISOString(),
            }
            try {
              await store.saveEvent(ev, group.id)
              d.events.push(ev)
            } catch {
              // otro miembro la creó a la vez (unique constraint): ignorar
            }
          }
        }
        if (!cancelled) {
          setData(d)
          setError(null)
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Error cargando datos')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [group])

  // ---------- refresco ----------
  const lastSync = useRef(0)
  const refreshing = useRef(false)
  const refresh = useCallback(async () => {
    if (!group || refreshing.current) return
    refreshing.current = true
    try {
      const d = await store.load(group.id)
      lastSync.current = Date.now()
      setData(d)
      setError(null)
    } catch {
      // sin conexión: se mantiene lo último que se vio
    } finally {
      refreshing.current = false
    }
  }, [group])

  useEffect(() => {
    if (!group) return
    lastSync.current = Date.now()
    const maybeRefresh = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastSync.current < REFRESH_MIN_GAP_MS) return
      void refresh()
    }
    document.addEventListener('visibilitychange', maybeRefresh)
    window.addEventListener('focus', maybeRefresh)
    window.addEventListener('online', maybeRefresh)
    const poll = setInterval(maybeRefresh, REFRESH_POLL_MS)
    return () => {
      document.removeEventListener('visibilitychange', maybeRefresh)
      window.removeEventListener('focus', maybeRefresh)
      window.removeEventListener('online', maybeRefresh)
      clearInterval(poll)
    }
  }, [group, refresh])

  const computed: ComputedState = useMemo(
    () => computeAll(data.players, data.matches),
    [data.players, data.matches],
  )

  // Mi jugador: soporta que la MISMA persona entre desde varios dispositivos
  // (claimedUsers, schema v8). claimedBy queda como respaldo si el SQL nuevo
  // todavía no se aplicó.
  const myPlayerId = useMemo(() => {
    if (!userId) return null
    const byList = data.players.find((p) => p.claimedUsers?.includes(userId))
    if (byList) return byList.id
    return data.players.find((p) => p.claimedBy && p.claimedBy === userId)?.id ?? null
  }, [data.players, userId])

  const listClaimable = useCallback(() => store.listClaimable(), [])

  // Auto-relink: la sesión perdió el vínculo con su jugador (pasa al entrar
  // desde otro dispositivo), pero este dispositivo ya sabe quién sos y probó
  // el email antes → se re-vincula solo, sin molestar a nadie.
  const autoRelinkTried = useRef(false)
  useEffect(() => {
    if (!group || loading || myPlayerId !== null || autoRelinkTried.current) return
    let raw: string | null = null
    try {
      raw = localStorage.getItem(ME_KEY)
    } catch {
      return
    }
    if (!raw) return
    autoRelinkTried.current = true
    void (async () => {
      try {
        const me = JSON.parse(raw) as { playerId: string; email: string }
        if (!me?.playerId || !me?.email) return
        await store.registerMember(null, me.playerId, me.email)
        setData(await store.load(group.id))
      } catch {
        // no se pudo (el jugador ya no existe, o cambió el email):
        // cae en la pantalla "¿Quién sos?", que sigue funcionando
      }
    })()
  }, [group, loading, myPlayerId])

  const registerMember = useCallback(
    async (name: string | null, claimPlayerId: string | null, email: string) => {
      const { playerId } = await store.registerMember(name, claimPlayerId, email)
      // recordar en ESTE dispositivo quién sos: si la sesión pierde el vínculo
      // (pasa al entrar desde otro lado), la app se re-vincula sola y en
      // silencio, sin volver a preguntar nada.
      try {
        localStorage.setItem(ME_KEY, JSON.stringify({ playerId, email: email.trim().toLowerCase() }))
      } catch {
        // storage lleno o bloqueado: el auto-relink es un extra, no rompe nada
      }
      await loadGroups()
    },
    [loadGroups],
  )

  const requireGroup = (): string => {
    if (!group) throw new Error('sin grupo')
    return group.id
  }

  const configureAbono = useCallback(
    async (weekday: number | null, cupos: number) => {
      const gid = requireGroup()
      await store.setAbonoConfig(gid, weekday, cupos)
      ensuredEventsFor.current = null
      setGroup((g) => (g ? { ...g, abonoWeekday: weekday, abonoCupos: cupos } : g))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group],
  )

  // ---------- jugadores y partidos ----------

  const addPlayer = useCallback(
    async (name: string) => {
      const gid = requireGroup()
      const p: Player = { id: newId(), name: name.trim(), active: true, createdAt: new Date().toISOString() }
      await store.savePlayer(p, gid)
      setData((prev) => ({ ...prev, players: [...prev.players, p] }))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group],
  )

  const savePlayerUpdate = useCallback(
    async (id: string, patch: Partial<Player>) => {
      const gid = requireGroup()
      const p = data.players.find((x) => x.id === id)
      if (!p) return
      const updated = { ...p, ...patch }
      await store.savePlayer(updated, gid)
      setData((prev) => ({ ...prev, players: prev.players.map((x) => (x.id === id ? updated : x)) }))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group, data.players],
  )

  const renamePlayer = useCallback(
    (id: string, name: string) => savePlayerUpdate(id, { name: name.trim() }),
    [savePlayerUpdate],
  )
  const setPlayerEmail = useCallback(
    (id: string, email: string) => savePlayerUpdate(id, { email: email.trim().toLowerCase() }),
    [savePlayerUpdate],
  )
  const setPlayerActive = useCallback(
    (id: string, active: boolean) => savePlayerUpdate(id, { active }),
    [savePlayerUpdate],
  )

  const saveMatch = useCallback(
    async (m: Match) => {
      const gid = requireGroup()
      await store.saveMatch(m, gid)
      setData((prev) => {
        const i = prev.matches.findIndex((x) => x.id === m.id)
        const matches = i >= 0 ? prev.matches.map((x) => (x.id === m.id ? m : x)) : [...prev.matches, m]
        return { ...prev, matches }
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group],
  )

  const deleteMatch = useCallback(async (id: string) => {
    await store.deleteMatch(id)
    setData((prev) => ({ ...prev, matches: prev.matches.filter((x) => x.id !== id) }))
  }, [])

  // ---------- convocatorias ----------

  const saveEvent = useCallback(
    async (e: PadelEvent) => {
      const gid = requireGroup()
      await store.saveEvent(e, gid)
      setData((prev) => {
        const i = prev.events.findIndex((x) => x.id === e.id)
        const events = i >= 0 ? prev.events.map((x) => (x.id === e.id ? e : x)) : [...prev.events, e]
        return { ...prev, events }
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group],
  )

  const persistSignup = useCallback(
    async (s: Signup) => {
      const gid = requireGroup()
      await store.saveSignup(s, gid)
      setData((prev) => {
        const i = prev.signups.findIndex((x) => x.id === s.id)
        const signups = i >= 0 ? prev.signups.map((x) => (x.id === s.id ? s : x)) : [...prev.signups, s]
        return { ...prev, signups }
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group],
  )

  const signUp = useCallback(
    async (eventId: string, playerId: string) => {
      const existing = data.signups.find((s) => s.eventId === eventId && s.playerId === playerId)
      if (existing) {
        // re-anotarse tras una baja: conserva el timestamp original (no se
        // mejora el escalón del día bajándose y volviéndose a anotar)
        await persistSignup({ ...existing, status: 'anotado', cancelledAt: undefined })
        return
      }
      try {
        await persistSignup({
          id: newId(),
          eventId,
          playerId,
          status: 'anotado',
          createdAt: new Date().toISOString(),
        })
      } catch (e) {
        // ya existía una inscripción (otro dispositivo o datos viejos): releer
        if (e instanceof Error && /duplicate key/i.test(e.message)) {
          await refresh()
          return
        }
        throw e
      }
    },
    [data.signups, persistSignup, refresh],
  )

  const signDown = useCallback(
    async (eventId: string, playerId: string) => {
      const existing = data.signups.find((s) => s.eventId === eventId && s.playerId === playerId)
      if (!existing) return
      await persistSignup({ ...existing, status: 'baja', cancelledAt: new Date().toISOString() })
    },
    [data.signups, persistSignup],
  )

  // Cerrar (o corregir) la noche: lo que marcó cada uno + cargos (la plata
  // sigue al juego). Parte SIEMPRE de las marcas explícitas, nunca del cupo
  // recalculado (ver lib/night.ts).
  const finalizeNight = useCallback(
    async (event: PadelEvent, marks: Record<string, NightMark>) => {
      const gid = requireGroup()
      const now = new Date().toISOString()
      const eventSignups = data.signups.filter((x) => x.eventId === event.id)
      const changes = resolveNightStatuses(event.id, eventSignups, marks, now)
      for (const s of changes) await persistSignup(s)

      const updated: PadelEvent = { ...event, status: 'jugada' }
      await store.saveEvent(updated, gid)

      const playedIds = playedFromMarks(marks)
      await store.deleteLedgerByEvent(event.id)
      const abonoMonth = data.abonoMonths.find((m) => m.month === monthOf(event.date))
      const cost = nightCost(updated, abonoMonth, data.events)
      const consumos = buildConsumos(updated, playedIds, cost, now)
      await store.addLedger(consumos, gid)

      setData((prev) => ({
        ...prev,
        events: prev.events.map((x) => (x.id === event.id ? updated : x)),
        ledger: [...prev.ledger.filter((l) => !(l.eventId === event.id && l.type === 'consumo')), ...consumos],
      }))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group, data.signups, data.abonoMonths, data.events, persistSignup],
  )

  // ---------- plata ----------

  const saveAbonoMonth = useCallback(
    async (m: AbonoMonth) => {
      const gid = requireGroup()
      await store.saveAbonoMonth(m, gid)
      setData((prev) => {
        const i = prev.abonoMonths.findIndex((x) => x.month === m.month)
        const abonoMonths =
          i >= 0 ? prev.abonoMonths.map((x) => (x.month === m.month ? m : x)) : [...prev.abonoMonths, m]
        return { ...prev, abonoMonths }
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group],
  )

  const deleteAbonoMonth = useCallback(async (id: string) => {
    await store.deleteAbonoMonth(id)
    setData((prev) => ({ ...prev, abonoMonths: prev.abonoMonths.filter((m) => m.id !== id) }))
  }, [])

  const registerPayment = useCallback(
    async (playerId: string, amount: number, month: string, notes?: string) => {
      const gid = requireGroup()
      const now = new Date()
      const entry = newPayment(playerId, amount, month, todayAR(now), now.toISOString(), notes)
      await store.addLedger([entry], gid)
      setData((prev) => ({ ...prev, ledger: [...prev.ledger, entry] }))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group],
  )

  const removeLedgerEntry = useCallback(async (id: string) => {
    await store.deleteLedger(id)
    setData((prev) => ({ ...prev, ledger: prev.ledger.filter((l) => l.id !== id) }))
  }, [])

  const castNightVote = useCallback(
    (eventId: string, targetPlayerId: string, score: number) => store.castNightVote(eventId, targetPlayerId, score),
    [],
  )
  const myNightVotes = useCallback((eventId: string) => store.myNightVotes(eventId), [])

  const value: DataContextValue = {
    group,
    groupsLoading,
    needsRegistration: hasSession && !groupsLoading && group === null,
    needsPlayerLink: hasSession && !groupsLoading && group !== null && !loading && myPlayerId === null,
    listClaimable,
    registerMember,
    configureAbono,
    players: data.players,
    matches: data.matches,
    events: data.events,
    signups: data.signups,
    abonoMonths: data.abonoMonths,
    ledger: data.ledger,
    computed,
    loading,
    error,
    mode: store.mode,
    myPlayerId,
    addPlayer,
    renamePlayer,
    setPlayerEmail,
    setPlayerActive,
    saveMatch,
    deleteMatch,
    saveEvent,
    signUp,
    signDown,
    finalizeNight,
    refresh,
    saveAbonoMonth,
    deleteAbonoMonth,
    registerPayment,
    removeLedgerEntry,
    voteSummary: data.voteSummary,
    castNightVote,
    myNightVotes,
  }

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useData debe usarse dentro de <DataProvider>')
  return ctx
}
