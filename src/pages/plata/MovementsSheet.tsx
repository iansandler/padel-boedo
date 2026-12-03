import { fmtDay } from '../../lib/format'
import { transferOf, transferPeer } from '../../lib/pozo'
import type { LedgerEntry } from '../../lib/types'
import { Sheet } from '../../ui'
import { LedgerRow } from './LedgerRow'
import { entryNote, type PlataView } from './usePlata'

/** "Ian puso" · "Pela jugó" · "Axel le pagó a Ian" */
function title(e: LedgerEntry, v: PlataView): string {
  const who = v.name(e.playerId)
  if (e.type === 'consumo') return e.notes === 'Turno perdido' ? `${who} · turno perdido` : `${who} jugó`
  const t = transferOf(e)
  if (t) return t.dir === 'out' ? `${who} le pagó a ${v.name(t.other)}` : `${who} cobró de ${v.name(t.other)}`
  return e.type === 'pago' ? `${who} puso` : `${who} · ajuste`
}

/** todos los movimientos, agrupados por día (lo más nuevo arriba) */
export function MovementsSheet({ view, onClose }: { view: PlataView; onClose: () => void }) {
  // la plata que pasó de una persona a otra se muestra una sola vez (del lado del que pagó)
  const entries = view.state.ledger
    // (si quedó un solo lado —se borró a medias— se muestra igual, para poder borrarlo)
    .filter((e) => transferOf(e)?.dir !== 'in' || !transferPeer(e, view.state.ledger))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
  const groups: { date: string; entries: LedgerEntry[] }[] = []
  for (const e of entries) {
    const last = groups[groups.length - 1]
    if (last && last.date === e.date) last.entries.push(e)
    else groups.push({ date: e.date, entries: [e] })
  }

  return (
    <Sheet open onClose={onClose} title="Movimientos">
      {groups.length === 0 && <p className="t-footnote">Sin movimientos todavía</p>}
      {groups.map((g) => (
        <div className="stack stack--sm" key={g.date}>
          <h3 className="t-label">{fmtDay(g.date)}</h3>
          <div className="plata-box">
            <div className="list">
              {g.entries.map((e) => (
                <LedgerRow key={e.id} entry={e} title={title(e, view)} subtitle={entryNote(e)} />
              ))}
            </div>
          </div>
        </div>
      ))}
    </Sheet>
  )
}
