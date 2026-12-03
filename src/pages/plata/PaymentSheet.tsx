import { useMemo, useState } from 'react'
import { useData } from '../../context/DataContext'
import { money } from '../../lib/format'
import { Button, Chip, Field, MoneyInput, Sheet } from '../../ui'
import { byName, type PlataView } from './usePlata'
import { useSheetAction } from './useSheetAction'

// Registrar plata que alguien puso para pagarle al club. Cualquiera puede
// registrarlo por cualquiera. (Si la plata fue a una persona: "Pasó plata".)

export function PaymentSheet({
  view,
  initialPid,
  onClose,
  onSaved,
}: {
  view: PlataView
  initialPid: string
  onClose: () => void
  onSaved: () => void
}) {
  const data = useData()
  const me = data.myPlayerId
  const { go, busy, error } = useSheetAction()
  const [pid, setPid] = useState(initialPid)
  const [amount, setAmount] = useState<number | null>(() => view.toPay(initialPid) || null)
  const [edited, setEdited] = useState(false)

  const people = useMemo(() => {
    const ids = new Set<string>(view.rowIds)
    for (const p of data.players) if (p.active) ids.add(p.id)
    ids.add(initialPid)
    return [...ids].sort(byName(view, me))
  }, [view, data.players, initialPid, me])

  const pick = (id: string) => {
    setPid(id)
    // si no tocó el monto, se ajusta a lo que le toca poner al elegido
    if (!edited) setAmount(view.toPay(id) || null)
  }

  const save = async () => {
    if (!amount || amount <= 0) return
    if (await go(() => data.registerPayments([{ playerId: pid, amount }]), 'Pago registrado')) onSaved()
  }

  const due = view.toPay(pid)
  const self = pid === me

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
        <Field label="Monto">
          <MoneyInput
            value={amount}
            ariaLabel="Monto"
            onChange={(v) => {
              setAmount(v)
              setEdited(true)
            }}
          />
        </Field>
        <p className="plata-owe num">
          {due > 0 ? (
            <>
              {self ? 'Te toca poner' : 'Le toca poner'} <strong>{money(due)}</strong>
            </>
          ) : view.gap > 0 ? (
            (self ? 'No te toca poner nada' : 'No le toca poner nada')
          ) : (
            view.balance(pid) <= -100 ? 'Ahora no hay nada que juntar: baja lo que debe.' : 'Ahora no hay nada que juntar: queda a favor.'
          )}
        </p>
      </div>

      <div className="field">
        <span className="field__label">Puso</span>
        <div className="chips" role="group" aria-label="Quién puso">
          {people.map((id) => (
            <Chip key={id} selected={id === pid} onClick={() => pick(id)}>
              {id === me ? 'Yo' : view.name(id)}
            </Chip>
          ))}
        </div>
      </div>
    </Sheet>
  )
}
