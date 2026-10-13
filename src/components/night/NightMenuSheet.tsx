import { useState, type ReactNode } from 'react'
import { useData } from '../../context/DataContext'
import { fmtDayShort, monthName } from '../../lib/format'
import { addDays, hourAR, shiftMonth } from '../../lib/dates'
import { turnPrice } from '../../lib/money'
import { movedMessage, recoveryMessage, shareText, suspendMessage } from '../../lib/share'
import { monthOf } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { Button, Field, Option, Options, Sheet, useToast } from '../../ui'
import type { NightInfo } from './useNight'

// Menú ⋯ de una fecha: lo que puede pasar cuando el jueves no es un jueves
// normal (lluvia, otra cancha, otro día) y las correcciones. Todo cualquiera.
// Lo que cambia la fecha para todos termina con "Avisar": el grupo vive en
// WhatsApp y no hay notificaciones, el mensaje ES el aviso. Compartir no
// está acá: es el ícono al lado del ⋯, en todas las fases.

export type NightMenuAction = 'result' | 'marks' | 'other-court'

type Step = 'menu' | 'suspend' | 'move' | 'recover' | 'reopen'

export function NightMenuSheet({
  night,
  open,
  onClose,
  onPick,
}: {
  night: NightInfo
  open: boolean
  onClose: () => void
  onPick: (a: NightMenuAction) => void
}) {
  const data = useData()
  const { show } = useToast()
  const { run, busy } = useAction()
  const [step, setStep] = useState<Step>('menu')
  const [date, setDate] = useState('')
  const { event, phase } = night
  const nextMonth = monthName(shiftMonth(monthOf(event.date), 1))
  const hasRecovery = data.events.some((e) => e.recovers === event.id && e.status !== 'cancelada')
  const canRecover = event.kind === 'abono' && (event.turno === 'a_favor' || (event.venue && event.turno !== 'perdido')) && !hasRecovery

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
    // el turno a favor vale lo que un turno del mes (solo las fechas del abono tienen turno)
    const amount = event.kind === 'abono' ? turnPrice(monthOf(event.date), data.abonoMonths, data.events) : 0
    const text = suspendMessage({ day: night.day, aFavor, amount, nextMonth })
    return run(
      async () => {
        await data.resolveNight(event, { kind: 'suspendida', aFavor })
        close()
      },
      withNotice(aFavor ? 'Suspendida · turno a favor' : 'Suspendida', text),
    )
  }

  let title = fmtDayShort(night.day)
  let body: ReactNode
  if (step === 'suspend') {
    title = 'No se juega'
    // lo que importa es si el club cobra el turno
    body = (
      <Options>
        <Option
          title="El club no lo cobra"
          subtitle={`Queda a favor: se descuenta en ${nextMonth} (o se usa en otro partido)`}
          disabled={busy}
          onClick={() => suspend(true)}
        />
        <Option
          title="El club lo cobra igual"
          subtitle="Se reparte entre las otras noches del mes"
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
          {step === 'move' ? 'Se mantienen los anotados y el turno.' : 'Usa el turno a favor: ya está pago.'}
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
        <div className="t-subhead">Vuelve a estar abierta, con los mismos anotados.</div>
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
            <Option title="No se jugó" subtitle="Se cerró por error" onClick={() => setStep('suspend')} />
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
