import { Check } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useData } from '../../context/DataContext'
import { joinNames, money } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { Button, Field, MoneyInput, Segmented, Sheet, useToast } from '../../ui'
import { byName, type PlataView } from './usePlata'

// "Pagaron todos": una persona registra de una sola vez lo que puso cada uno.
// Nadie tiene que entrar a la app a registrar lo suyo.

type Mode = 'parte' | 'igual'

/** el monto que más se repite entre lo que le toca a cada uno (o null) */
function commonAmount(amounts: number[]): number | null {
  const count = new Map<number, number>()
  for (const a of amounts) if (a > 0) count.set(a, (count.get(a) ?? 0) + 1)
  let best: number | null = null
  for (const [a, n] of count) if (best === null || n > (count.get(best) ?? 0)) best = a
  return best
}

export function BulkPaymentSheet({ view, onClose }: { view: PlataView; onClose: () => void }) {
  const data = useData()
  const { show } = useToast()
  const { run, busy } = useAction()

  // lo último del servidor antes de cobrar: que nadie quede cobrado dos veces
  const { refresh } = data
  useEffect(() => {
    void refresh()
  }, [refresh])

  const collecting = view.gap > 0
  // los abonados y cualquiera al que le toque poner; sin abonados, todos los activos
  const people = useMemo(() => {
    const ids = new Set<string>(view.members)
    for (const pid of view.rowIds) if (view.toPay(pid) > 0) ids.add(pid)
    if (ids.size === 0) for (const p of data.players) if (p.active) ids.add(p.id)
    return [...ids].sort(byName(view))
  }, [view, data.players])

  const owes = (pid: string) => view.toPay(pid)
  const pending = people.filter((pid) => owes(pid) > 0)
  const allSame = new Set(pending.map(owes)).size <= 1

  const [mode, setMode] = useState<Mode>(collecting && pending.length > 0 && !allSame ? 'parte' : 'igual')
  // "todos igual": lo que falta dividido entre todos (aunque la app sugiera montos distintos)
  const [same, setSame] = useState<number | null>(() =>
    allSame ? commonAmount(pending.map(owes)) : collecting && people.length > 0 ? Math.round(view.gap / people.length) : null,
  )
  const [picked, setPicked] = useState<Set<string>>(() => new Set(pending.length > 0 ? pending : people))
  // solo los que tienen que poner; el resto, a un toque ("Agregar")
  const [showAll, setShowAll] = useState(false)
  const visible = !collecting || pending.length === 0 || showAll ? people : pending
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
    const ids = await run(() => data.registerPayments(valid))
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
      title="Registrar pagos"
      footer={
        <Button variant="primary" size="lg" block loading={busy} disabled={valid.length === 0} onClick={save}>
          {valid.length > 0 ? `${label} · ${money(total)}` : 'Elegí quiénes pagaron'}
        </Button>
      }
    >
      {collecting && (
        <p className="t-subhead num">
          Falta juntar {money(view.gap)} para {view.purpose}.
        </p>
      )}

      {collecting && !allSame && (
        <Segmented
          label="Cuánto puso cada uno"
          options={[
            { value: 'parte', label: 'Lo que le toca' },
            { value: 'igual', label: 'Todos igual' },
          ]}
          value={mode}
          onChange={setMode}
        />
      )}

      {mode === 'igual' && (
        <Field label="Cada uno puso">
          <MoneyInput value={same} onChange={setSame} ariaLabel="Monto por persona" />
        </Field>
      )}

      <div className="stack stack--sm">
        <div className="row spread">
          <span className="field__label">¿Quiénes pusieron?</span>
          <Button variant="subtle" size="sm" onClick={() => setPicked(allPicked ? new Set() : new Set(visible))}>
            {allPicked ? 'Ninguno' : 'Todos'}
          </Button>
        </div>
        <div className="plata-box">
          <div className="list">
            {visible.map((pid) => {
              const on = picked.has(pid)
              const due = owes(pid)
              // aclaración solo si dice algo (si no, una línea y los tildes en fila)
              const hint =
                collecting && due === 0
                  ? 'La app no le sugiere poner'
                  : mode === 'igual' && collecting && due !== (same ?? 0)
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
                    <span className="list-row__title">{view.name(pid)}</span>
                    {hint && <span className="list-row__subtitle num">{hint}</span>}
                  </span>
                  <span className={`plata-amount num${on ? '' : ' bulk-off'}`}>
                    {(collecting && due === 0 && !on) || amountOf(pid) <= 0 ? '—' : money(amountOf(pid))}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
        {hidden.length > 0 && (
          <div className="row spread">
            <span className="t-footnote">
              A {joinNames(hidden.map(view.name))} la app no {hidden.length === 1 ? 'le' : 'les'} sugiere poner.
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
