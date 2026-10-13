import { CalendarClock, CalendarPlus, CloudRain, ListChecks, MapPin, Pencil, RotateCcw, Share2, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useData } from '../../context/DataContext'
import { fmtDay, monthName } from '../../lib/format'
import { addDays, shiftMonth } from '../../lib/dates'
import { monthOf } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { Button, Field, Option, Sheet } from '../../ui'
import type { NightInfo } from './useNight'

// Menú ⋯ de una fecha: lo que puede pasar cuando el jueves no es un jueves
// normal (lluvia, otra cancha, otro día) y las correcciones. Todo cualquiera.

export type NightMenuAction = 'result' | 'marks' | 'other-court' | 'share'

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

  let title = fmtDay(night.day)
  let body: ReactNode
  if (step === 'suspend') {
    title = 'No se juega'
    body = (
      <div className="stack">
        <Option
          icon={CloudRain}
          title="El turno queda a favor"
          subtitle={`Se descuenta en ${nextMonth} (o se usa en otro partido)`}
          disabled={busy}
          onClick={() =>
            run(async () => {
              await data.resolveNight(event, { kind: 'suspendida', aFavor: true })
              close()
            }, 'Suspendida · turno a favor')
          }
        />
        <Option
          icon={X}
          title="El turno se pierde"
          subtitle="Lo absorben las otras noches del mes"
          danger
          disabled={busy}
          onClick={() =>
            run(async () => {
              await data.resolveNight(event, { kind: 'suspendida', aFavor: false })
              close()
            }, 'Suspendida')
          }
        />
      </div>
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
            run(async () => {
              if (step === 'move') await data.resolveNight(event, { kind: 'otro_dia', playDate: date })
              else await data.createRecovery(event, date)
              close()
            }, step === 'move' ? `Pasó al ${fmtDay(date)}` : 'Partido extra creado')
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
      <div className="stack">
        {phase !== 'suspendida' && phase !== 'proxima' && (
          <Option icon={Share2} title="Compartir" subtitle="Por WhatsApp" onClick={() => pick('share')} />
        )}
        {phase === 'por_cargar' && (
          <>
            <Option icon={MapPin} title="Se jugó en otra cancha" subtitle="Cada uno pagó aparte" onClick={() => pick('other-court')} />
            <Option icon={ListChecks} title="Solo marcar quiénes jugaron" subtitle="Sin cargar el resultado" onClick={() => pick('marks')} />
            <Option icon={CloudRain} title="No se jugó" onClick={() => setStep('suspend')} />
          </>
        )}
        {phase === 'jugada' && (
          <>
            <Option icon={Pencil} title="Editar resultado" onClick={() => pick('result')} />
            <Option icon={ListChecks} title="Editar quiénes jugaron" onClick={() => pick('marks')} />
            <Option icon={CloudRain} title="No se jugó" subtitle="Se cerró por error" onClick={() => setStep('suspend')} />
          </>
        )}
        {upcoming && (
          <>
            <Option
              icon={CalendarClock}
              title="Pasar a otro día"
              subtitle={event.playDate ? `Ahora: ${fmtDay(event.playDate)}` : 'Mismos anotados'}
              onClick={() => setStep('move')}
            />
            <Option icon={CloudRain} title="Suspender" subtitle="Lluvia, feriado…" onClick={() => setStep('suspend')} />
          </>
        )}
        {canRecover && (
          <Option
            icon={CalendarPlus}
            title="Usar el turno en un partido extra"
            subtitle="Ya está pago"
            onClick={() => setStep('recover')}
          />
        )}
        {phase === 'suspendida' && (
          <Option icon={RotateCcw} title="Reabrir la fecha" subtitle="Al final se juega" onClick={() => setStep('reopen')} />
        )}
      </div>
    )
  }

  return (
    <Sheet open={open} onClose={close} title={title}>
      {body}
    </Sheet>
  )
}
