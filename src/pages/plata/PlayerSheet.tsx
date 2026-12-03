import { useData } from '../../context/DataContext'
import { fmtDay, money } from '../../lib/format'
import { Button, Sheet } from '../../ui'
import { BalanceAmount } from './Balance'
import { LedgerRow } from './LedgerRow'
import { entryNote, entryVerb, signedMoney, type PlataView } from './usePlata'

/** la cuenta de una persona: el saldo, de dónde sale y todos sus movimientos */
export function PlayerSheet({
  view,
  pid,
  onClose,
  onPay,
  onTransfer,
  onRefund,
}: {
  view: PlataView
  pid: string
  onClose: () => void
  /** puso plata para el club */
  onPay: () => void
  /** le pasó plata a otra persona */
  onTransfer: () => void
  /** otra persona le pasó plata (una devolución) */
  onRefund: () => void
}) {
  const { myPlayerId } = useData()
  const self = pid === myPlayerId
  const a = view.account(pid)
  const due = view.toPay(pid)
  const guest = !view.isMember(pid)
  const bal = Math.round(a.balance)
  const entries = view.state.ledger
    .filter((e) => e.playerId === pid)
    .sort((x, y) => y.date.localeCompare(x.date) || y.createdAt.localeCompare(x.createdAt))

  // la cuenta, renglón por renglón (como la fila de la planilla)
  const lines: { label: string; value: number }[] = []
  if (a.put > 0) lines.push({ label: 'Puso', value: a.put })
  if (a.nights > 0) lines.push({ label: `Jugó ${a.nights} ${a.nights === 1 ? 'noche' : 'noches'}`, value: -a.played })
  if (a.holds > 0) lines.push({ label: 'Cobró de otros', value: -a.holds })
  if (a.adjusted !== 0) lines.push({ label: 'Ajustes', value: a.adjusted })

  // un invitado que debe le paga a una persona; un abonado pone para el club
  const guestOwes = guest && bal <= -100 && due === 0
  const paidLabel = self ? 'Ya pagué' : 'Ya pagó'
  const passedLabel = self ? 'Le pasé plata a otro' : 'Le pasó plata a otro'

  // el título va como texto: es el nombre accesible del panel
  return (
    <Sheet
      open
      onClose={onClose}
      title={view.name(pid)}
      footer={
        <>
          <Button variant={due > 0 || guestOwes ? 'primary' : 'secondary'} size="lg" block onClick={guestOwes ? onTransfer : onPay}>
            {guestOwes ? paidLabel : 'Registrar pago'}
          </Button>
          {!guestOwes && (
            <Button variant="subtle" block onClick={onTransfer}>
              {passedLabel}
            </Button>
          )}
          {bal >= 100 && (
            <Button variant="subtle" block onClick={onRefund}>
              {self ? 'Me devolvieron plata' : 'Le devolvieron plata'}
            </Button>
          )}
        </>
      }
    >
      <div className="stack stack--sm">
        <BalanceAmount value={a.balance} self={self} />
        {due > 0 && (
          <p className="plata-owe num">
            {self ? 'Te toca poner' : 'Le toca poner'} <strong>{money(due)}</strong> para {view.purpose}
          </p>
        )}
        {guest && <p className="t-footnote">Invitado: paga la noche que juega, a quien le cobre.</p>}
      </div>

      {lines.length > 0 && (
        <div className="plata-sum num">
          {lines.map((l) => (
            <div className="plata-sum__row" key={l.label}>
              <span>{l.label}</span>
              <span>{signedMoney(l.value)}</span>
            </div>
          ))}
          <div className="plata-sum__row plata-sum__total">
            <span>Saldo</span>
            <span>{signedMoney(a.balance)}</span>
          </div>
        </div>
      )}

      <div className="stack stack--sm">
        <h3 className="t-label">Movimientos</h3>
        {entries.length > 0 ? (
          <div className="plata-box">
            <div className="list">
              {entries.map((e) => (
                <LedgerRow
                  key={e.id}
                  entry={e}
                  title={entryVerb(e, view.name)}
                  subtitle={entryNote(e) ? `${fmtDay(e.date)} · ${entryNote(e)}` : fmtDay(e.date)}
                />
              ))}
            </div>
          </div>
        ) : (
          <p className="t-footnote">Todavía nada</p>
        )}
      </div>
    </Sheet>
  )
}
