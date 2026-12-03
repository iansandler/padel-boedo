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
import {
  AUTO_CLOSE_NOTE,
  autoClosePlan,
  isFreshSignup,
  leaveWaitlist,
  marksForMatch,
  matchToCorrect,
  removalsFromMarks,
  reopenSignups,
  REOPENED_NOTE,
  resignedSignup,
  resolveNightStatuses,
  type NightMark,
  type NightOutcome,
} from '../lib/night'
import { nameKey } from '../lib/names'
import {
  buildMoney,
  newPayment,
  newPurchase,
  newTransfer,
  nextAbonoMonth,
  type MoneyState,
} from '../lib/pozo'
import { computeAll } from '../lib/ratings'
import {
  effectiveDate,
  newId,
  type AbonoMonth,
  type ComputedState,
  type LedgerEntry,
  type Match,
  type PadelEvent,
  type Pair,
  type Player,
  type Signup,
} from '../lib/types'
import { createStore, type GroupInfo } from '../store'
import { applyEventPatch, type EventPatch, type GroupData, type PlayerField, type Store } from '../store/store'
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
/** intentos de cierre automático por fecha en una visita (un error que no se va no se reintenta para siempre) */
const AUTO_CLOSE_MAX_TRIES = 3

/** las noches que hoy se cierran solas, con estos datos (ver autoClosePlan en lib/night.ts) */
function autoPlan(d: GroupData, computed: ComputedState, today: string) {
  const rankingPoints = Object.fromEntries(d.players.map((p) => [p.id, computed.stats[p.id]?.points ?? 1000]))
  return autoClosePlan({
    events: d.events,
    signups: d.signups,
    matches: d.matches,
    abonoMonths: d.abonoMonths,
    rankingPoints,
    today,
  })
}

/** venue: string = se jugó en otra cancha · null = en el club · undefined = no tocar */
export type NightCloseOptions = { venue?: string | null; aFavor?: boolean }

/** cómo sale alguien de la lista (ver signDown) */
export type SignDownMode = 'baja' | 'cedio' | 'espera' | 'salir'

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
  /** anota a cualquiera (no solo a mí). Devuelve si anotó algo: false = ya estaba en la lista
   *  (acá o cargado desde otro teléfono), así quien llama no ofrece "deshacer" algo que no hizo */
  signUp: (eventId: string, playerId: string) => Promise<boolean>
  /** baja = no puedo ir · cedio = le dejo mi lugar al primero en espera · espera = salgo de la
   *  espera (si me anoté el lunes cuenta como afuera; ver leaveWaitlist) · salir = la inscripción
   *  se borra sin que cuente (un invitado, deshacer un "Me anoto"). Una baja a minutos de
   *  anotarse también se borra: es deshacer un toque, no una baja tardía. */
  signDown: (eventId: string, playerId: string, mode?: SignDownMode) => Promise<Signup | undefined>
  /** deshacer una baja/cesión/salida: vuelve a guardar la inscripción tal cual estaba */
  restoreSignup: (s: Signup) => Promise<void>
  /** qué pasó con una fecha: suspendida, otro día, reactivar */
  resolveNight: (event: PadelEvent, outcome: NightOutcome) => Promise<void>
  /** partido extra que usa el turno a favor de una fecha */
  createRecovery: (source: PadelEvent, date: string) => Promise<void>
  /** resultado del jueves: guarda el partido y cierra la noche en un paso. Devuelve el partido
   *  como quedó guardado: si otro teléfono ya había cargado el de esta noche, se corrige ese
   *  (mismo id) en vez de crear otro. */
  saveNightResult: (
    event: PadelEvent,
    match: Match,
    marks: Record<string, NightMark>,
    opts?: NightCloseOptions,
  ) => Promise<Match>
  /** cerrar o corregir la noche con lo que cada uno marcó (nunca recalcula el cupo).
   *  marks como función: primero relee del servidor y las marcas se arman con lo leído
   *  (el cierre de un toque, que no pasa por un panel que haya releído al abrirse) */
  finalizeNight: (
    event: PadelEvent,
    marks: Record<string, NightMark> | ((fresh: GroupData) => Record<string, NightMark>),
    opts?: NightCloseOptions,
  ) => Promise<void>
  /** relee todo del servidor sin pantalla de carga */
  refresh: () => Promise<void>
  // plata (ver lib/pozo.ts)
  /** la plata del grupo: compras de turnos, noches cobradas, saldos y lo que falta poner */
  money: MoneyState
  /** cargar o corregir una compra de turnos (N turnos por $X) */
  savePurchase: (p: { id?: string; month: string; turns: number; cost: number }) => Promise<void>
  removePurchase: (id: string) => Promise<void>
  /** quiénes son abonados (queda hasta que alguien lo cambie) y las parejas fijas del mes */
  saveMembers: (memberIds: string[], pairs: Pair[]) => Promise<void>
  /** plata que alguien puso para el club; devuelve los ids para poder deshacer */
  registerPayments: (
    items: { playerId: string; amount: number }[],
    notes?: string,
    /** la noche a la que corresponde */
    eventId?: string,
  ) => Promise<string[]>
  /** plata que pasó de una persona a otra (un invitado que paga su noche); devuelve los ids */
  registerTransfer: (fromId: string, toId: string, amount: number, eventId?: string) => Promise<string[]>
  /** borrar movimientos (pagos, los dos lados de una transferencia, una compra) */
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
  // Lo último que se sabe, para las acciones que corren después de un render:
  // el "Deshacer" de un aviso o un guardado que primero relee del servidor
  // verían, por su clausura, los datos de cuando se dibujó el botón.
  const latest = useRef(data)
  latest.current = data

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
  const loadInFlight = useRef<Promise<GroupData | null> | null>(null)
  // Relee todo y devuelve lo leído (null si no se pudo: sin conexión o con
  // una escritura en el medio). Si ya hay una lectura en vuelo, es esa misma.
  const reload = useCallback((): Promise<GroupData | null> => {
    if (!group || writesInFlight > 0) return Promise.resolve(null)
    if (loadInFlight.current) return loadInFlight.current
    const job = (async () => {
      try {
        const gen = writeGen
        const d = await store.load(group.id)
        if (gen !== writeGen || writesInFlight > 0) return null // se escribió en el medio: reintenta el próximo
        lastSync.current = Date.now()
        latest.current = d
        setData(d)
        setError(null)
        return d
      } catch {
        // sin conexión: se mantiene lo último que se vio
        return null
      } finally {
        loadInFlight.current = null
      }
    })()
    loadInFlight.current = job
    return job
  }, [group])
  const refresh = useCallback(async () => {
    await reload()
  }, [reload])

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
      // (la misma regla con la que las pantallas avisan "ese nombre ya está": lib/names.ts)
      const existing = data.players.find((x) => nameKey(x.name) === nameKey(name))
      if (existing) {
        if (!existing.active) {
          const updated = { ...existing, active: true }
          // solo lo que cambia: el resto de esta copia puede ser más vieja que la del servidor
          await store.savePlayer(updated, gid, ['active'])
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
      // se guarda exactamente lo que se cambió acá: si esta copia quedó atrás
      // (un refresco descartado), comparar contra ella revertiría el nombre o
      // la foto que otro teléfono acaba de cambiar
      await store.savePlayer(updated, gid, Object.keys(patch) as PlayerField[])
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
      const existing = latest.current.signups.find((s) => s.eventId === eventId && s.playerId === playerId)
      if (existing) {
        if (existing.status === 'anotado') return false
        // volver a anotarse: dentro de los 15 minutos es "deshacer" (recupera
        // su lugar); después, va al final de la fila. Así bajarse y volver no
        // borra la penalización ni conserva el lugar del lunes (ver resignedSignup).
        const event = latest.current.events.find((e) => e.id === eventId)
        await persistSignup(resignedSignup(existing, new Date().toISOString(), event && effectiveDate(event)))
        return true
      }
      try {
        await persistSignup({
          id: newId(),
          eventId,
          playerId,
          status: 'anotado',
          createdAt: new Date().toISOString(),
        })
        return true
      } catch (e) {
        // ya existía una inscripción (otro dispositivo o datos viejos): releer.
        // No se anotó nada acá: esa inscripción es de quien la hizo.
        if (e instanceof Error && /duplicate key/i.test(e.message)) {
          await refresh()
          return false
        }
        throw e
      }
    },
    [persistSignup, refresh],
  )

  const signDown = useCallback(
    async (eventId: string, playerId: string, mode: SignDownMode = 'baja') => {
      const existing = latest.current.signups.find((s) => s.eventId === eventId && s.playerId === playerId)
      if (!existing) return undefined
      // salir de la espera sin estar anotado: otro teléfono ya lo cambió (cedió,
      // cierre); borrarlo acá le sacaba lo que ya tenía
      if (mode === 'espera' && existing.status !== 'anotado') return undefined
      const nowIso = new Date().toISOString()
      // salir de la espera: lo que queda lo decide la regla del lunes (null = se borra)
      const event = latest.current.events.find((e) => e.id === eventId)
      const kept = mode === 'espera' && event ? leaveWaitlist(existing, event, nowIso) : null
      // un "Me anoto" por error (se baja a minutos de anotarse) se borra como
      // salir de la espera: no es una baja tardía ni deja rastro
      if (kept) {
        await persistSignup(kept)
      } else if (mode === 'salir' || mode === 'espera' || (mode === 'baja' && isFreshSignup(existing, Date.now()))) {
        await store.deleteSignup(existing.id)
        setData((prev) => ({ ...prev, signups: prev.signups.filter((x) => x.id !== existing.id) }))
      } else {
        await persistSignup({ ...existing, status: mode, cancelledAt: nowIso })
      }
      return existing
    },
    [persistSignup],
  )

  const restoreSignup = useCallback((s: Signup) => persistSignup(s), [persistSignup])

  // Cerrar (o corregir) la noche: lo que marcó cada uno. Parte SIEMPRE de
  // las marcas explícitas, nunca del cupo recalculado (ver lib/night.ts).
  // La plata no se escribe: los consumos se derivan de las noches jugadas.
  // extra: lo que se guarda en la fecha junto con el cierre (las parejas del partido).
  const closeNight = useCallback(
    async (
      event: PadelEvent,
      marks: Record<string, NightMark>,
      opts: NightCloseOptions = {},
      extra: EventPatch = {},
    ) => {
      const now = new Date().toISOString()
      const patch: EventPatch = { ...extra, status: 'jugada' }
      // una persona la cerró (o la corrigió): deja de ser "se cerró sola" (o "reabierta")
      if (event.notes === AUTO_CLOSE_NOTE || event.notes === REOPENED_NOTE) patch.notes = null
      if (opts.venue === null) Object.assign(patch, { venue: null, turno: null })
      else if (opts.venue) Object.assign(patch, { venue: opts.venue, turno: opts.aFavor === false ? 'perdido' : 'a_favor' })
      // primero la fecha: si falta el SQL v9, falla antes de tocar inscripciones
      await patchEvent(event.id, patch)

      // las inscripciones como están AHORA (no las de cuando se dibujó el panel)
      const eventSignups = latest.current.signups.filter((x) => x.eventId === event.id)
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
    [persistSignup, patchEvent, refresh],
  )

  const finalizeNight = useCallback(
    async (
      event: PadelEvent,
      marks: Record<string, NightMark> | ((fresh: GroupData) => Record<string, NightMark>),
      opts?: NightCloseOptions,
    ) => {
      if (typeof marks !== 'function') return closeNight(event, marks, opts)
      // Cierre de un toque ("Jugaron estos N"): no hay panel que relea al
      // abrirse, y un teléfono que recién vuelve a la app cerraba con la lista
      // de antes (pisando la baja de uno y dejando "afuera" al que entró).
      // Se relee y las marcas salen de lo leído.
      const fresh = (await reload()) ?? latest.current
      return closeNight(event, marks(fresh), opts)
    },
    [closeNight, reload],
  )

  const saveNightResult = useCallback(
    async (event: PadelEvent, match: Match, marks: Record<string, NightMark>, opts?: NightCloseOptions) => {
      // Dos teléfonos con el panel abierto traen cada uno su id de partido y
      // la base no impide dos partidos de la misma fecha. Por eso se relee
      // justo antes de guardar: si la noche ya tiene partido y el de este
      // panel es nuevo, se corrige el que está (gana el último que guarda,
      // pero el ranking cuenta un solo partido). Con 8 lugares hay dos
      // canchas: ahí dos partidos de la misma noche son lo normal.
      const fresh = (await reload()) ?? latest.current
      const known = fresh.matches.some((x) => x.id === match.id)
      const four = [...match.teamA, ...match.teamB]
      // el que está: el de la noche, o el mismo partido cargado desde Ranking
      // pasada la medianoche (suelto, con fecha del día siguiente)
      const existing = known || event.cupos !== 4 ? undefined : matchToCorrect(event, fresh.matches, four)
      const saved: Match = {
        ...match,
        id: existing?.id ?? match.id,
        createdAt: existing?.createdAt ?? match.createdAt,
        eventId: event.id,
      }
      // las parejas de la fecha son las del partido: la tarjeta y el resultado no pueden decir cosas distintas
      const pairs: EventPatch = event.cupos === 4 ? { pairs: [saved.teamA, saved.teamB] } : {}
      // una cancha: jugaron los 4 del partido y nadie más, aunque otro teléfono
      // haya cerrado la noche con otra gente mientras este panel estaba abierto
      const closing =
        event.cupos === 4
          ? marksForMatch(
              fresh.signups.filter((x) => x.eventId === event.id),
              marks,
              four,
            )
          : marks
      // primero cerrar la noche (si falla, no queda un partido suelto que un
      // reintento duplicaría); después el partido, siempre con el mismo id
      await closeNight(event, closing, opts, pairs)
      await saveMatch(saved)
      return saved
    },
    [saveMatch, closeNight, reload],
  )

  // Qué pasó con la fecha (suspendida / otro día / reactivar una suspendida)
  const resolveNight = useCallback(
    async (event: PadelEvent, outcome: NightOutcome) => {
      // una persona decidió qué pasó: deja de ser "se cerró sola" (o "reabierta")
      const clearNote: EventPatch =
        event.notes === AUTO_CLOSE_NOTE || event.notes === REOPENED_NOTE ? { notes: null } : {}
      // la lista de una noche que estuvo cerrada: los que "jugaron" vuelven a estar anotados
      const restoreList = async () => {
        const eventSignups = latest.current.signups.filter((x) => x.eventId === event.id)
        for (const s of reopenSignups(eventSignups)) await persistSignup(s)
      }
      switch (outcome.kind) {
        case 'suspendida':
          await patchEvent(event.id, { ...clearNote, status: 'cancelada', turno: outcome.aFavor ? 'a_favor' : 'perdido' })
          // "No se jugó" sobre una noche cerrada: nadie jugó. Va después de la
          // fecha: si se corta acá, una suspendida con gente en "jugó" no le
          // cambia nada a nadie (y "Reabrir" lo termina de acomodar).
          if (event.status === 'jugada') await restoreList()
          return
        case 'otro_dia':
          return patchEvent(event.id, { playDate: outcome.playDate === event.date ? null : outcome.playDate })
        case 'reactivar': {
          // Primero la lista, después la fecha: si se corta en el medio la
          // noche sigue cerrada y "Reabrir" se puede volver a tocar (al revés
          // quedaba abierta con la lista vacía y sin forma de reintentar).
          await restoreList()
          if (outcome.undo)
            // deshacer un cierre recién hecho: la fecha queda como estaba
            return patchEvent(event.id, {
              status: event.status === 'confirmada' ? 'confirmada' : 'abierta',
              turno: event.turno ?? null,
              venue: event.venue ?? null,
              notes: event.notes ?? null,
            })
          // una noche que ya pasó y alguien reabre no se vuelve a cerrar sola
          // (si no, el cierre automático la cerraría de nuevo en el acto)
          const past = effectiveDate(event) < todayAR()
          return patchEvent(event.id, { status: 'abierta', turno: null, venue: null, notes: past ? REOPENED_NOTE : null })
        }
      }
    },
    [patchEvent, persistSignup],
  )

  // Cierre automático (ver lib/night.ts): las noches que nadie cerró se
  // cierran solas con la lista (o con el partido cargado).
  //
  // Orden: releer → inscripciones → fecha (solo si sigue abierta).
  // - Antes era al revés (fecha, después inscripciones): si la app moría en
  //   el medio quedaba una noche JUGADA con todos "anotados" = todos "afuera"
  //   (+2 de prioridad a cada uno y nadie cobrado), y nada lo arreglaba. Con
  //   las inscripciones primero, un corte deja una noche ABIERTA con algunos
  //   en "jugó": no cuenta para prioridad ni plata, y el próximo intento (de
  //   cualquier teléfono) la termina: autoClosePlan los toma como parte de la lista.
  // - Dos teléfonos a la vez (el lunes a la mañana todos abren la app): los
  //   dos parten de los mismos datos y llegan al mismo plan, así que escriben
  //   las mismas filas con los mismos valores; el cierre condicional de la
  //   fecha lo gana uno solo y el otro relee. Si los dos quieren crear la fila
  //   de un invitado que jugó sin anotarse, la base rechaza la segunda
  //   (duplicate key): ese teléfono corta y reintenta con los datos nuevos.
  // - Lo que se pierde al no "reservar" la fecha primero: un teléfono con
  //   datos viejos podría pisar inscripciones de una noche que alguien acaba
  //   de cerrar a mano. Por eso se relee justo antes y el plan se recalcula
  //   con lo leído: la ventana queda en el segundo que tardan las escrituras.
  const autoCloseTried = useRef(new Set<string>())
  const autoCloseFails = useRef(new Map<string, number>())
  useEffect(() => {
    if (!group || loading) return
    const due = autoPlan(data, computed, todayAR())
      .map((p) => p.event.id)
      .filter((id) => !autoCloseTried.current.has(id))
    if (due.length === 0) return
    for (const id of due) autoCloseTried.current.add(id)
    const pending = new Set(due)
    // lo que no se llegó a cerrar se reintenta con el próximo cambio de datos
    const release = () => {
      for (const id of pending) autoCloseTried.current.delete(id)
    }
    void (async () => {
      const d = await reload()
      if (!d) return release() // sin conexión (o una escritura en el medio)
      const plan = autoPlan(d, computeAll(d.players, d.matches), todayAR()).filter((p) => pending.has(p.event.id))
      for (const { event, marks } of plan) {
        const day = effectiveDate(event)
        const eventSignups = d.signups.filter((x) => x.eventId === event.id)
        // esta fecha se resuelve acá (la cierra este teléfono u otro): no se libera
        pending.delete(event.id)
        try {
          for (const s of resolveNightStatuses(event.id, eventSignups, marks, `${day}T23:00:00Z`, day)) await persistSignup(s)
          if (!(await store.closeEventIfOpen(event.id, AUTO_CLOSE_NOTE))) {
            // otro dispositivo la cerró mientras tanto: se muestra lo suyo
            release()
            await refresh()
            return
          }
        } catch {
          // sin conexión, o la fila de un invitado que otro teléfono ya creó:
          // la fecha sigue abierta y se reintenta (pocas veces) con datos nuevos
          const fails = (autoCloseFails.current.get(event.id) ?? 0) + 1
          autoCloseFails.current.set(event.id, fails)
          if (fails < AUTO_CLOSE_MAX_TRIES) pending.add(event.id)
          return release()
        }
        setData((prev) => ({
          ...prev,
          events: prev.events.map((x) => (x.id === event.id ? { ...x, status: 'jugada', notes: AUTO_CLOSE_NOTE } : x)),
        }))
      }
    })()
  }, [group, loading, data, computed, reload, refresh, persistSignup])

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

  const today = todayAR()
  const weekday = group?.abonoWeekday ?? null
  // La plata que ve la app: compras + pagos guardados + lo jugado, derivado de las noches
  const money = useMemo(
    () =>
      buildMoney({
        events: data.events,
        signups: data.signups,
        abonoMonths: data.abonoMonths,
        ledger: data.ledger,
        weekday,
        today,
      }),
    [data.events, data.signups, data.abonoMonths, data.ledger, weekday, today],
  )

  // Abonados: una sola lista que queda hasta que alguien la cambie. Se guarda
  // en el mes del próximo jueves y en los meses ya creados después (la
  // prioridad lee el mes de cada fecha y, si no tiene, el anterior).
  const saveMembers = useCallback(
    async (memberIds: string[], pairs: Pair[]) => {
      const month = nextAbonoMonth(data.events, todayAR())
      const ids = [...new Set(memberIds)]
      const own = data.abonoMonths.find((m) => m.month === month)
      await saveAbonoMonth({ id: own?.id ?? newId(), month, cost: own?.cost ?? 0, memberIds: ids, pairs })
      for (const m of data.abonoMonths) {
        if (m.month > month) await saveAbonoMonth({ ...m, memberIds: ids })
      }
    },
    [data.events, data.abonoMonths, saveAbonoMonth],
  )

  // Compra de turnos: un movimiento de $0 con el detalle (N turnos por $X).
  // Corregir una compra conserva su hora de carga. Un abono cargado con la
  // versión anterior (el costo del mes) se convierte al corregirlo.
  const savePurchase = useCallback(
    async (p: { id?: string; month: string; turns: number; cost: number }) => {
      const gid = requireGroup()
      const now = new Date()
      const legacyMonth = p.id?.startsWith('legacy:') ? p.id.slice('legacy:'.length) : undefined
      const old = p.id && !legacyMonth ? data.ledger.find((l) => l.id === p.id) : undefined
      const by = old?.playerId ?? myPlayerId ?? data.players.find((x) => x.active)?.id
      if (!by) throw new Error('sin jugadores')
      const createdAt = old?.createdAt ?? (legacyMonth ? `${legacyMonth}-01T12:00:00.000Z` : now.toISOString())
      const date = old?.date ?? (legacyMonth ? `${legacyMonth}-01` : todayAR(now))
      const entry = newPurchase(by, { month: p.month, turns: p.turns, cost: p.cost }, date, createdAt)
      // primero la nueva; después se saca la vieja. Si eso falla quedan las
      // dos a la vista (se borra una), nunca ninguna.
      await store.addLedger([entry], gid)
      setData((prev) => ({ ...prev, ledger: [...prev.ledger, entry] }))
      if (old) {
        await store.deleteLedger(old.id)
        setData((prev) => ({ ...prev, ledger: prev.ledger.filter((l) => l.id !== old.id) }))
      }
      if (legacyMonth) {
        const m = data.abonoMonths.find((x) => x.month === legacyMonth)
        if (m) await saveAbonoMonth({ ...m, cost: 0 })
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group, data.ledger, data.players, data.abonoMonths, myPlayerId, saveAbonoMonth],
  )

  const registerPayments = useCallback(
    async (items: { playerId: string; amount: number }[], notes?: string, eventId?: string) => {
      const gid = requireGroup()
      const now = new Date()
      const entries = items
        .filter((x) => x.amount > 0)
        .map((x) => ({ ...newPayment(x.playerId, x.amount, todayAR(now), now.toISOString(), notes), eventId }))
      if (entries.length === 0) return []
      // un solo insert: o se guardan todos o ninguno
      await store.addLedger(entries, gid)
      setData((prev) => ({ ...prev, ledger: [...prev.ledger, ...entries] }))
      return entries.map((e) => e.id)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group],
  )

  const registerTransfer = useCallback(
    async (fromId: string, toId: string, amount: number, eventId?: string) => {
      const gid = requireGroup()
      const now = new Date()
      const entries = newTransfer(fromId, toId, amount, todayAR(now), now.toISOString(), eventId)
      // un solo insert: los dos lados o ninguno
      await store.addLedger(entries, gid)
      setData((prev) => ({ ...prev, ledger: [...prev.ledger, ...entries] }))
      return entries.map((e) => e.id)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group],
  )

  const removeLedgerEntries = useCallback(async (ids: string[]) => {
    const done: string[] = []
    try {
      for (const id of ids) {
        await store.deleteLedger(id)
        done.push(id)
      }
    } finally {
      // lo que se llegó a borrar se refleja aunque el resto falle (se ve y se puede reintentar)
      if (done.length) setData((prev) => ({ ...prev, ledger: prev.ledger.filter((l) => !done.includes(l.id)) }))
    }
  }, [])

  const removePurchase = useCallback(
    async (id: string) => {
      // un abono de la versión anterior vive en el mes: se borra poniéndole costo 0
      if (id.startsWith('legacy:')) {
        const m = data.abonoMonths.find((x) => x.month === id.slice('legacy:'.length))
        if (m) await saveAbonoMonth({ ...m, cost: 0 })
        return
      }
      await removeLedgerEntries([id])
    },
    [data.abonoMonths, saveAbonoMonth, removeLedgerEntries],
  )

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
    ledger: money.ledger,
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
    money,
    savePurchase,
    removePurchase,
    saveMembers,
    registerPayments,
    registerTransfer,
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
