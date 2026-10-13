import { useMemo, useState } from 'react'
import { useData } from '../../context/DataContext'
import { monthName } from '../../lib/format'
import { Avatar, Button, Chip, Field, MoneyInput, Sheet } from '../../ui'
import { OweLine } from './Balance'
import { byName, oweLine, type PlataModel } from './model'
import { useSheetAction } from './useSheetAction'

// Registrar un pago del mes. Cualquiera puede registrarlo por cualquiera.

export function PaymentSheet({
  model,
  initialPid,
  onClose,
  onSaved,
}: {
  model: PlataModel
  initialPid: string
  onClose: () => void
  onSaved: () => void
}) {
  const data = useData()
  const me = data.myPlayerId
  const { go, busy, error } = useSheetAction()
  const [pid, setPid] = useState(initialPid)
  const [amount, setAmount] = useState<number | null>(() => model.toPay(initialPid) || null)
  const [edited, setEdited] = useState(false)

  const people = useMemo(() => {
    const ids = new Set<string>(model.rowIds)
    for (const p of data.players) if (p.active) ids.add(p.id)
    ids.add(initialPid)
    return [...ids].sort(byName(model, me))
  }, [model, data.players, initialPid, me])

  const pick = (id: string) => {
    setPid(id)
    // si no tocó el monto, se ajusta a lo que le falta poner al elegido
    if (!edited) setAmount(model.toPay(id) || null)
  }

  const save = async () => {
    if (!amount || amount <= 0) return
    if (await go(() => data.registerPayment(pid, amount, model.month), 'Pago registrado')) onSaved()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Registrar pago"
      footer={
        <>
          {error && (
            <p className="t-footnote t-negative t-center" role="alert">
              {error}
            </p>
          )}
          <Button variant="primary" size="lg" block loading={busy} disabled={!amount} onClick={save}>
            Guardar
          </Button>
        </>
      }
    >
      <div className="stack stack--sm">
        <Field label={`Monto · ${monthName(model.month)}`}>
          <MoneyInput
            value={amount}
            ariaLabel="Monto"
            onChange={(v) => {
              setAmount(v)
              setEdited(true)
            }}
          />
        </Field>
        <OweLine owe={oweLine(model, pid, pid === me)} />
      </div>

      <div className="field">
        <span className="field__label">¿Quién pagó?</span>
        <div className="chips" role="group" aria-label="¿Quién pagó?">
          {people.map((id) => (
            <Chip
              key={id}
              selected={id === pid}
              onClick={() => pick(id)}
              leading={<Avatar id={id} name={model.name(id)} size={30} />}
            >
              {id === me ? 'Yo' : model.name(id)}
            </Chip>
          ))}
        </div>
      </div>
    </Sheet>
  )
}
