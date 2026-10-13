import { useData } from '../../context/DataContext'
import { fmtDay, monthName } from '../../lib/format'
import type { LedgerEntry } from '../../lib/types'
import { Avatar, Sheet } from '../../ui'
import { LedgerRow } from './LedgerRow'
import type { PlataModel } from './model'

function verb(e: LedgerEntry): string {
  if (e.type === 'consumo') return 'jugó'
  if (e.type === 'pago') return 'pagó'
  return '· ajuste'
}

/** todos los movimientos del mes, agrupados por día (lo más nuevo arriba) */
export function MovementsSheet({ model, onClose }: { model: PlataModel; onClose: () => void }) {
  const { myPlayerId } = useData()
  const groups: { date: string; entries: LedgerEntry[] }[] = []
  for (const e of model.monthLedger) {
    const last = groups[groups.length - 1]
    if (last && last.date === e.date) last.entries.push(e)
    else groups.push({ date: e.date, entries: [e] })
  }

  return (
    <Sheet open onClose={onClose} title={`Movimientos de ${monthName(model.month)}`}>
      {groups.length === 0 && <p className="t-footnote">Sin movimientos en {monthName(model.month)}</p>}
      {groups.map((g) => (
        <div className="stack stack--sm" key={g.date}>
          <h3 className="plata-label">{fmtDay(g.date)}</h3>
          <div className="plata-box">
            <div className="list">
              {g.entries.map((e) => (
                <LedgerRow
                  key={e.id}
                  entry={e}
                  avatar
                  leading={<Avatar id={e.playerId} name={model.name(e.playerId)} me={e.playerId === myPlayerId} />}
                  title={`${model.name(e.playerId)} ${verb(e)}`}
                  subtitle={e.notes}
                />
              ))}
            </div>
          </div>
        </div>
      ))}
    </Sheet>
  )
}
