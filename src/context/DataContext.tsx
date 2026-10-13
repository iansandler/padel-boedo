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
import { effectiveLedger, newPayment } from '../lib/money'
import {
  AUTO_CLOSE_NOTE,
  autoClosePlan,
  removalsFromMarks,
  resolveNightStatuses,
  type NightMark,
  type NightOutcome,
} from '../lib/night'
import { computeAll } from '../lib/ratings'
import {
  effectiveDate,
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
import { applyEventPatch, type EventPatch, type GroupData, type Store } from '../store/store'
import { useAuth } from './AuthContext'

// Toda escritura se cuenta: un refresco que arrancó antes de una escritura (o
// mientras corre) se descarta, para no pisar con datos viejos lo recién guardado.
let writeGen = 0
let writesInFlight = 0
const READS = new Set(['mode', 'listGroups', 'listClaimable', 'load', 'myNightVotes'])
const store: Store = new Proxy(createStore(), {
  get(target, prop, receiver) {
    const value = Reflect.get(target, prop, receiver)
    if (typeof value !== 'function' || READS.has(String(prop))) return value
    return async (...args: unknown[]) => {
      writeGen++
      writesInFlight++
      try {
        return await value.apply(target, args)
      } finally {
        writesInFlight--
      }
    }
  },
})
/** en este dispositivo: quién sos (para re-vincular solo si la sesión se pierde) */
export const ME_KEY = 'padel-boedo-me'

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
const UNDO_WINDOW_MS = 15 * 60_000

/** venue: string = se jugó en otra cancha · null = en el club · undefined = no tocar */
export type NightCloseOptions = { venue?: string | null; aFavor?: boolean }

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
  /** crea un jugador (o reusa/reactiva uno con el mismo nombre) y devuelve su id */
  addPlayer: (name: string) => Promise<string>
  renamePlayer: (id: string, name: string) => Promise<void>
  setPlayerEmail: (id: string, email: string) => Promise<void>
  setPlayerActive: (id: string, active: boolean) => Promise<void>
  /** foto de perfil (cualquiera puede ponerle la foto a cualquiera); null = sacarla */
  setPlayerPhoto: (id: string, photo: Blob | null) => Promise<void>
  saveMatch: (m: Match) => Promise<void>
  deleteMatch: (id: string) => Promise<void>
  // convocatorias
  saveEvent: (e: PadelEvent) => Promise<void>
  /** cambiar solo algunos campos de una fecha (parejas, cupos, estado…) */
  patchEvent: (id: string, patch: EventPatch) => Promise<void>
  signUp: (eventId: string, playerId: string) => Promise<void>
  /** baja = no puedo ir · cedio = le dejo mi lugar al primero en espera · salir = salgo de la espera */
  signDown: (eventId: string, playerId: string, mode?: 'baja' | 'cedio' | 'salir') => Promise<Signup | undefined>
  /** deshacer una baja/cesión/salida: vuelve a guardar la inscripción tal cual estaba */
  restoreSignup: (s: Signup) => Promise<void>
  /** qué pasó con una fecha: suspendida, otro día, reactivar */
  resolveNight: (event: PadelEvent, outcome: NightOutcome) => Promise<void>
  /** partido extra que usa el turno a favor de una fecha */
  createRecovery: (source: PadelEvent, date: string) => Promise<void>
  /** resultado del jueves: guarda el partido y cierra la noche en un paso */
  saveNightResult: (
    event: PadelEvent,
    match: Match,
    marks: Record<string, NightMark>,
    opts?: NightCloseOptions,
  ) => Promise<void>
  /** cerrar o corregir la noche con lo que cada uno marcó (nunca recalcula el cupo) */
  finalizeNight: (event: PadelEvent, marks: Record<string, NightMark>, opts?: NightCloseOptions) => Promise<void>
  /** relee todo del servidor sin pantalla de carga */
  refresh: () => Promise<void>
  // plata
  saveAbonoMonth: (m: AbonoMonth) => Promise<void>
  deleteAbonoMonth: (id: string) => Promise<void>
  registerPayment: (playerId: string, amount: number, month: string, notes?: string) => Promise<void>
  /** varios pagos de una (p. ej. "pagaron todos"); devuelve los ids para poder deshacer */
  registerPayments: (
    items: { playerId: string; amount: number }[],
    month: string,
    notes?: string,
    /** la noche a la que corresponde (p. ej. un invitado que pagó en la cancha) */
    eventId?: string,
  ) => Promise<string[]>
  removeLedgerEntry: (id: string) => Promise<void>
  /** deshacer varios movimientos de una */
  removeLedgerEntries: (ids: string[]) => Promise<void>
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
    if (!group || refreshing.current || writesInFlight > 0) return
    refreshing.current = true
    try {
      const gen = writeGen
      const d = await store.load(group.id)
      if (gen !== writeGen || writesInFlight > 0) return // se escribió en el medio: reintenta el próximo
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
      const today = todayAR()
      const future = data.events.filter((e) => e.kind === 'abono' && e.status === 'abierta' && e.date >= today)
      const removed: string[] = []
      for (const e of future) {
        const signedUp = data.signups.some((s) => s.eventId === e.id)
        // cambió el día: las fechas futuras del día viejo sin anotados se borran
        if (weekday !== group?.abonoWeekday && atNoon(e.date).getDay() !== weekday && !signedUp) {
          await store.deleteEvent(e.id)
          removed.push(e.id)
        } else if (e.cupos !== cupos) {
          // cambió la cantidad de lugares: vale también para las fechas ya creadas
          await store.patchEvent(e.id, { cupos })
        }
      }
      setData((prev) => ({
        ...prev,
        events: prev.events
          .filter((e) => !removed.includes(e.id))
          .map((e) => (future.some((f) => f.id === e.id) && !removed.includes(e.id) ? { ...e, cupos } : e)),
      }))
      ensuredEventsFor.current = null
      setGroup((g) => (g ? { ...g, abonoWeekday: weekday, abonoCupos: cupos } : g))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group, data.events, data.signups],
  )

  // ---------- jugadores y partidos ----------

  const addPlayer = useCallback(
    async (name: string) => {
      const gid = requireGroup()
      // "Martín" y "martin" son la misma persona: se reusa (y reactiva) en vez de duplicar
      const key = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
      const existing = data.players.find((x) => key(x.name) === key(name))
      if (existing) {
        if (!existing.active) {
          const updated = { ...existing, active: true }
          await store.savePlayer(updated, gid)
          setData((prev) => ({ ...prev, players: prev.players.map((x) => (x.id === existing.id ? updated : x)) }))
        }
        return existing.id
      }
      const p: Player = { id: newId(), name: name.trim(), active: true, createdAt: new Date().toISOString() }
      await store.savePlayer(p, gid)
      setData((prev) => ({ ...prev, players: [...prev.players, p] }))
      return p.id
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group, data.players],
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
  const setPlayerPhoto = useCallback(
    async (id: string, photo: Blob | null) => {
      const old = data.players.find((p) => p.id === id)?.photoUrl
      const photoUrl = photo ? await store.uploadPlayerPhoto(id, photo) : undefined
      await savePlayerUpdate(id, { photoUrl })
      // la vieja ya no la usa nadie: se borra (si falla, queda un archivo suelto)
      if (old && old !== photoUrl) void store.deletePlayerPhoto(old).catch(() => undefined)
    },
    [savePlayerUpdate, data.players],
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

  const patchEvent = useCallback(async (id: string, patch: EventPatch) => {
    await store.patchEvent(id, patch)
    setData((prev) => ({ ...prev, events: prev.events.map((x) => (x.id === id ? applyEventPatch(x, patch) : x)) }))
  }, [])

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
        if (existing.status === 'anotado') return
        // volver a anotarse: dentro de los 15 minutos es "deshacer" (recupera
        // su lugar); después, va al final de la fila. Así bajarse y volver no
        // borra la penalización ni conserva el lugar del lunes.
        const recent = existing.cancelledAt && Date.now() - Date.parse(existing.cancelledAt) < UNDO_WINDOW_MS
        const createdAt = recent ? existing.createdAt : new Date().toISOString()
        await persistSignup({ ...existing, status: 'anotado', cancelledAt: undefined, createdAt })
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
    async (eventId: string, playerId: string, mode: 'baja' | 'cedio' | 'salir' = 'baja') => {
      const existing = data.signups.find((s) => s.eventId === eventId && s.playerId === playerId)
      if (!existing) return undefined
      if (mode === 'salir') {
        await store.deleteSignup(existing.id)
        setData((prev) => ({ ...prev, signups: prev.signups.filter((x) => x.id !== existing.id) }))
      } else {
        await persistSignup({ ...existing, status: mode, cancelledAt: new Date().toISOString() })
      }
      return existing
    },
    [data.signups, persistSignup],
  )

  const restoreSignup = useCallback((s: Signup) => persistSignup(s), [persistSignup])

  // Cerrar (o corregir) la noche: lo que marcó cada uno. Parte SIEMPRE de
  // las marcas explícitas, nunca del cupo recalculado (ver lib/night.ts).
  // La plata no se escribe: los consumos se derivan de las noches jugadas.
  const finalizeNight = useCallback(
    async (event: PadelEvent, marks: Record<string, NightMark>, opts: NightCloseOptions = {}) => {
      const now = new Date().toISOString()
      const patch: EventPatch = { status: 'jugada' }
      // una persona la cerró (o la corrigió): deja de ser "se cerró sola"
      if (event.notes === AUTO_CLOSE_NOTE) patch.notes = null
      if (opts.venue === null) Object.assign(patch, { venue: null, turno: null })
      else if (opts.venue) Object.assign(patch, { venue: opts.venue, turno: opts.aFavor === false ? 'perdido' : 'a_favor' })
      // primero la fecha: si falta el SQL v9, falla antes de tocar inscripciones
      await patchEvent(event.id, patch)

      const eventSignups = data.signups.filter((x) => x.eventId === event.id)
      try {
        for (const s of resolveNightStatuses(event.id, eventSignups, marks, now, effectiveDate(event))) await persistSignup(s)
        // "No estaba": esa inscripción no debería existir (neutro, como salir de la espera)
        const removals = removalsFromMarks(eventSignups, marks)
        for (const id of removals) await store.deleteSignup(id)
        if (removals.length) setData((prev) => ({ ...prev, signups: prev.signups.filter((x) => !removals.includes(x.id)) }))
      } catch (e) {
        // otro dispositivo cambió estas inscripciones: releer para que el reintento parta de lo real
        if (e instanceof Error && /duplicate key/i.test(e.message)) await refresh()
        throw e
      }
    },
    [data.signups, persistSignup, patchEvent, refresh],
  )

  const saveNightResult = useCallback(
    async (event: PadelEvent, match: Match, marks: Record<string, NightMark>, opts?: NightCloseOptions) => {
      // primero cerrar la noche (si falla, no queda un partido suelto que un
      // reintento duplicaría); después el partido, siempre con el mismo id
      await finalizeNight(event, marks, opts)
      await saveMatch({ ...match, eventId: event.id })
    },
    [saveMatch, finalizeNight],
  )

  // Qué pasó con la fecha (suspendida / otro día / reactivar una suspendida)
  const resolveNight = useCallback(
    async (event: PadelEvent, outcome: NightOutcome) => {
      // una persona decidió qué pasó: deja de ser "se cerró sola"
      const clearAuto: EventPatch = event.notes === AUTO_CLOSE_NOTE ? { notes: null } : {}
      switch (outcome.kind) {
        case 'suspendida':
          return patchEvent(event.id, { ...clearAuto, status: 'cancelada', turno: outcome.aFavor ? 'a_favor' : 'perdido' })
        case 'otro_dia':
          return patchEvent(event.id, { playDate: outcome.playDate === event.date ? null : outcome.playDate })
        case 'reactivar':
          return patchEvent(event.id, { ...clearAuto, status: 'abierta', turno: null, venue: null })
      }
    },
    [patchEvent],
  )

  // Cierre automático (ver lib/night.ts): las noches que nadie cerró se
  // cierran solas con la lista (o con el partido cargado), una vez por fecha.
  // Primero la fecha, y SOLO si sigue abierta: si otro dispositivo se adelantó,
  // no se pisa nada. Si fallan las inscripciones, la fecha vuelve a abrirse
  // para que el próximo intento parta de cero.
  const autoCloseTried = useRef(new Set<string>())
  useEffect(() => {
    if (!group || loading) return
    const rankingPoints = Object.fromEntries(data.players.map((p) => [p.id, computed.stats[p.id]?.points ?? 1000]))
    const plan = autoClosePlan({
      events: data.events,
      signups: data.signups,
      matches: data.matches,
      abonoMonths: data.abonoMonths,
      rankingPoints,
      today: todayAR(),
    }).filter((p) => !autoCloseTried.current.has(p.event.id))
    if (plan.length === 0) return
    for (const p of plan) autoCloseTried.current.add(p.event.id)
    const signupsNow = data.signups
    void (async () => {
      for (const { event, marks } of plan) {
        try {
          const closed = await store.closeEventIfOpen(event.id, AUTO_CLOSE_NOTE)
          if (!closed) {
            await refresh()
            return
          }
        } catch {
          return // sin conexión: se intenta en la próxima carga
        }
        setData((prev) => ({
          ...prev,
          events: prev.events.map((x) => (x.id === event.id ? { ...x, status: 'jugada', notes: AUTO_CLOSE_NOTE } : x)),
        }))
        const day = effectiveDate(event)
        const eventSignups = signupsNow.filter((x) => x.eventId === event.id)
        try {
          for (const s of resolveNightStatuses(event.id, eventSignups, marks, `${day}T23:00:00Z`, day)) await persistSignup(s)
        } catch {
          try {
            await patchEvent(event.id, { status: 'abierta', notes: null })
          } catch {
            // queda cerrada a medias hasta que alguien la corrija
          }
          autoCloseTried.current.delete(event.id)
          return
        }
      }
    })()
  }, [group, loading, data, computed, refresh, persistSignup, patchEvent])

  const createRecovery = useCallback(
    async (source: PadelEvent, date: string) => {
      await saveEvent({
        id: newId(),
        date,
        kind: 'adhoc',
        cupos: group?.abonoCupos ?? source.cupos,
        status: 'abierta',
        preassigned: [],
        pairs: [],
        createdAt: new Date().toISOString(),
        recovers: source.id,
      })
    },
    [group, saveEvent],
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

  const registerPayments = useCallback(
    async (items: { playerId: string; amount: number }[], month: string, notes?: string, eventId?: string) => {
      const gid = requireGroup()
      const now = new Date()
      const entries = items
        .filter((x) => x.amount > 0)
        .map((x) => ({ ...newPayment(x.playerId, x.amount, month, todayAR(now), now.toISOString(), notes), eventId }))
      if (entries.length === 0) return []
      // un solo insert: o se guardan todos o ninguno
      await store.addLedger(entries, gid)
      setData((prev) => ({ ...prev, ledger: [...prev.ledger, ...entries] }))
      return entries.map((e) => e.id)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group],
  )

  const removeLedgerEntry = useCallback(async (id: string) => {
    await store.deleteLedger(id)
    setData((prev) => ({ ...prev, ledger: prev.ledger.filter((l) => l.id !== id) }))
  }, [])

  const removeLedgerEntries = useCallback(async (ids: string[]) => {
    for (const id of ids) await store.deleteLedger(id)
    setData((prev) => ({ ...prev, ledger: prev.ledger.filter((l) => !ids.includes(l.id)) }))
  }, [])

  const castNightVote = useCallback(
    (eventId: string, targetPlayerId: string, score: number) => store.castNightVote(eventId, targetPlayerId, score),
    [],
  )
  const myNightVotes = useCallback((eventId: string) => store.myNightVotes(eventId), [])

  // La plata que ve la app: pagos guardados + consumos derivados de las noches
  const ledger = useMemo(
    () => effectiveLedger(data.ledger, data.events, data.signups, data.abonoMonths),
    [data.ledger, data.events, data.signups, data.abonoMonths],
  )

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
    ledger,
    computed,
    loading,
    error,
    mode: store.mode,
    myPlayerId,
    addPlayer,
    renamePlayer,
    setPlayerEmail,
    setPlayerActive,
    setPlayerPhoto,
    saveMatch,
    deleteMatch,
    saveEvent,
    patchEvent,
    signUp,
    signDown,
    restoreSignup,
    resolveNight,
    createRecovery,
    saveNightResult,
    finalizeNight,
    refresh,
    saveAbonoMonth,
    deleteAbonoMonth,
    registerPayment,
    registerPayments,
    removeLedgerEntry,
    removeLedgerEntries,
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
