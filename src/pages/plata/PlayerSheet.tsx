import { Plus } from 'lucide-react'
import { useData } from '../../context/DataContext'
import { fmtDay, monthName } from '../../lib/format'
import type { LedgerEntry } from '../../lib/types'
import { Avatar, Button, Pill, Sheet } from '../../ui'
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
  const month = monthName(model.month)

  // el título va como texto: es el nombre accesible del panel
  return (
    <Sheet
      open
      onClose={onClose}
      title={name}
      footer={
        <Button variant="primary" size="lg" block icon={Plus} onClick={onPay}>
          Registrar pago
        </Button>
      }
    >
      <div className="row">
        <Avatar id={pid} name={name} size={48} me={self} />
        <div className="stack stack--sm grow">
          <BalanceAmount value={model.balance(pid)} self={self} />
          <OweLine owe={oweLine(model, pid, self)} />
        </div>
      </div>

      <div className="stack stack--sm">
        <div className="row spread">
          <h3 className="plata-label">En {month}</h3>
          {model.abonoMonth && <Pill>{model.isMember(pid) ? 'Abonado' : 'Invitado'}</Pill>}
        </div>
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
          <p className="t-footnote">Sin movimientos en {month}</p>
        )}
      </div>
    </Sheet>
  )
}
