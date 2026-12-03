import { Trash2, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useData } from '../../context/DataContext'
import { money } from '../../lib/format'
import { transferOf, transferPeer } from '../../lib/pozo'
import type { LedgerEntry } from '../../lib/types'
import { Button, IconButton, ListRow } from '../../ui'
import { signedMoney } from './usePlata'
import { useSheetAction } from './useSheetAction'

// Un movimiento: "Puso +$25.000" o "Jugó −$10.000". Los pagos se pueden
// borrar (dos toques); lo jugado sale de las fechas y no se toca acá. Borrar
// plata que pasó de una persona a otra borra los dos lados.

export function LedgerRow({
  entry,
  title,
  subtitle,
  leading,
  avatar,
}: {
  entry: LedgerEntry
  title: ReactNode
  subtitle?: ReactNode
  leading?: ReactNode
  avatar?: boolean
}) {
  const data = useData()
  const { go, busy, error } = useSheetAction()
  const [confirming, setConfirming] = useState(false)
  const deletable = entry.type !== 'consumo'
  const transfer = transferOf(entry)

  const remove = () => {
    const peer = transferPeer(entry, data.money.ledger)
    return go(() => data.removeLedgerEntries(peer ? [entry.id, peer.id] : [entry.id]), 'Movimiento borrado')
  }

  const trailing = confirming ? (
    <>
      <Button variant="danger" size="sm" loading={busy} onClick={remove}>
        Borrar {money(Math.abs(entry.amount))}
      </Button>
      <IconButton
        icon={X}
        label="No borrar"
        size={18}
        className="plata-row-action"
        disabled={busy}
        onClick={() => setConfirming(false)}
      />
    </>
  ) : (
    <>
      <span className={`plata-amount num${entry.amount > 0 ? ' t-positive' : ''}`}>{signedMoney(entry.amount)}</span>
      {deletable && (
        <IconButton
          icon={Trash2}
          label={transfer ? 'Borrar este movimiento (los dos lados)' : 'Borrar este movimiento'}
          size={18}
          className="plata-row-action"
          onClick={() => setConfirming(true)}
        />
      )}
    </>
  )

  return (
    <ListRow
      leading={leading}
      avatar={avatar}
      title={title}
      subtitle={
        error ? (
          <span className="t-negative" role="alert">
            {error}
          </span>
        ) : (
          subtitle
        )
      }
      trailing={trailing}
    />
  )
}
