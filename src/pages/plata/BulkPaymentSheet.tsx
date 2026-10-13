import { Check } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useData } from '../../context/DataContext'
import { joinNames, money, monthName } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { Button, Field, MoneyInput, Segmented, Sheet, useToast } from '../../ui'
import { byName, type PlataModel } from './model'

// "Pagaron todos": el organizador registra los pagos del mes de una sola vez.
// Lo normal es que a principio de mes todos pongan lo mismo; nadie tiene que
// entrar a la app a registrar lo suyo.

type Mode = 'parte' | 'igual'

/** el monto que más se repite entre lo que le toca a cada uno (o null) */
function commonAmount(amounts: number[]): number | null {
  const count = new Map<number, number>()
  for (const a of amounts) if (a > 0) count.set(a, (count.get(a) ?? 0) + 1)
  let best: number | null = null
  for (const [a, n] of count) if (best === null || n > (count.get(best) ?? 0)) best = a
  return best
}

export function BulkPaymentSheet({ model, onClose }: { model: PlataModel; onClose: () => void }) {
  const data = useData()
  const { show } = useToast()
  const { run, busy } = useAction()

  // lo último del servidor antes de cobrar: que nadie quede cobrado dos veces
  const { refresh } = data
  useEffect(() => {
    void refresh()
  }, [refresh])

  // los abonados del mes; si el mes no tiene abonados, todos los activos
  const people = useMemo(() => {
    const members = model.abonoMonth?.memberIds ?? []
    const ids = members.length > 0 ? members : data.players.filter((p) => p.active).map((p) => p.id)
    return [...ids].sort(byName(model))
  }, [model, data.players])

  const owes = (pid: string) => (model.configured ? model.toPay(pid) : 0)
  const pending = people.filter((pid) => owes(pid) > 0)
  const shares = people.map((pid) => Math.round(model.aporte(pid) ?? 0))
  const allSame = new Set(pending.map(owes)).size <= 1

  const [mode, setMode] = useState<Mode>(model.configured && pending.length > 0 && !allSame ? 'parte' : 'igual')
  const [same, setSame] = useState<number | null>(() => commonAmount(pending.map(owes)) ?? commonAmount(shares))
  const [picked, setPicked] = useState<Set<string>>(() => new Set(pending.length > 0 ? pending : people))
  // solo los que deben; el resto, a un toque ("Agregar")
  const [showAll, setShowAll] = useState(false)
  const visible = !model.configured || pending.length === 0 || showAll ? people : pending
  const hidden = people.filter((pid) => !visible.includes(pid))

  const amountOf = (pid: string) => (mode === 'igual' ? (same ?? 0) : owes(pid))
  // se registra lo que se ve tildado (nadie oculto se cobra sin verlo)
  const items = visible.filter((pid) => picked.has(pid)).map((pid) => ({ playerId: pid, amount: amountOf(pid) }))
  const valid = items.filter((x) => x.amount > 0)
  const total = valid.reduce((t, x) => t + x.amount, 0)

  const toggle = (pid: string) =>
    setPicked((cur) => {
      const next = new Set(cur)
      if (next.has(pid)) next.delete(pid)
      else next.add(pid)
      return next
    })
  const allPicked = visible.every((pid) => picked.has(pid))

  const save = async () => {
    if (valid.length === 0) return
    const ids = await run(() => data.registerPayments(valid, model.month))
    if (!ids) return
    onClose()
    show(valid.length === 1 ? 'Pago registrado' : `${valid.length} pagos registrados`, {
      action: { label: 'Deshacer', onClick: () => void run(() => data.removeLedgerEntries(ids), 'Pagos borrados') },
    })
  }

  const label = valid.length === 1 ? 'Registrar 1 pago' : `Registrar ${valid.length} pagos`

  return (
    <Sheet
      open
      onClose={onClose}
      title={`Pagos de ${monthName(model.month)}`}
      footer={
        <Button variant="primary" size="lg" block loading={busy} disabled={valid.length === 0} onClick={save}>
          {valid.length > 0 ? `${label} · ${money(total)}` : 'Elegí quiénes pagaron'}
        </Button>
      }
    >
      {model.configured && (
        <Segmented
          label="Cuánto pagó cada uno"
          options={[
            { value: 'igual', label: 'Todos igual' },
            { value: 'parte', label: 'Lo que le toca' },
          ]}
          value={mode}
          onChange={setMode}
        />
      )}

      {mode === 'igual' && (
        <Field label="Cada uno pagó">
          <MoneyInput value={same} onChange={setSame} ariaLabel="Monto por persona" />
        </Field>
      )}

      <div className="stack stack--sm">
        <div className="row spread">
          <span className="field__label">¿Quiénes pagaron?</span>
          <Button
            variant="subtle"
            size="sm"
            onClick={() => setPicked(allPicked ? new Set() : new Set(visible))}
          >
            {allPicked ? 'Ninguno' : 'Todos'}
          </Button>
        </div>
        <div className="plata-box">
          <div className="list">
            {visible.map((pid) => {
              const on = picked.has(pid)
              const due = owes(pid)
              const paid = Math.round(model.paid(pid))
              // aclaración solo si dice algo (si no, una línea y los tildes en fila).
              // "Ya puso su parte" solo si de verdad pagó algo
              const hint =
                model.configured && due === 0
                  ? paid > 0
                    ? 'Ya puso su parte'
                    : 'No le toca poner'
                  : paid > 0
                    ? `Ya registró ${money(paid)}`
                    : mode === 'igual' && model.configured && due !== (same ?? 0)
                      ? `Le toca ${money(due)}`
                      : undefined
              return (
                <button
                  key={pid}
                  type="button"
                  className="list-row list-row--tap bulk-row"
                  aria-pressed={on}
                  onClick={() => toggle(pid)}
                >
                  <span className="bulk-check" aria-hidden>
                    {on && <Check size={14} strokeWidth={2.6} />}
                  </span>
                  <span className="list-row__main">
                    <span className="list-row__title">{model.name(pid)}</span>
                    {hint && <span className="list-row__subtitle">{hint}</span>}
                  </span>
                  <span className={`plata-amount num${on ? '' : ' bulk-off'}`}>
                    {(model.configured && due === 0 && !on) || amountOf(pid) <= 0 ? '—' : money(amountOf(pid))}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
        {hidden.length > 0 && (
          <div className="row spread">
            <span className="t-footnote">
              {joinNames(hidden.map(model.name))} {hidden.length === 1 ? 'no tiene' : 'no tienen'} que poner.
            </span>
            <Button variant="subtle" size="sm" onClick={() => setShowAll(true)}>
              Agregar
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  )
}
