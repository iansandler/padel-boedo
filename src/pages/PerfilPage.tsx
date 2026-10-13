import { CalendarDays, LogOut, Pencil, ScrollText, ShieldCheck, Sparkles, Users, Wallet } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { useAuth } from '../context/AuthContext'
import { ME_KEY, useData } from '../context/DataContext'
import { addDays, monthAR, todayAR } from '../lib/dates'
import { fmtMonth, money } from '../lib/format'
import { balances } from '../lib/money'
import { nextNight } from '../lib/night'
import { availabilityOf, windowNights } from '../lib/priority'
import { effectiveDate, monthOf, type PadelEvent, type Signup } from '../lib/types'
import { useAction } from '../lib/useAction'
import { Avatar, Button, Card, Field, ListRow, Notice, Option, PageHeader, Section, Segmented, Sheet, Stat } from '../ui'
import { IS_DEMO, resetDemo } from '../store/local'
import { RowIcon } from './perfil/RowIcon'
import { useFocusOnOpen } from './perfil/useFocusOnOpen'
import { defaultMonth } from './plata/model'
import '../styles/perfil.css'

// índice = Date.getDay() (0 = domingo)
const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0]
const CUPOS_OPTIONS = [
  { value: '4', label: '4' },
  { value: '8', label: '8' },
] as const

// de quién sos y de tu email

type Cupos = (typeof CUPOS_OPTIONS)[number]['value']

export function PerfilPage() {
  const data = useData()
  const auth = useAuth()
  const { group, players, events, signups, ledger, myPlayerId } = data

  const [editingName, setEditingName] = useState(false)
  const [editingAbono, setEditingAbono] = useState(false)
  const [leaving, setLeaving] = useState(false)

  const me = players.find((p) => p.id === myPlayerId)
  const month = monthAR()
  const today = todayAR()

  const mine = useMemo(() => {
    if (!myPlayerId) return { played: 0, out: 0, score: 0 }
    const byEvent = new Map<string, Signup[]>()
    for (const s of signups) {
      const list = byEvent.get(s.eventId)
      if (list) list.push(s)
      else byEvent.set(s.eventId, [s])
    }
    let played = 0
    let out = 0
    for (const e of events) {
      if (e.status !== 'jugada' || monthOf(effectiveDate(e)) !== month) continue
      const s = byEvent.get(e.id)?.find((x) => x.playerId === myPlayerId)
      if (s?.status === 'jugo') played++
      else if (s?.status === 'anotado' || s?.status === 'cedio') out++
    }
    // puntaje para la próxima fecha (o una fecha futura si no hay ninguna)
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
    const score = availabilityOf(myPlayerId, windowNights(target, history)).score
    return { played, out, score }
  }, [myPlayerId, signups, events, month, today, group?.abonoCupos])

  // mismo saldo que muestra Plata: acumulado hasta el mes del próximo jueves
  const balance = useMemo(() => {
    if (!myPlayerId) return 0
    return Math.round(balances(ledger, defaultMonth(events, today))[myPlayerId] ?? 0)
  }, [ledger, events, today, myPlayerId])
  const balanceLabel = balance > 0 ? 'A favor' : balance < 0 ? 'Debés' : 'Al día'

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

      <Card hero className="perfil-hero">
        <Avatar id={me?.id ?? 'yo'} name={me?.name ?? '?'} size={56} me />
        <div className="perfil-hero__text">
          <div className="t-title-2 truncate">{me?.name ?? 'Sin jugador'}</div>
          {me?.email && <div className="t-footnote truncate">{me.email}</div>}
        </div>
        {me && (
          <Button variant="tertiary" size="sm" icon={Pencil} onClick={() => setEditingName(true)}>
            Editar nombre
          </Button>
        )}
      </Card>

      <Section title="Tu mes" action={<span className="t-footnote">{fmtMonth(month)}</span>}>
        <Card flush>
          <div className="stat-row perfil-stats">
            <Stat value={mine.played} label="Jugaste" />
            <Stat value={mine.out} label="Afuera" />
            <Stat value={mine.score < 0 ? `−${-mine.score}` : mine.score} label="Puntaje" />
          </div>
          <div className="list perfil-divided">
            <ListRow
              leading={<RowIcon icon={Wallet} tone="accent" />}
              title="Saldo"
              subtitle={balanceLabel}
              trailing={
                balance !== 0 && (
                  <span className={`num t-strong ${balance > 0 ? 't-positive' : 't-negative'}`}>
                    {money(Math.abs(balance))}
                  </span>
                )
              }
              to="/plata"
              chevron
            />
          </div>
        </Card>
      </Section>

      <Section title="El abono">
        <Card flush>
          <div className="list perfil-list">
            {group && (
              <ListRow
                leading={<RowIcon icon={CalendarDays} />}
                title="Día"
                trailing={abonoLabel}
                onClick={() => setEditingAbono(true)}
                chevron
              />
            )}
            <ListRow
              leading={<RowIcon icon={Users} />}
              title="Jugadores"
              trailing={<span className="num">{activePlayers}</span>}
              to="/perfil/jugadores"
              chevron
            />
          </div>
        </Card>
      </Section>

      <Section title="Cómo funciona">
        <Card flush>
          <div className="list perfil-list">
            <ListRow leading={<RowIcon icon={ScrollText} />} title="Reglas" to="/reglas" chevron />
            <ListRow leading={<RowIcon icon={Sparkles} />} title="Guía rápida" to="/guia" chevron />
            <ListRow leading={<RowIcon icon={ShieldCheck} />} title="Privacidad" to="/privacidad" chevron />
          </div>
        </Card>
      </Section>

      {!auth.isLocal && (
        <Section title="Cuenta">
          <Card flush>
            <div className="list perfil-list">
              <ListRow
                leading={<RowIcon icon={LogOut} tone="danger" />}
                title={<span className="t-negative">Salir de este dispositivo</span>}
                onClick={() => setLeaving(true)}
              />
            </div>
          </Card>
        </Section>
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
        <div className="perfil-days">
          {WEEKDAY_ORDER.map((d) => (
            <Option key={d} title={WEEKDAYS[d]} selected={day === d} onClick={() => setDay(d)} />
          ))}
          <Option title="Sin abono" selected={day === null} onClick={() => setDay(null)} />
        </div>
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
