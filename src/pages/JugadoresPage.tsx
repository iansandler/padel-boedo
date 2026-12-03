import { Share2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../context/DataContext'
import { findByName } from '../lib/names'
import { APP_URL, shareText } from '../lib/share'
import { useAction } from '../lib/useAction'
import type { Player } from '../lib/types'
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  Field,
  IconButton,
  ListRow,
  Notice,
  PageHeader,
  Pill,
  Sheet,
  Switch,
  useToast,
} from '../ui'
import { PhotoPicker } from './perfil/PhotoPicker'
import { useFocusOnOpen } from './perfil/useFocusOnOpen'
import '../styles/perfil.css'

// Jugadores del grupo (abonados e invitados). Desactivar no borra nada: el
// jugador deja de aparecer para armar partidos y su historia queda.
// Cualquiera puede cargarle la foto a cualquiera: así el organizador sube las
// de WhatsApp de todos de una vez.

// "Ya hay alguien con ese nombre" usa la misma regla que addPlayer (sin tildes
// ni mayúsculas, ver lib/names.ts): si no, la pantalla dice una cosa y el
// guardado hace otra ("Martin agregado" sin crear a nadie).

export function JugadoresPage() {
  const { players, myPlayerId, addPlayer } = useData()
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const { show } = useToast()

  const sorted = useMemo(
    () =>
      [...players].sort(
        (a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }),
      ),
    [players],
  )
  const activeCount = players.filter((p) => p.active).length
  // activos que todavía no entraron a la app (sin email): arriba, el total y el link
  const sinCuenta = players.filter((p) => p.active && !p.email).length
  const editing = players.find((p) => p.id === editingId) ?? null

  // el link va al grupo de WhatsApp: cada uno entra y elige su nombre
  const invite = async () => {
    const r = await shareText(`Entrá a la app del pádel y elegí tu nombre: ${APP_URL}`)
    if (r === 'copied') show('Copiado para pegar en WhatsApp')
  }

  return (
    <main className="page">
      <PageHeader
        back="/perfil"
        title="Jugadores"
        subtitle={
          players.length > 0
            ? `${activeCount} ${activeCount === 1 ? 'activo' : 'activos'}` +
              (sinCuenta > 0 ? ` · ${sinCuenta} sin entrar a la app` : '')
            : undefined
        }
        actions={
          sinCuenta > 0 && <IconButton icon={Share2} label="Mandar el link de la app" onClick={() => void invite()} />
        }
      />

      {sorted.length === 0 ? (
        <EmptyState title="Todavía no hay jugadores" />
      ) : (
        <Card flush>
          <div className="list">
            {sorted.map((p) => (
              <ListRow
                key={p.id}
                avatar
                me={p.id === myPlayerId}
                leading={<Avatar id={p.id} name={p.name} me={p.id === myPlayerId} />}
                title={p.name}
                subtitle={p.email ?? (p.active ? 'Todavía no entró' : undefined)}
                trailing={!p.active ? <Pill>Inactivo</Pill> : undefined}
                chevron
                onClick={() => setEditingId(p.id)}
              />
            ))}
          </div>
        </Card>
      )}

      {/* una vez al año: al pie, sin competir con la lista */}
      <Button block onClick={() => setAdding(true)}>
        Agregar jugador
      </Button>

      <AddPlayerSheet
        open={adding}
        onClose={() => setAdding(false)}
        players={players}
        onAdd={addPlayer}
      />
      {editing && <EditPlayerSheet key={editing.id} player={editing} players={players} onClose={() => setEditingId(null)} />}
    </main>
  )
}

function AddPlayerSheet({
  open,
  onClose,
  players,
  onAdd,
}: {
  open: boolean
  onClose: () => void
  players: Player[]
  /** crea al jugador, o devuelve (y reactiva) al que ya tiene ese nombre */
  onAdd: (name: string) => Promise<string>
}) {
  const { run, busy } = useAction()
  const { show } = useToast()
  const [name, setName] = useState('')
  const inputRef = useFocusOnOpen<HTMLInputElement>(open)
  const clean = name.trim()
  // el que ya tiene ese nombre: activo = no hay nada que agregar; inactivo = vuelve
  const existing = clean ? findByName(players, clean) : undefined
  const duplicate = existing?.active === true

  const close = () => {
    setName('')
    onClose()
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!clean || duplicate) return
    const id = await run(() => onAdd(clean))
    if (id === undefined) return
    // se dice lo que pasó de verdad: "agregado" solo si antes no existía
    const was = players.find((p) => p.id === id)
    show(!was ? `${clean} agregado` : was.active ? `${was.name} ya estaba en la lista` : `${was.name} vuelve a estar activo`)
    close()
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Agregar jugador"
      footer={
        <Button type="submit" form="perfil-add-player" variant="primary" block loading={busy} disabled={!clean || duplicate}>
          {existing && !existing.active ? 'Reactivar' : 'Agregar'}
        </Button>
      }
    >
      <form id="perfil-add-player" className="stack" onSubmit={submit}>
        <Field label="Nombre">
          <input
            ref={inputRef}
            className="input"
            placeholder="Ej: Lucas"
            value={name}
            maxLength={40}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        {existing &&
          (existing.active ? (
            <Notice>Ya está en la lista: {existing.name}.</Notice>
          ) : (
            <Notice info>{existing.name} está inactivo. Si lo reactivás, vuelve con toda su historia.</Notice>
          ))}
      </form>
    </Sheet>
  )
}

function EditPlayerSheet({ player, players, onClose }: { player: Player; players: Player[]; onClose: () => void }) {
  const { renamePlayer, setPlayerActive, myPlayerId } = useData()
  const navigate = useNavigate()
  const save = useAction()
  const toggle = useAction()
  const [name, setName] = useState(player.name)
  // un guardado a la vez: cada uno parte de la copia del jugador que tiene esta
  // pantalla, y con la foto subiendo un nombre o un "Activo" guardado en el
  // medio se perdería al terminar
  const [photoBusy, setPhotoBusy] = useState(false)
  const clean = name.trim()
  const changed = clean.length > 0 && clean !== player.name
  // otro con ese nombre (sin tildes ni mayúsculas); corregirle la tilde al propio sí se puede
  const homonym = changed ? findByName(players, clean, player.id) : undefined
  const duplicate = homonym !== undefined

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!changed || duplicate || photoBusy || toggle.busy) return
    const ok = await save.run(async () => {
      await renamePlayer(player.id, clean)
      return true
    }, 'Nombre guardado')
    if (ok) onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={player.name}
      footer={
        <Button
          type="submit"
          form="perfil-edit-player"
          variant="primary"
          block
          loading={save.busy}
          disabled={!changed || duplicate || photoBusy || toggle.busy}
        >
          Guardar
        </Button>
      }
    >
      <PhotoPicker
        player={player}
        me={player.id === myPlayerId}
        hint="En WhatsApp: abrí el contacto, tocá la foto y guardala; después elegila acá."
        disabled={save.busy || toggle.busy}
        onBusyChange={setPhotoBusy}
      />

      <form id="perfil-edit-player" className="stack" onSubmit={submit}>
        <Field label="Nombre">
          <input
            className="input"
            value={name}
            maxLength={40}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        {homonym && (
          <Notice>
            {homonym.active
              ? `Ya hay un jugador con ese nombre: ${homonym.name}.`
              : `Ya hay un jugador con ese nombre: ${homonym.name}, que está inactivo.`}
          </Notice>
        )}
      </form>

      <div className="stack stack--sm">
        {/* el Switch del kit no tiene "disabled": el fieldset lo apaga mientras se guarda otra cosa */}
        <fieldset className="perfil-fieldset" disabled={photoBusy || save.busy}>
          <Switch
            checked={player.active}
            onChange={(v) => {
              if (photoBusy || save.busy) return
              void toggle.run(
                () => setPlayerActive(player.id, v),
                v ? `${player.name} está activo` : `${player.name} quedó inactivo`,
              )
            }}
          >
            Activo
          </Switch>
        </fieldset>
        <p className="t-footnote">Inactivo: no aparece para armar partidos. Su historia queda.</p>
      </div>

      <Button variant="ghost" block onClick={() => navigate(`/jugador/${player.id}`)}>
        Ver perfil
      </Button>
    </Sheet>
  )
}
