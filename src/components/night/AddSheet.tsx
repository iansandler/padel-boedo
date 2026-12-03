import { useRef, useState } from 'react'
import { useData } from '../../context/DataContext'
import { membersFor } from '../../lib/priority'
import { monthOf, type Signup } from '../../lib/types'
import { errorMessage } from '../../lib/useAction'
import { Button, Chip, Sheet, useToast } from '../../ui'
import '../../styles/night-sheets.css'
import { NewPlayerChip } from './MarksSheet'
import { nightLineup, type NightInfo } from './useNight'

// "Agregar": anotar a otro en la lista (un invitado que no tiene la app, o un
// amigo que no la abre). Un toque por persona y el panel queda abierto, así
// uno anota a varios de corrido. Se deshace tocando de nuevo el nombre
// marcado (el aviso no lleva "Deshacer": con el panel abierto, lo que está
// fuera de él no se puede tocar). No pide permiso a nadie: "todo cualquiera".

export function AddSheet({ night, open, onClose }: { night: NightInfo; open: boolean; onClose: () => void }) {
  const data = useData()
  const { show } = useToast()
  const { event } = night
  // los que anoté en este panel, con la inscripción que tenían antes (una baja, p. ej.) para deshacer tal cual
  const [added, setAdded] = useState<Record<string, { name: string; prev?: Signup }>>({})
  const addedIds = Object.keys(added)
  // Los toques se guardan de a uno y en orden: tocar tres nombres seguidos
  // anota a los tres (con un solo vuelo a la vez, el segundo toque se perdía).
  const [busyIds, setBusyIds] = useState<string[]>([])
  const queue = useRef<Promise<void>>(Promise.resolve())
  const enqueue = (pid: string, job: () => Promise<void>) => {
    setBusyIds((ids) => [...ids, pid])
    queue.current = queue.current
      .then(job)
      .catch((e) => show(errorMessage(e), { tone: 'error' }))
      .finally(() => setBusyIds((ids) => ids.filter((id) => id !== pid)))
  }

  // los abonados primero: los invitados viejos se acumulan
  const members = membersFor(monthOf(event.date), data.abonoMonths)
  const rest = data.players
    .filter((p) => p.active && !night.candidates.includes(p.id) && !(p.id in added))
    .sort((a, b) => Number(members.includes(b.id)) - Number(members.includes(a.id)) || a.name.localeCompare(b.name))
  const full = night.lineup.cupo.length >= event.cupos
  // Una noche que ya pasó, con los lugares completos: no se suma a nadie más.
  // Un abonado agregado ahora entra por prioridad y manda a la espera a un
  // invitado que sí jugó (y al cerrar se le cobraría la noche al que no fue).
  // Si jugó otro, se dice al cargar el resultado, que pregunta por el reemplazado.
  // (cuentan también los que se están guardando: tres toques seguidos no pasan de los lugares)
  const saving = busyIds.filter((id) => !night.candidates.includes(id)).length
  const closedList = night.phase === 'por_cargar' && night.lineup.cupo.length + saving >= event.cupos

  const undo = (pid: string, prev: Signup | undefined) =>
    enqueue(pid, async () => {
      if (prev) await data.restoreSignup(prev)
      else await data.signDown(event.id, pid, 'salir')
      setAdded((a) => Object.fromEntries(Object.entries(a).filter(([id]) => id !== pid)))
      show('Listo, como antes')
    })

  const add = (pid: string, typed: string) => {
    // "+ Nuevo" puede devolver a alguien que ya existía ("eze j" → "Eze J"): se muestra su nombre
    const name = data.players.find((p) => p.id === pid)?.name ?? typed
    const prev = night.eventSignups.find((s) => s.playerId === pid)
    // dónde queda si se anota ahora (contando a los que todavía se están
    // guardando): con la lista completa puede ir a la espera
    const coming = busyIds.filter((id) => id !== pid && !night.candidates.includes(id))
    const wait = nightLineup(event, data)
      .simulate([...coming, pid])
      .espera.indexOf(pid)
    enqueue(pid, async () => {
      // false = ya estaba anotado (desde su teléfono, o dos veces el mismo
      // "+ Nuevo"): esa inscripción no es de este panel, así que no se marca
      // ni se ofrece sacarla (tocar el nombre le borraría su lugar del lunes)
      if (!(await data.signUp(event.id, pid))) {
        show(`${name} ya estaba en la lista`)
        return
      }
      setAdded((a) => ({ ...a, [pid]: { name, prev } }))
      show(wait >= 0 ? `${name} anotado · en espera ${wait + 1}º` : `${name} anotado`)
    })
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Agregar a la lista"
      footer={
        addedIds.length > 0 && (
          <Button size="lg" block onClick={onClose}>
            Listo
          </Button>
        )
      }
    >
      <div className="stack">
        <div className="t-footnote">
          {closedList
            ? 'Los lugares están completos. Si jugó otra persona, cambiala al cargar el resultado.'
            : full
              ? 'La lista está completa: quien agregues puede quedar en espera.'
              : 'Tocá a quien quieras anotar. No hace falta que tenga la app.'}
        </div>
        <div className="chips">
          {addedIds.map((pid) => (
            <Chip key={pid} selected disabled={busyIds.includes(pid)} onClick={() => undo(pid, added[pid].prev)}>
              {added[pid].name}
            </Chip>
          ))}
          {!closedList && (
            <>
              {rest.map((p) => (
                <Chip key={p.id} disabled={busyIds.includes(p.id)} onClick={() => add(p.id, p.name)}>
                  {p.name}
                </Chip>
              ))}
              <NewPlayerChip onAdded={add} />
            </>
          )}
        </div>
        {addedIds.length > 0 && <div className="t-footnote">Tocá de nuevo un nombre marcado para sacarlo.</div>}
      </div>
    </Sheet>
  )
}
