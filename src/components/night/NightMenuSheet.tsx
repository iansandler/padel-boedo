import { useState, type ReactNode } from 'react'
import { useData } from '../../context/DataContext'
import { fmtDayShort } from '../../lib/format'
import { addDays, hourAR } from '../../lib/dates'
import { nightPrice } from '../../lib/pozo'
import { movedMessage, recoveryMessage, shareText, suspendMessage } from '../../lib/share'
import { useAction } from '../../lib/useAction'
import { Button, Field, Option, Options, Sheet, useToast } from '../../ui'
import type { NightInfo } from './useNight'

// Menú ⋯ de una fecha: lo que puede pasar cuando el jueves no es un jueves
// normal (lluvia, otra cancha, otro día) y las correcciones. Todo cualquiera.
// Lo que cambia la fecha para todos termina con "Avisar": el grupo vive en
// WhatsApp y no hay notificaciones, el mensaje ES el aviso. Compartir no
// está acá: es el ícono al lado del ⋯, en todas las fases.

export type NightMenuAction = 'result' | 'marks' | 'other-court' | 'add'

type Step = 'menu' | 'suspend' | 'move' | 'recover' | 'reopen'

export function NightMenuSheet({
  night,
  open,
  onClose,
  onPick,
  startStep = 'menu',
}: {
  night: NightInfo
  open: boolean
  onClose: () => void
  onPick: (a: NightMenuAction) => void
  /** abrir directo en un paso (la tarjeta de una noche que se cerró sola ofrece "No se jugó") */
  startStep?: 'menu' | 'suspend'
}) {
  const data = useData()
  const { show } = useToast()
  const { run, busy } = useAction()
  const [step, setStep] = useState<Step>(startStep)
  const [date, setDate] = useState('')
  const { event, phase } = night
  const hasRecovery = data.events.some((e) => e.recovers === event.id && e.status !== 'cancelada')
  const canRecover = event.kind === 'abono' && (event.turno === 'a_favor' || (event.venue && event.turno !== 'perdido')) && !hasRecovery

  // ¿esta fecha tiene (o usó) un turno pago del pozo?
  const hasTurn =
    event.kind === 'abono' && nightPrice({ ...event, status: 'jugada', venue: undefined, turno: undefined }, data.money) > 0

  const close = () => {
    setStep('menu')
    setDate('')
    onClose()
  }
  const pick = (a: NightMenuAction) => {
    close()
    onPick(a)
  }
  // el toque en "Avisar" es el gesto que necesita el selector de compartir
  const withNotice = (message: string, text: string) => ({
    message,
    opts: {
      action: {
        label: 'Avisar',
        onClick: () =>
          void shareText(text).then((r) => {
            if (r === 'copied') show('Copiado para pegar en WhatsApp')
          }),
      },
    },
  })

  const suspend = (aFavor: boolean) => {
    const text = suspendMessage({ day: night.day, aFavor })
    return run(
      async () => {
        await data.resolveNight(event, { kind: 'suspendida', aFavor })
        close()
      },
      withNotice(aFavor ? 'Suspendida · el turno no se pierde' : 'Suspendida', text),
    )
  }

  let title = fmtDayShort(night.day)
  let body: ReactNode
  if (step === 'suspend') {
    // una noche que ya pasó (cerrada por error o sola): no se jugó
    title = phase === 'jugada' || phase === 'por_cargar' ? 'No se jugó' : 'No se juega'
    // lo que importa es si el club cobra el turno… si esta fecha tenía uno pago
    body = !hasTurn ? (
      <Options>
        <Option
          title={phase === 'jugada' || phase === 'por_cargar' ? 'No se jugó' : 'No se juega'}
          subtitle="Esta fecha no tenía turno pago: no se pierde nada"
          disabled={busy}
          onClick={() => suspend(true)}
        />
      </Options>
    ) : (
      <Options>
        <Option
          title="El club no lo cobra"
          subtitle="El turno no se pierde: lo usa el próximo jueves que se juegue"
          disabled={busy}
          onClick={() => suspend(true)}
        />
        <Option
          title="El club lo cobra igual"
          subtitle="El turno se pierde: lo absorben los abonados por igual"
          danger
          disabled={busy}
          onClick={() => suspend(false)}
        />
      </Options>
    )
  } else if (step === 'move' || step === 'recover') {
    title = step === 'move' ? 'Pasar a otro día' : 'Partido extra'
    body = (
      <div className="stack">
        <Field label={step === 'move' ? 'Nuevo día' : 'Día del partido'}>
          <input
            className="input"
            type="date"
            value={date}
            min={step === 'move' ? addDays(event.date, -6) : night.today}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <div className="t-footnote">
          {step === 'move' ? 'Se mantienen los anotados y el turno.' : 'Usa un turno del pozo: ya está pago.'}
        </div>
        <Button
          variant="primary"
          block
          disabled={!date}
          loading={busy}
          onClick={() =>
            step === 'move'
              ? run(
                  async () => {
                    await data.resolveNight(event, { kind: 'otro_dia', playDate: date })
                    close()
                  },
                  withNotice(
                    `Pasó al ${fmtDayShort(date).toLowerCase()}`,
                    movedMessage({
                      from: night.day,
                      to: date,
                      slotDate: event.date,
                      names: night.lineup.cupo.map((id) => night.names[id] ?? '?'),
                    }),
                  ),
                )
              : run(
                  async () => {
                    await data.createRecovery(event, date)
                    close()
                  },
                  withNotice('Partido extra creado', recoveryMessage({ date, sourceDay: night.day })),
                )
          }
        >
          Guardar
        </Button>
      </div>
    )
  } else if (step === 'reopen') {
    title = '¿Reabrir la fecha?'
    body = (
      <div className="stack">
        <div className="t-subhead">
          Vuelve a estar abierta, con los mismos anotados.
          {night.matches.length > 0 && ' El resultado cargado no se borra.'}
        </div>
        <Button
          variant="danger"
          block
          loading={busy}
          onClick={() =>
            run(async () => {
              await data.resolveNight(event, { kind: 'reactivar' })
              close()
            }, 'Fecha reabierta')
          }
        >
          Reabrir
        </Button>
      </div>
    )
  } else {
    const upcoming = phase === 'proxima' || phase === 'abierta' || phase === 'hoy'
    body = (
      <Options>
        {/* con la lista completa no queda un lugar "Agregar" en la tarjeta: se entra por acá (va a la espera).
            En una noche que ya pasó, solo si quedan lugares: con los 4 completos, anotar a un abonado
            lo metía por prioridad en el lugar de un invitado que sí jugó (ahí el reemplazo se
            dice en "Cargar resultado" o "Solo marcar quiénes jugaron", que preguntan por el que salió) */}
        {(phase === 'abierta' || phase === 'hoy' || (phase === 'por_cargar' && night.lineup.cupo.length < event.cupos)) && (
          <Option title="Anotar a alguien" subtitle="Un invitado, o alguien que no abre la app" onClick={() => pick('add')} />
        )}
        {phase === 'hoy' && (
          <>
            {/* desde las 18: antes, cargarlo por error cierra la fecha para todos */}
            {hourAR() >= 18 && <Option title="Cargar resultado" onClick={() => pick('result')} />}
            <Option title="Se jugó en otra cancha" subtitle="Cada uno pagó aparte" onClick={() => pick('other-court')} />
            <Option title="Solo marcar quiénes jugaron" subtitle="Sin cargar el resultado" onClick={() => pick('marks')} />
          </>
        )}
        {phase === 'por_cargar' && (
          <>
            <Option title="Se jugó en otra cancha" subtitle="Cada uno pagó aparte" onClick={() => pick('other-court')} />
            <Option title="Solo marcar quiénes jugaron" subtitle="Sin cargar el resultado" onClick={() => pick('marks')} />
            <Option title="No se jugó" onClick={() => setStep('suspend')} />
          </>
        )}
        {phase === 'jugada' && (
          <>
            <Option title="Editar resultado" onClick={() => pick('result')} />
            <Option title="Editar quiénes jugaron" onClick={() => pick('marks')} />
            <Option title="Reabrir la fecha" subtitle="Se cerró por error: vuelve la lista" onClick={() => setStep('reopen')} />
            <Option title="No se jugó" subtitle="Lluvia, feriado…" onClick={() => setStep('suspend')} />
          </>
        )}
        {upcoming && (
          <>
            <Option
              title="Pasar a otro día"
              subtitle={event.playDate ? `Ahora: ${fmtDayShort(event.playDate)}` : 'Mismos anotados'}
              onClick={() => setStep('move')}
            />
            <Option title="Suspender" subtitle="Lluvia, feriado…" onClick={() => setStep('suspend')} />
          </>
        )}
        {canRecover && <Option title="Usar el turno en un partido extra" subtitle="Ya está pago" onClick={() => setStep('recover')} />}
        {phase === 'suspendida' && (
          <Option title="Reabrir la fecha" subtitle="Al final se juega" onClick={() => setStep('reopen')} />
        )}
      </Options>
    )
  }

  return (
    <Sheet open={open} onClose={close} title={title}>
      {body}
    </Sheet>
  )
}
