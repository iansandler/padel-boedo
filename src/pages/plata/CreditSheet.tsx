import { useState } from 'react'
import { useData } from '../../context/DataContext'
import { todayAR } from '../../lib/dates'
import { money, monthName } from '../../lib/format'
import { recoveryMessage, shareText } from '../../lib/share'
import type { PadelEvent } from '../../lib/types'
import { Button, Field, Option, Options, Sheet, useToast } from '../../ui'
import { creditTitle, type PlataModel } from './model'
import { useSheetAction } from './useSheetAction'

// Un turno a favor: se descuenta solo el mes siguiente, o se usa en un
// partido extra (lo pagan los que juegan).

export function CreditSheet({ model, event, onClose }: { model: PlataModel; event: PadelEvent; onClose: () => void }) {
  const data = useData()
  const { show } = useToast()
  const { go, busy, error } = useSheetAction()
  const today = todayAR()
  const [using, setUsing] = useState(false)
  const [date, setDate] = useState('')
  // una sola fecha extra por día (la base no admite dos el mismo día)
  const taken = date !== '' && data.events.some((e) => e.kind === 'adhoc' && e.date === date)
  const valid = date !== '' && date >= today && !taken

  const save = async () => {
    if (!valid) return
    if (!(await go(() => data.createRecovery(event, date), 'Partido extra creado'))) return
    onClose()
    // nadie se entera si no se avisa: el toast ofrece mandarlo al grupo
    show('Partido extra creado', {
      action: {
        label: 'Avisar',
        onClick: () => void shareText(recoveryMessage({ date, sourceDay: event.playDate ?? event.date })),
      },
    })
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Turno a favor"
      footer={
        using ? (
          <>
            {error && (
              <p className="t-footnote t-negative t-center" role="alert">
                {error}
              </p>
            )}
            <Button variant="primary" size="lg" block loading={busy} disabled={!valid} onClick={save}>
              Guardar
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="stack stack--sm">
        <div className="row spread">
          <span className="t-title-3">{creditTitle(event)}</span>
          <span className="t-title-3 num t-positive">{money(model.price)}</span>
        </div>
        <p className="t-subhead">Si no se usa, se descuenta en {monthName(model.next)}.</p>
      </div>

      <Options>
        <Option
          title="Usar en un partido extra"
          subtitle="Lo pagan los que juegan"
          selected={using}
          onClick={() => setUsing((u) => !u)}
        />
      </Options>

      {using && (
        <div className="stack stack--sm">
          <Field label="¿Qué día?">
            <input className="input" type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          {taken && (
            <p className="t-footnote t-warning" role="alert">
              Ya hay un partido extra ese día.
            </p>
          )}
        </div>
      )}
    </Sheet>
  )
}
