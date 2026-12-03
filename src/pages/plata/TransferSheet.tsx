import { useMemo, useState } from 'react'
import { useData } from '../../context/DataContext'
import { money } from '../../lib/format'
import { Button, Chip, Field, MoneyInput, Sheet } from '../../ui'
import { byName, type PlataView } from './usePlata'
import { useSheetAction } from './useSheetAction'

// Plata que pasa de una persona a otra: un invitado que le paga su noche a
// alguien, un reembolso al que pagó la cancha de su bolsillo, o una
// devolución. El que paga mejora su saldo; el que recibe lo baja.

export function TransferSheet({
  view,
  fromPid,
  toPid,
  amount: initialAmount,
  onClose,
  onSaved,
}: {
  view: PlataView
  fromPid: string
  /** a quién (si no se pasa: a mí, salvo que pague yo) */
  toPid?: string
  amount?: number
  onClose: () => void
  onSaved: () => void
}) {
  const data = useData()
  const me = data.myPlayerId
  const { go, busy, error } = useSheetAction()
  // lo que le toca poner; si no hay nada que juntar, lo que debe
  const suggested = (pid: string) => view.toPay(pid) || Math.max(0, Math.round(-view.balance(pid)))
  const [from, setFrom] = useState(fromPid)
  const [to, setTo] = useState<string | null>(toPid ?? (me && me !== fromPid ? me : null))
  const [amount, setAmount] = useState<number | null>(() => initialAmount ?? (suggested(fromPid) || null))
  const [edited, setEdited] = useState(initialAmount != null)

  const people = useMemo(() => {
    const ids = new Set<string>(view.rowIds)
    for (const p of data.players) if (p.active) ids.add(p.id)
    ids.add(fromPid)
    if (toPid) ids.add(toPid)
    return [...ids].sort(byName(view, me))
  }, [view, data.players, fromPid, toPid, me])

  const pickFrom = (id: string) => {
    setFrom(id)
    if (to === id) setTo(null)
    if (!edited) setAmount(suggested(id) || null)
  }

  const label = (id: string) => (id === me ? 'Yo' : view.name(id))
  const valid = Boolean(amount && amount > 0 && to && to !== from)

  const save = async () => {
    if (!valid || !amount || !to) return
    if (await go(() => data.registerTransfer(from, to, amount), 'Anotado')) onSaved()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Pasó plata"
      footer={
        <>
          {error && (
            <p className="t-footnote t-negative t-center" role="alert">
              {error}
            </p>
          )}
          <Button variant="primary" size="lg" block loading={busy} disabled={!valid} onClick={save}>
            {valid && amount && to ? `${label(from)} → ${label(to)} · ${money(amount)}` : 'Guardar'}
          </Button>
        </>
      }
    >
      <div className="field">
        <span className="field__label">Quién pagó</span>
        <div className="chips" role="group" aria-label="Quién pagó">
          {people.map((id) => (
            <Chip key={id} selected={id === from} onClick={() => pickFrom(id)}>
              {label(id)}
            </Chip>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="field__label">A quién</span>
        <div className="chips" role="group" aria-label="A quién le pagó">
          {people
            .filter((id) => id !== from)
            .map((id) => (
              <Chip key={id} selected={id === to} onClick={() => setTo(id)}>
                {label(id)}
              </Chip>
            ))}
        </div>
      </div>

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
        <p className="t-footnote">Para cuando la plata no va al club sino a una persona. No cambia lo que falta juntar.</p>
      </div>
    </Sheet>
  )
}
