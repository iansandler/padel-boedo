import { money } from '../../lib/format'
import type { Owe } from './model'

/** "A favor $12.000" · "Debés $8.000" · "Al día", en tamaño grande (el color, solo en la palabra) */
export function BalanceAmount({ value, self }: { value: number; self: boolean }) {
  const v = Math.round(value)
  if (v === 0) return <div className="t-display">Al día</div>
  return (
    <div className="plata-balance">
      <span className={`plata-balance__word ${v > 0 ? 't-positive' : 't-negative'}`}>
        {v > 0 ? 'A favor' : self ? 'Debés' : 'Debe'}
      </span>
      <span className="t-display num">{money(Math.abs(v))}</span>
    </div>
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
