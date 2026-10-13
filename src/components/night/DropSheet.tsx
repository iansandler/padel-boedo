import { DoorOpen, HandHeart, X } from 'lucide-react'
import { useData } from '../../context/DataContext'
import { dropAction } from '../../lib/priority'
import { useAction } from '../../lib/useAction'
import { Option, Sheet, useToast } from '../../ui'
import type { NightInfo } from './useNight'

// "Me bajo": las opciones dependen de dónde estás. Ceder el lugar cuenta como
// quedar afuera (suma prioridad); bajarse antes con reemplazo no resta.

export function DropSheet({ night, open, onClose }: { night: NightInfo; open: boolean; onClose: () => void }) {
  const data = useData()
  const { show } = useToast()
  const { run, busy } = useAction()
  const { run: runUndo } = useAction()
  const me = data.myPlayerId
  if (!me) return null

  const action = dropAction(night.lineup, me, night.day, night.today)

  const drop = (mode: 'baja' | 'cedio' | 'salir', message: string) =>
    run(async () => {
      const prev = await data.signDown(night.event.id, me, mode)
      onClose()
      show(
        message,
        prev
          ? { action: { label: 'Deshacer', onClick: () => void runUndo(() => data.restoreSignup(prev), 'Listo, como antes') } }
          : {},
      )
    })

  return (
    <Sheet open={open} onClose={onClose} title="¿Te bajás?">
      <div className="stack">
        {action.kind === 'salir-espera' && (
          <Option
            icon={DoorOpen}
            title="Salir de la espera"
            subtitle="No resta prioridad"
            disabled={busy}
            onClick={() => drop('salir', 'Saliste de la espera')}
          />
        )}
        {action.kind === 'baja-o-ceder' && (
          <>
            <Option
              icon={HandHeart}
              title={`Le dejo mi lugar a ${night.names[action.firstWaiting] ?? '?'}`}
              subtitle="Cuenta como quedar afuera: suma prioridad"
              disabled={busy}
              onClick={() => drop('cedio', `Le dejaste tu lugar a ${night.names[action.firstWaiting] ?? '?'}`)}
            />
            <Option
              icon={X}
              title="No puedo ir"
              subtitle={action.sameDay ? 'Hoy resta prioridad' : `No resta: entra ${night.names[action.firstWaiting] ?? '?'}`}
              disabled={busy}
              onClick={() => drop('baja', 'Te bajaste')}
            />
          </>
        )}
        {action.kind === 'baja' && (
          <Option
            icon={X}
            title="No puedo ir"
            subtitle={action.sameDay ? 'Hoy resta prioridad' : 'Si nadie toma tu lugar, resta prioridad'}
            danger
            disabled={busy}
            onClick={() => drop('baja', 'Te bajaste')}
          />
        )}
      </div>
    </Sheet>
  )
}
