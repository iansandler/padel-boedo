import { money } from '../../lib/format'
import type { Owe } from './model'

/** "A favor $12.000" · "Debés $8.000" · "Al día", en tamaño grande */
export function BalanceAmount({ value, self }: { value: number; self: boolean }) {
  const v = Math.round(value)
  if (v === 0) return <div className="t-display">Al día</div>
  return (
    <div className={`plata-balance t-display num ${v > 0 ? 't-positive' : 't-negative'}`}>
      <span className="plata-balance__word">{v > 0 ? 'A favor' : self ? 'Debés' : 'Debe'}</span>
      <span>{money(Math.abs(v))}</span>
    </div>
  )
}

/** "+$5.000" verde · "−$5.000" rojo · "Al día" */
export function BalanceShort({ value }: { value: number }) {
  const v = Math.round(value)
  if (v === 0) return <span className="t-footnote">Al día</span>
  return (
    <span className={`plata-amount num ${v > 0 ? 't-positive' : 't-negative'}`}>
      {v > 0 ? `+${money(v)}` : money(v)}
    </span>
  )
}

export function OweLine({ owe }: { owe: Owe | null }) {
  if (!owe) return null
  return (
    <p className="plata-owe">
      {owe.text}
      {owe.amount != null && (
        <>
          {' '}
          <strong className="num">{money(owe.amount)}</strong>
        </>
      )}
    </p>
  )
}
