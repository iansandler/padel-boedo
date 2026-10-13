import { useMemo, useState, type FormEvent } from 'react'
import { useAuth } from '../context/AuthContext'
import { ME_KEY, useData } from '../context/DataContext'
import { addDays, monthAR, todayAR } from '../lib/dates'
import { money, monthName } from '../lib/format'
import { nextNight } from '../lib/night'
import { AVAILABILITY, availabilityOf, windowNights } from '../lib/priority'
import type { PadelEvent, Signup } from '../lib/types'
import { setThemePref, useThemePref, type ThemePref } from '../lib/theme'
import { useAction } from '../lib/useAction'
import {
  Avatar,
  Button,
  Card,
  Field,
  ListRow,
  Notice,
  Option,
  Options,
  PageHeader,
  Section,
  Segmented,
  Sheet,
} from '../ui'
import { IS_DEMO, resetDemo } from '../store/local'
import { useFocusOnOpen } from './perfil/useFocusOnOpen'
import { defaultMonth, monthStatus, signedMoney, usePlataModel, type MonthStatus } from './plata/model'
import '../styles/perfil.css'

// índice = Date.getDay() (0 = domingo)
const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0]
const CUPOS_OPTIONS = [
  { value: '4', label: '4' },
  { value: '8', label: '8' },
] as const

const THEME_OPTIONS: { value: ThemePref; label: string }[] = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
  { value: 'system', label: 'Automático' },
]

type Cupos = (typeof CUPOS_OPTIONS)[number]['value']

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// lo mismo que dice "Tu cuenta" en Plata, en una línea
function AccountTrailing({ status, balance }: { status: MonthStatus; balance: number }) {
  if (status.kind === 'due')
    return (
      <span className="num">
        {status.caption} <span className="t-strong">{money(status.amount)}</span>
      </span>
    )
  if (status.kind === 'paid') return <span>Al día</span>
  if (status.kind === 'unset') return <span>Sin monto</span>
  const v = Math.round(balance)
  if (v === 0) return <span>Al día</span>
  return <span className={`num t-strong ${v > 0 ? 't-positive' : 't-negative'}`}>{signedMoney(v)}</span>
}

export function PerfilPage() {
  const data = useData()
  const auth = useAuth()
  const { group, players, events, signups, myPlayerId } = data

  const [editingName, setEditingName] = useState(false)
  const [editingAbono, setEditingAbono] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const theme = useThemePref()

  const me = players.find((p) => p.id === myPlayerId)
  const month = monthAR()
  const today = todayAR()

  // mi prioridad para la próxima fecha: jugaste/afuera salen del mismo cálculo
  // que el puntaje (últimas fechas), así los números cierran
  const mine = useMemo(() => {
    if (!myPlayerId) return { played: 0, out: 0, score: 0 }
    const byEvent = new Map<string, Signup[]>()
    for (const s of signups) {
      const list = byEvent.get(s.eventId)
      if (list) list.push(s)
      else byEvent.set(s.eventId, [s])
    }
    // la próxima fecha (o una fecha futura si no hay ninguna)
    const target: PadelEvent = nextNight(events, today) ?? {
      id: 'perfil-proxima',
      date: addDays(today, 1),
      kind: 'abono',
      cupos: group?.abonoCupos ?? 4,
      status: 'abierta',
      preassigned: [],
      pairs: [],
      createdAt: '',
    }
    const history = events.map((e) => ({ event: e, signups: byEvent.get(e.id) ?? [] }))
    const av = availabilityOf(myPlayerId, windowNights(target, history))
    return { played: av.played, out: av.out, score: av.score }
  }, [myPlayerId, signups, events, today, group?.abonoCupos])

  // mi cuenta, igual que "Tu cuenta" en Plata: el mes del próximo jueves
  const plataMonth = defaultMonth(events, today)
  const plata = usePlataModel(plataMonth)
  const account = myPlayerId ? monthStatus(plata, myPlayerId) : null

  const abonoLabel =
    group?.abonoWeekday != null ? `${WEEKDAYS[group.abonoWeekday]} · ${group.abonoCupos} lugares` : 'Sin abono'
  const activePlayers = players.filter((p) => p.active).length

  return (
    <main className="page">
      <PageHeader title="Perfil" />
      {IS_DEMO && (
        <Notice info>
          <div className="row spread">
            <span>Versión de prueba: nada se guarda en serio.</span>
            <Button
              variant="tertiary"
              size="sm"
              onClick={() => {
                resetDemo()
                window.location.assign('/')
              }}
            >
              Reiniciar
            </Button>
          </div>
        </Notice>
      )}

      {/* quién soy: una fila, como Ajustes de iOS */}
      <Card flush>
        <div className="list perfil-me">
          <ListRow
            leading={<Avatar id={me?.id ?? 'yo'} name={me?.name ?? '?'} size={44} me />}
            title={<span className="t-strong">{me?.name ?? 'Sin jugador'}</span>}
            subtitle={me?.email ?? undefined}
            trailing={
              me && (
                <Button variant="subtle" size="sm" aria-label="Editar nombre" onClick={() => setEditingName(true)}>
                  Editar
                </Button>
              )
            }
          />
        </div>
      </Card>

      {/* una fila con su porqué, como "Tu cuenta" en Plata */}
      <Section title="Prioridad">
        <Card flush>
          <div className="list">
            <ListRow
              title="Tu puntaje"
              subtitle={`Jugaste ${mine.played} · quedaste afuera ${mine.out}`}
              trailing={<span className="num t-strong">{mine.score < 0 ? `−${-mine.score}` : mine.score}</span>}
              to="/reglas"
              chevron
            />
          </div>
        </Card>
        <p className="t-footnote perfil-foot">
          Cuenta las últimas {AVAILABILITY.ventana} fechas. Quedar afuera suma más que jugar.
        </p>
      </Section>

      {account && myPlayerId && (
        <Section title="Plata">
          <Card flush>
            <div className="list">
              <ListRow
                title="Tu cuenta"
                subtitle={plataMonth !== month ? cap(monthName(plataMonth)) : undefined}
                trailing={<AccountTrailing status={account} balance={plata.balance(myPlayerId)} />}
                to="/plata"
                chevron
              />
            </div>
          </Card>
        </Section>
      )}

      <Section title="El abono">
        <Card flush>
          <div className="list">
            {group && <ListRow title="Día" trailing={abonoLabel} onClick={() => setEditingAbono(true)} chevron />}
            <ListRow
              title="Jugadores"
              trailing={<span className="num">{activePlayers}</span>}
              to="/perfil/jugadores"
              chevron
            />
          </div>
        </Card>
      </Section>

      <Section title="Apariencia">
        <Segmented label="Apariencia" options={THEME_OPTIONS} value={theme} onChange={setThemePref} />
      </Section>

      <Section title="Cómo funciona">
        <Card flush>
          <div className="list">
            <ListRow title="Reglas" to="/reglas" chevron />
            <ListRow title="Guía rápida" to="/guia" chevron />
            <ListRow title="Privacidad" to="/privacidad" chevron />
          </div>
        </Card>
      </Section>

      {!auth.isLocal && (
        <Card flush>
          <div className="list perfil-leave">
            <ListRow title={<span className="t-negative">Salir de este dispositivo</span>} onClick={() => setLeaving(true)} />
          </div>
        </Card>
      )}

      <p className="t-footnote t-center">Pádel Boedo</p>

      {editingName && me && (
        <RenameSheet
          initial={me.name}
          taken={players.filter((p) => p.id !== me.id).map((p) => p.name)}
          onClose={() => setEditingName(false)}
          onSave={(name) => data.renamePlayer(me.id, name)}
        />
      )}
      {editingAbono && group && (
        <AbonoSheet
          weekday={group.abonoWeekday}
          cupos={group.abonoCupos}
          onClose={() => setEditingAbono(false)}
          onSave={(weekday, cupos) => data.configureAbono(weekday, cupos)}
        />
      )}
      {leaving && <LeaveSheet onClose={() => setLeaving(false)} onLeave={auth.deleteAccount} />}
    </main>
  )
}

// ---------- editar mi nombre ----------

function RenameSheet({
  initial,
  taken,
  onClose,
  onSave,
}: {
  initial: string
  taken: string[]
  onClose: () => void
  onSave: (name: string) => Promise<void>
}) {
  const { run, busy } = useAction()
  const [name, setName] = useState(initial)
  const inputRef = useFocusOnOpen<HTMLInputElement>(true)
  const clean = name.trim()
  const changed = clean.length > 0 && clean !== initial
  const duplicate = changed && taken.some((t) => t.trim().toLowerCase() === clean.toLowerCase())

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!changed || duplicate) return
    const ok = await run(async () => {
      await onSave(clean)
      return true
    }, 'Nombre guardado')
    if (ok) onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Tu nombre"
      footer={
        <Button type="submit" form="perfil-rename" variant="primary" block loading={busy} disabled={!changed || duplicate}>
          Guardar
        </Button>
      }
    >
      <form id="perfil-rename" className="stack" onSubmit={submit}>
        <Field label="Nombre">
          <input
            ref={inputRef}
            className="input"
            value={name}
            maxLength={40}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        {duplicate && <Notice>Ya hay un jugador con ese nombre.</Notice>}
      </form>
    </Sheet>
  )
}

// ---------- día y lugares del abono ----------

function AbonoSheet({
  weekday,
  cupos,
  onClose,
  onSave,
}: {
  weekday: number | null
  cupos: number
  onClose: () => void
  onSave: (weekday: number | null, cupos: number) => Promise<void>
}) {
  const { run, busy } = useAction()
  const [day, setDay] = useState<number | null>(weekday)
  const [places, setPlaces] = useState<Cupos>(cupos === 8 ? '8' : '4')
  const changed = day !== weekday || (day !== null && Number(places) !== cupos)

  const save = async () => {
    const ok = await run(async () => {
      await onSave(day, day === null ? cupos : Number(places))
      return true
    }, 'Abono guardado')
    if (ok) onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="El abono"
      footer={
        <Button variant="primary" block loading={busy} disabled={!changed} onClick={save}>
          Guardar
        </Button>
      }
    >
      <div className="stack stack--sm">
        <span className="field__label">Día</span>
        {/* lista agrupada, como Ajustes de iOS: el elegido lleva ✓ */}
        <Options>
          {WEEKDAY_ORDER.map((d) => (
            <Option key={d} title={WEEKDAYS[d]} selected={day === d} onClick={() => setDay(d)} />
          ))}
          <Option title="Sin abono" selected={day === null} onClick={() => setDay(null)} />
        </Options>
      </div>

      {day !== null && (
        <div className="stack stack--sm">
          <span className="field__label">Lugares</span>
          <Segmented label="Lugares" options={[...CUPOS_OPTIONS]} value={places} onChange={setPlaces} />
        </div>
      )}

      <p className="t-footnote">El costo y los abonados se cargan en Plata.</p>
    </Sheet>
  )
}

// ---------- salir de este dispositivo ----------

function LeaveSheet({ onClose, onLeave }: { onClose: () => void; onLeave: () => Promise<void> }) {
  const { run, busy } = useAction()

  const leave = () =>
    run(async () => {
      // olvidar quién sos en este dispositivo (si falla, se restaura)
      let remembered: string | null = null
      try {
        remembered = localStorage.getItem(ME_KEY)
        localStorage.removeItem(ME_KEY)
      } catch {
        // storage bloqueado: no hay nada que olvidar
      }
      try {
        await onLeave()
      } catch (e) {
        try {
          if (remembered !== null) localStorage.setItem(ME_KEY, remembered)
        } catch {
          // sin storage: el auto-relink es un extra
        }
        throw e
      }
    })

  return (
    <Sheet
      open
      onClose={onClose}
      title="Salir de este dispositivo"
      footer={
        <Button variant="danger" block loading={busy} onClick={() => void leave()}>
          Salir
        </Button>
      }
    >
      <p className="t-subhead">Tu jugador y la historia quedan. Podés volver a entrar con tu email.</p>
    </Sheet>
  )
}
