import { useData } from '../../context/DataContext'
import { money } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { Button, ListRow, Sheet, useToast } from '../../ui'
import type { PlataView } from './usePlata'

// "Emparejar": quién le pasa cuánto a quién para que todos los abonados
// queden con lo mismo a favor y los que no son abonados queden en cero.
// Es opcional: si nadie hace nada, la diferencia se empareja sola en la
// próxima compra (pone más el que más jugó). Sirve para devolverle a alguien
// que deja el grupo o reembolsar al que pagó una cancha de su bolsillo.

export function SettleSheet({ view, onClose }: { view: PlataView; onClose: () => void }) {
  const data = useData()
  const { show } = useToast()
  const { run, busy } = useAction()
  const me = data.myPlayerId
  const label = (id: string) => (id === me ? 'Yo' : view.name(id))

  const record = (from: string, to: string, amount: number) =>
    run(async () => {
      const ids = await data.registerTransfer(from, to, amount)
      show('Anotado', {
        action: { label: 'Deshacer', onClick: () => void run(() => data.removeLedgerEntries(ids), 'Borrado') },
      })
    })

  return (
    <Sheet open onClose={onClose} title="Emparejar">
      <p className="t-subhead">
        Para quedar todos con lo mismo a favor. Es opcional: si no, se empareja solo la próxima vez que se paguen turnos.
      </p>
      {view.settle.length > 0 ? (
        <div className="plata-box">
          <div className="list">
            {view.settle.map((t) => (
              <ListRow
                key={`${t.from}|${t.to}`}
                title={`${label(t.from)} → ${label(t.to)}`}
                subtitle={<span className="num">{money(t.amount)}</span>}
                trailing={
                  <Button size="sm" disabled={busy} onClick={() => void record(t.from, t.to, t.amount)}>
                    Ya se lo pasó
                  </Button>
                }
              />
            ))}
          </div>
        </div>
      ) : (
        <p className="t-footnote">Están todos parejos.</p>
      )}
    </Sheet>
  )
}
