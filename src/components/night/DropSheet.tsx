import { useEffect, useRef, useState } from 'react'
import { useData } from '../../context/DataContext'
import { joinNames } from '../../lib/format'
import { isFreshSignup, leaveNote } from '../../lib/night'
import { AVAILABILITY, dropAction } from '../../lib/priority'
import { dropMessage, shareText } from '../../lib/share'
import type { Signup } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { Button, Option, Options, Sheet, useToast } from '../../ui'
import '../../styles/night-sheets.css'
import type { NightInfo } from './useNight'

// "Me bajo": las opciones dependen de dónde estás. Ceder el lugar ("puedo ir,
// pero que juegue otro") cuenta como quedar afuera: suma; bajarse antes con
// reemplazo no cambia nada; el mismo día, resta. El título dice qué elegís y
// el subtítulo, cuánto te cambia la prioridad. Recién anotado (un toque por
// error), "No puedo ir" no cuenta: la inscripción se borra.
// Después de bajarse el panel no se cierra: el que entra no abre la app, así
// que avisar al grupo (un toque) es lo que evita que jueguen 3.

type Done = { prev: Signup; ceded: boolean; sameDay: boolean; before: string[] }

export function DropSheet({ night, open, onClose }: { night: NightInfo; open: boolean; onClose: () => void }) {
  const data = useData()
  const { show } = useToast()
  const { run, busy } = useAction()
  const { run: runUndo, busy: undoing } = useAction()
  const [done, setDone] = useState<Done | null>(null)
  // si el panel se desmontó mientras guardaba (volver atrás), el aviso va por toast
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const me = data.myPlayerId
  if (!me) return null

  // mientras se baja no se cierra: el paso "Listo" (avisar, deshacer) es la confirmación
  const close = () => {
    if (busy) return
    setDone(null)
    onClose()
  }
  const name = (id: string) => night.names[id] ?? '?'

  // ---------- listo: quién entra y avisar ----------
  if (done) {
    // la lista ya viene recalculada (el panel se vuelve a dibujar después de guardar)
    const cupo = night.lineup.cupo
    const entran = cupo.filter((id) => !done.before.includes(id))
    const entra = entran.length > 0 ? joinNames(entran.map(name)) : undefined
    const free = night.event.cupos - cupo.length
    // el lunes que abre la lista nada es firme hasta las 24 (manda el puntaje)
    const provisional = night.openingMonday
    const line = entra
      ? `${provisional ? 'Por ahora e' : 'E'}ntra${entran.length > 1 ? 'n' : ''} ${entra}`
      : `Queda${free === 1 ? '' : 'n'} ${free} lugar${free === 1 ? '' : 'es'} libre${free === 1 ? '' : 's'}`
    const message = () =>
      dropMessage({
        day: night.day,
        slotDate: night.event.date,
        sameDay: done.sameDay,
        ceded: done.ceded,
        entra,
        provisional,
        free,
        juegan: cupo.map(name),
      })
    return (
      <Sheet
        open={open}
        onClose={close}
        title="Listo"
        footer={
          <>
            <Button
              variant="primary"
              size="lg"
              block
              onClick={async () => {
                const r = await shareText(message())
                if (r === 'copied') show('Copiado para pegar en WhatsApp')
              }}
            >
              Avisar al grupo
            </Button>
            <div className="night-sheet-actions">
              <Button
                loading={undoing}
                onClick={() =>
                  runUndo(async () => {
                    await data.restoreSignup(done.prev)
                    close()
                  }, 'Listo, como antes')
                }
              >
                Deshacer
              </Button>
              <Button variant="subtle" onClick={close}>
                Listo
              </Button>
            </div>
          </>
        }
      >
        <div>{line}</div>
      </Sheet>
    )
  }

  // ---------- opciones ----------
  const action = dropAction(night.lineup, me, night.day, night.today)
  const lateDrop = `Bajarte el mismo día te resta ${-AVAILABILITY.bajaTarde} de prioridad`
  // me anoté hace minutos: bajarme es deshacer (lo decide signDown; acá solo se avisa)
  const mine = night.eventSignups.find((s) => s.playerId === me)
  const fresh = mine !== undefined && isFreshSignup(mine, Date.now())
  const freshDrop = 'Te anotaste recién: no te cambia nada'

  // no puedo ir / le dejo mi lugar: pasa al paso "Listo" (con avisar y deshacer)
  const drop = (mode: 'baja' | 'cedio', sameDay: boolean) => {
    const before = night.lineup.cupo
    return run(async () => {
      const prev = await data.signDown(night.event.id, me, mode)
      if (!prev) return onClose()
      if (mounted.current) return setDone({ prev, ceded: mode === 'cedio', sameDay, before })
      show(mode === 'cedio' ? 'Le dejaste tu lugar' : 'Te bajaste', {
        action: { label: 'Deshacer', onClick: () => void runUndo(() => data.restoreSignup(prev), 'Listo, como antes') },
      })
    })
  }

  // salir de la espera: no cambia la lista de nadie, alcanza con el aviso.
  // Si se anotó el lunes, cuenta como quedar afuera (ver leaveWaitlist).
  const leave = () =>
    run(async () => {
      const prev = await data.signDown(night.event.id, me, 'espera')
      onClose()
      show(
        'Saliste de la espera',
        prev
          ? { action: { label: 'Deshacer', onClick: () => void runUndo(() => data.restoreSignup(prev), 'Listo, como antes') } }
          : {},
      )
    })

  return (
    <Sheet open={open} onClose={close} title="¿Te bajás?">
      <Options>
        {action.kind === 'salir-espera' && (
          <Option
            title="Salir de la espera"
            subtitle={leaveNote(mine, night.event, 'te')}
            disabled={busy}
            onClick={leave}
          />
        )}
        {action.kind === 'baja-o-ceder' && (
          <>
            <Option
              title={`Puedo ir, pero que juegue ${name(action.firstWaiting)}`}
              subtitle={`Te suma ${AVAILABILITY.afuera} de prioridad, como quedar afuera`}
              disabled={busy}
              onClick={() => drop('cedio', action.sameDay)}
            />
            <Option
              title="No puedo ir"
              subtitle={
                fresh ? freshDrop : action.sameDay ? lateDrop : `Entra ${name(action.firstWaiting)} · no te suma ni te resta`
              }
              disabled={busy}
              onClick={() => drop('baja', action.sameDay)}
            />
          </>
        )}
        {action.kind === 'baja' && (
          <Option
            title="No puedo ir"
            subtitle={
              fresh
                ? freshDrop
                : action.sameDay
                  ? lateDrop
                  : `Si nadie toma tu lugar, te resta ${-AVAILABILITY.bajaTarde} de prioridad`
            }
            danger={!fresh}
            disabled={busy}
            onClick={() => drop('baja', action.sameDay)}
          />
        )}
      </Options>
    </Sheet>
  )
}
