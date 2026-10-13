import { useData } from '../../context/DataContext'
import { fmtDay } from '../../lib/format'
import type { LedgerEntry } from '../../lib/types'
import { Button, Sheet } from '../../ui'
import { BalanceAmount, OweLine } from './Balance'
import { LedgerRow } from './LedgerRow'
import { oweLine, type PlataModel } from './model'

function verb(e: LedgerEntry): string {
  if (e.type === 'consumo') return 'Jugó'
  if (e.type === 'pago') return 'Pagó'
  return 'Ajuste'
}

/** la cuenta de un jugador en el mes: lo que tiene, lo que le toca y sus movimientos */
export function PlayerSheet({
  model,
  pid,
  onClose,
  onPay,
}: {
  model: PlataModel
  pid: string
  onClose: () => void
  onPay: () => void
}) {
  const { myPlayerId } = useData()
  const self = pid === myPlayerId
  const name = model.name(pid)
  const entries = model.monthLedger.filter((e) => e.playerId === pid)

  // el título va como texto: es el nombre accesible del panel
  return (
    <Sheet
      open
      onClose={onClose}
      title={name}
      footer={
        <Button variant={model.toPay(pid) > 0 ? 'primary' : 'secondary'} size="lg" block onClick={onPay}>
          Registrar pago
        </Button>
      }
    >
      <div className="stack stack--sm">
        <BalanceAmount value={model.balance(pid)} self={self} />
        <OweLine owe={oweLine(model, pid, self)} />
      </div>

      <div className="stack stack--sm">
        <h3 className="t-label">
          Movimientos
          {model.abonoMonth && !model.isMember(pid) && ' · invitado'}
        </h3>
        {entries.length > 0 ? (
          <div className="plata-box">
            <div className="list">
              {entries.map((e) => (
                <LedgerRow
                  key={e.id}
                  entry={e}
                  title={verb(e)}
                  subtitle={e.notes ? `${fmtDay(e.date)} · ${e.notes}` : fmtDay(e.date)}
                />
              ))}
            </div>
          </div>
        ) : (
          <p className="t-footnote">Todavía nada este mes</p>
        )}
      </div>
    </Sheet>
  )
}
